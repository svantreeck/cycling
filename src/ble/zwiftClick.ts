import type { ControllerAction, Controller } from './controller';
import { connectGatt, requestDeviceCompat, writeWithoutResponse, writeWithResponse } from './gatt';
import { Emitter } from './trainer';
import {
  BUTTON_LABEL,
  buttonsIn,
  handshake,
  lockReport,
  newlyPressed,
  parseZwiftFrame,
  toHex,
  ZWIFT_ASYNC,
  ZWIFT_BTN,
  ZWIFT_COMPANY_ID,
  ZWIFT_CUSTOM_SERVICE,
  ZWIFT_RIDE_SERVICE,
  ZWIFT_SYNC_RX,
  ZWIFT_SYNC_TX,
  type ZwiftButton,
} from './zwiftProtocol';

/**
 * Direct Web Bluetooth support for Zwift Click (v1 and v2) and Zwift Ride/Play controllers.
 * A Click v2 is two devices (left "−" pod, right "+" pod); each is added with its own Bluetooth prompt.
 *
 * The right side never needs Zwift's unlock. The left side locks (stops sending after about a minute) unless the
 * Zwift app unlocked it within roughly 24 h, so the right side alone does everything: + shifts up, B shifts down, and
 * holding A pauses.
 */

/** What each button does. Right side (+ and the face buttons) shifts up; left side (−) shifts down. */
export const BUTTON_ACTIONS: Partial<Record<ZwiftButton, ControllerAction>> = {
  shiftUpRight: 'shiftUp',
  shiftDownRight: 'shiftUp',
  shiftUpLeft: 'shiftDown',
  shiftDownLeft: 'shiftDown',
  b: 'shiftDown', // so the right side alone can shift both ways
  a: 'select', // on letting go: held down, it's `hold`
  y: 'harder',
  z: 'easier',
  up: 'harder',
  down: 'easier',
  left: 'pause',
  right: 'skip',
};

export type PodSide = 'left' | 'right' | 'unknown';
export type PodState = 'connecting' | 'connected' | 'reconnecting' | 'lost';

export interface PodInfo {
  id: string;
  name: string;
  side: PodSide;
  state: PodState;
  lock: 'unlocked' | 'locked' | 'unknown';
  battery: number | null;
  lastButtonAt: number | null;
}

export interface LogLine {
  at: number;
  pod: string;
  dir: 'in' | 'out' | 'info';
  text: string;
}

const KEEPALIVE_MS = 3000;
/** Same action twice within this window is treated as one press. Fast deliberate taps are ~150 ms+ apart. */
export const DEBOUNCE_MS = 100;
/** A held down this long is a `hold` rather than a press. */
export const HOLD_MS = 600;
/** A locked left side goes quiet about a minute after connecting, so one still sending after this isn't locked. */
export const LOCKS_WITHIN_MS = 90_000;
const RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000];
const LOG_MAX = 300;

const LEFT_BITS = ZWIFT_BTN.left | ZWIFT_BTN.up | ZWIFT_BTN.right | ZWIFT_BTN.down | ZWIFT_BTN.shiftUpLeft | ZWIFT_BTN.shiftDownLeft | ZWIFT_BTN.powerUpLeft | ZWIFT_BTN.onOffLeft;

class Pod {
  info: PodInfo;
  private rx: BluetoothRemoteGATTCharacteristic | null = null;
  private keepalive: ReturnType<typeof setInterval> | null = null;
  private pressed = 0;
  private intentional = false;
  private reconnectAttempt = 0;
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  /** what this connection has shown about the lock so far */
  private lock = { since: 0, answered: false, challenged: false, disproved: false };
  // Stable handler references: adding the same listener twice is a no-op, so reconnecting (or picking an
  // already-connected side again) can't stack listeners and fire every press twice.
  private readonly handleAsync = (e: Event) => this.onAsync(bytesOf(e));
  private readonly handleSyncTx = (e: Event) => this.onSyncTx(bytesOf(e));

  constructor(
    readonly device: BluetoothDevice,
    private owner: ZwiftClickController,
  ) {
    this.info = { id: device.id, name: device.name || 'Zwift controller', side: 'unknown', state: 'connecting', lock: 'unknown', battery: null, lastButtonAt: null };
    device.addEventListener('gattserverdisconnected', () => this.onDisconnected());
  }

  private log(dir: LogLine['dir'], text: string) {
    this.owner.addLog({ at: Date.now(), pod: this.label(), dir, text });
  }

  label() {
    return this.info.side === 'unknown' ? this.info.name : `${this.info.name} (${this.info.side})`;
  }

  async connect() {
    this.intentional = false;
    this.set({ state: this.info.state === 'connected' ? 'connected' : this.reconnectAttempt ? 'reconnecting' : 'connecting' });
    const server = await connectGatt(this.device);
    let service: BluetoothRemoteGATTService;
    let v2 = true;
    try {
      service = await server.getPrimaryService(ZWIFT_RIDE_SERVICE);
    } catch {
      service = await server.getPrimaryService(ZWIFT_CUSTOM_SERVICE);
      v2 = false;
    }
    this.log('info', `connected, service ${v2 ? 'fc82 (Ride/Click v2)' : '0001 (Click v1/Play)'}`);

    const asyncChar = await service.getCharacteristic(ZWIFT_ASYNC);
    const txChar = await service.getCharacteristic(ZWIFT_SYNC_TX);
    this.rx = await service.getCharacteristic(ZWIFT_SYNC_RX);

    this.lock = { since: Date.now(), answered: false, challenged: false, disproved: false };
    asyncChar.addEventListener('characteristicvaluechanged', this.handleAsync);
    txChar.addEventListener('characteristicvaluechanged', this.handleSyncTx);
    await asyncChar.startNotifications();
    await txChar.startNotifications();

    await this.write(handshake(v2), 'handshake');
    // Harmless on a locked controller; keeps an unlocked left side unlocked.
    await this.write(new Uint8Array([0xff, 0x04, 0x00]), 'unlock-ack');

    // Re-send RideOn every few seconds: stops the Click v2 right side deep-sleeping after ~1 minute idle.
    this.stopKeepalive();
    this.keepalive = setInterval(() => void this.write(handshake(v2), 'keepalive', true), KEEPALIVE_MS);

    this.reconnectAttempt = 0;
    this.set({ state: 'connected' });
  }

  async disconnect() {
    this.intentional = true;
    this.stopKeepalive();
    this.cancelHold();
    this.device.gatt?.disconnect();
    this.set({ state: 'lost' });
  }

  private async write(bytes: Uint8Array<ArrayBuffer>, what: string, quiet = false) {
    if (!this.rx) return;
    try {
      await writeWithResponse(this.rx, bytes);
      if (!quiet) this.log('out', `${what}: ${toHex(bytes)}`);
    } catch (e) {
      try {
        await writeWithoutResponse(this.rx, bytes);
        if (!quiet) this.log('out', `${what} (no response): ${toHex(bytes)}`);
      } catch {
        this.log('info', `${what} write failed: ${(e as Error).message}`);
      }
    }
  }

  private onSyncTx(bytes: Uint8Array) {
    this.readLock(bytes);
    this.log('in', `sync: ${toHex(bytes)}`);
  }

  private readLock(bytes: Uint8Array) {
    const report = lockReport(bytes);
    if (!report) return;
    const first = !this.lock.answered;
    this.lock.answered = true;
    if (report === 'locked') {
      this.lock.disproved = false;
      this.setLock('locked');
    } else if (report === 'challenge') {
      this.lock.challenged = true;
      // it still works for now, but it's about to stop
      if (!this.lock.disproved) this.setLock('locked');
    } else if (report === 'unlocked') {
      if (!this.lock.challenged) this.setLock('unlocked');
    } else if (first) {
      // only the first: every keepalive gets the same answer, locked or not
      this.setLock('unlocked');
    }
  }

  private setLock(lock: 'locked' | 'unlocked') {
    if (lock === this.info.lock) return;
    // Only the left side ever locks, so this also tells us which side it is.
    this.set(lock === 'locked' && this.info.side === 'unknown' ? { lock, side: 'left' } : { lock });
    this.log('info', lock === 'locked' ? 'LOCKED (Zwift unlock needed for this side; it stops after ~1 min)' : 'unlocked');
  }

  private onAsync(bytes: Uint8Array) {
    if (bytes[0] === 0xff) this.readLock(bytes);
    const frame = parseZwiftFrame(bytes);
    if (frame.kind === 'buttons') {
      const fresh = newlyPressed(this.pressed, frame.pressed);
      const released = newlyPressed(frame.pressed, this.pressed);
      this.pressed = frame.pressed;
      if (released & ZWIFT_BTN.a && this.cancelHold()) this.owner.emitAction(BUTTON_ACTIONS.a!);
      if (frame.pressed) {
        this.log('in', `${toHex(bytes)} → held: ${buttonsIn(frame.pressed).map((b) => BUTTON_LABEL[b]).join(', ')}`);
      }
      if (fresh) {
        // Learn which side this pod is from the buttons it sends.
        if (this.info.side === 'unknown') this.set({ side: fresh & LEFT_BITS ? 'left' : 'right' });
        this.set({ lastButtonAt: Date.now() });
        if (this.info.lock === 'locked' && Date.now() - this.lock.since > LOCKS_WITHIN_MS) {
          this.lock.disproved = true;
          this.setLock('unlocked');
        }
        // One action per frame, even if a press sets two bits that map to the same action.
        const actions = new Set<ControllerAction>();
        for (const b of buttonsIn(fresh)) {
          const action = BUTTON_ACTIONS[b];
          this.owner.emitButton(b, action);
          if (b === 'a') this.startHold();
          else if (action) actions.add(action);
        }
        for (const a of actions) this.owner.emitAction(a);
      }
      return;
    }
    if (frame.kind === 'battery') {
      this.set({ battery: frame.level });
      return;
    }
    if (frame.type !== 0x15) this.log('in', `type 0x${frame.type.toString(16)}: ${toHex(bytes)}`);
  }

  /** A does nothing until it's let go, or has been held for long enough. */
  private startHold() {
    this.cancelHold();
    this.holdTimer = setTimeout(() => {
      this.holdTimer = null;
      this.owner.emitAction('hold');
    }, HOLD_MS);
  }

  /** True if A was down and hadn't been held long enough yet. */
  private cancelHold() {
    if (this.holdTimer == null) return false;
    clearTimeout(this.holdTimer);
    this.holdTimer = null;
    return true;
  }

  private onDisconnected() {
    this.stopKeepalive();
    this.cancelHold();
    this.pressed = 0;
    if (this.intentional) return;
    this.log('info', 'disconnected; reconnecting');
    this.set({ state: 'reconnecting' });
    void this.reconnectLoop();
  }

  private async reconnectLoop() {
    while (!this.intentional) {
      const delay = RECONNECT_DELAYS_MS[Math.min(this.reconnectAttempt, RECONNECT_DELAYS_MS.length - 1)];
      this.reconnectAttempt++;
      await new Promise((r) => setTimeout(r, delay));
      if (this.intentional) return;
      try {
        await this.connect();
        this.log('info', `reconnected after ${this.reconnectAttempt} attempt(s)`);
        return;
      } catch (e) {
        if (this.reconnectAttempt === 3) this.log('info', `still reconnecting: ${(e as Error).message}`);
        if (this.reconnectAttempt > 30) {
          this.set({ state: 'lost' });
          this.log('info', 'gave up reconnecting');
          return;
        }
      }
    }
  }

  private stopKeepalive() {
    if (this.keepalive) clearInterval(this.keepalive);
    this.keepalive = null;
  }

  private set(patch: Partial<PodInfo>) {
    this.info = { ...this.info, ...patch };
    if (patch.side) this.owner.sideLearned(this);
    this.owner.changed();
  }

  /** @internal set by the controller when the other pod's side is known */
  assumeSide(side: PodSide) {
    if (this.info.side === 'unknown') this.info = { ...this.info, side };
  }
}

const bytesOf = (e: Event) => {
  const v = (e.target as BluetoothRemoteGATTCharacteristic).value!;
  return new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
};

/** One or more Zwift controller pods acting as a single controller. */
export class ZwiftClickController implements Controller {
  readonly name = 'Zwift Click';
  private pods: Pod[] = [];
  private actions = new Emitter<ControllerAction>();
  private disconnects = new Emitter<void>();
  private changes = new Emitter<void>();
  private buttons = new Emitter<{ button: ZwiftButton; action?: ControllerAction }>();
  private logLines: LogLine[] = [];

  /**
   * Prompt for a pod and connect it. Call again to add the other side.
   * `source.device`: an already-permitted pod (automatic reconnect, no prompt).
   * `source.name`: show the picker filtered to this exact name (one-tap reconnect).
   */
  async connect(source: { device?: BluetoothDevice; name?: string } = {}): Promise<void> {
    const optionalServices = [ZWIFT_RIDE_SERVICE, ZWIFT_CUSTOM_SERVICE];
    const device =
      source.device ??
      (source.name
        ? await navigator.bluetooth.requestDevice({ filters: [{ name: source.name }], optionalServices })
        : await requestDeviceCompat([
            { filters: [{ manufacturerData: [{ companyIdentifier: ZWIFT_COMPANY_ID }] }, { namePrefix: 'Zwift' }], optionalServices },
            // iOS Web Bluetooth browsers may not support manufacturerData filters.
            { filters: [{ namePrefix: 'Zwift' }], optionalServices },
          ]));
    let pod = this.pods.find((p) => p.device.id === device.id);
    if (pod?.info.state === 'connected') {
      this.addLog({ at: Date.now(), pod: pod.label(), dir: 'info', text: 'already connected (pick the other side to add it)' });
      return;
    }
    if (!pod) {
      pod = new Pod(device, this);
      this.pods.push(pod);
    }
    try {
      await pod.connect();
      // A side identified before this pod joined now tells us this pod's side too.
      for (const p of this.pods) this.sideLearned(p);
      this.changed();
    } catch (e) {
      // let go of it altogether, or it would carry on reconnecting by itself
      void pod.disconnect();
      this.pods = this.pods.filter((p) => p !== pod);
      this.changed();
      throw e;
    }
  }

  async disconnect(): Promise<void> {
    await Promise.all(this.pods.map((p) => p.disconnect()));
    this.pods = [];
    this.changed();
  }

  async removePod(id: string) {
    const pod = this.pods.find((p) => p.info.id === id);
    await pod?.disconnect();
    this.pods = this.pods.filter((p) => p !== pod);
    this.changed();
    if (!this.pods.length) this.disconnects.emit();
  }

  get podInfo(): PodInfo[] {
    return this.pods.map((p) => p.info);
  }

  get log(): LogLine[] {
    return this.logLines;
  }

  onAction(cb: (a: ControllerAction) => void) {
    return this.actions.on(cb);
  }
  onDisconnect(cb: () => void) {
    return this.disconnects.on(cb);
  }
  onChange(cb: () => void) {
    return this.changes.on(cb);
  }
  /** Every press, including buttons with no action (for the button tester). */
  onButton(cb: (e: { button: ZwiftButton; action?: ControllerAction }) => void) {
    return this.buttons.on(cb);
  }


  private lastActionAt = new Map<ControllerAction, number>();

  /** @internal Report a press to the button tester. */
  emitButton(button: ZwiftButton, action?: ControllerAction) {
    this.buttons.emit({ button, action });
  }

  /** @internal Fire an action, ignoring repeats of the same action within DEBOUNCE_MS (switch bounce). */
  emitAction(action: ControllerAction, now = Date.now()) {
    const last = this.lastActionAt.get(action);
    if (last != null && now - last < DEBOUNCE_MS) return;
    this.lastActionAt.set(action, now);
    this.actions.emit(action);
  }
  /** @internal */
  addLog(line: LogLine) {
    this.logLines = [...this.logLines.slice(-(LOG_MAX - 1)), line];
    this.changes.emit();
  }
  /** @internal With two pods, knowing one side tells us the other. */
  sideLearned(pod: Pod) {
    if (this.pods.length !== 2 || pod.info.side === 'unknown') return;
    const other = this.pods.find((p) => p !== pod);
    other?.assumeSide(pod.info.side === 'left' ? 'right' : 'left');
  }

  /** @internal */
  changed() {
    this.changes.emit();
  }
}
