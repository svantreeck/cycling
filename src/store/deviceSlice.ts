/** The part of the store that connects devices: the trainer, a heart-rate monitor and a handlebar controller. */
import { MockController, type Controller } from '../ble/controller';
import { BluetoothTrainer } from '../ble/ftms';
import { HeartRateMonitor, MockHeartRate, type HeartRateSource, type HrState } from '../ble/heartRate';
import { MockTrainer } from '../ble/mockTrainer';
import {
  canAutoReconnect,
  forgetHeartRate,
  forgetShifters,
  forgetTrainer,
  loadRemembered,
  permittedDevice,
  rememberHeartRate,
  rememberShifter,
  rememberTrainer,
  waitUntilNearby,
  type RememberedDevice,
  type RememberedDevices,
} from '../ble/remembered';
import type { Trainer, TrainerSample, Unsubscribe } from '../ble/trainer';
import { ZwiftClickController } from '../ble/zwiftClick';
import type { Say } from './controlSlice';
import { errorMessage, type GetState, type SetState } from './slice';
import type { TrainerLink } from './trainerLink';

export type ConnStatus = 'disconnected' | 'connecting' | 'connected' | 'lost';

/** a reading older than this is treated as no heart rate (strap off, or out of range) */
const HR_STALE_MS = 5000;
/** how long an automatic reconnect waits for a remembered device to show up */
const TRAINER_WAIT_MS = 60_000;
const WEARABLE_WAIT_MS = 120_000;

export interface DeviceSlice {
  trainer: Trainer | null;
  conn: ConnStatus;
  /** the trainer's latest reading */
  sample: TrainerSample | null;
  /** heart-rate monitor (a Bluetooth strap, or the simulated one) */
  hrm: HeartRateSource | null;
  hrmConn: 'disconnected' | HrState;
  /** latest heart rate in bpm; null when none has arrived for a few seconds */
  heartRate: number | null;
  /** handlebar controller (Zwift Click, or the simulated one) */
  controller: Controller | null;
  controllerConn: ConnStatus;
  /** bumps when the controller's own state changes (pods, battery, log) so panels re-render */
  controllerRev: number;
  /** the trainer and shifters connected last time, for one-tap or automatic reconnects */
  remembered: RememberedDevices;
  /** what an automatic reconnect is waiting for, per slot */
  autoStatus: { trainer?: string; shifters?: string; heartRate?: string };

  /** Connect a Bluetooth trainer. With `name`, the picker lists only that device (one-tap reconnect). */
  connectBluetooth(name?: string): Promise<void>;
  connectMock(): Promise<void>;
  reconnect(): Promise<void>;
  /** Disconnect the trainer, ending any workout and ride. */
  disconnect(): Promise<void>;
  /** Connect a heart-rate monitor. With `name`, the picker lists only that device. */
  connectHeartRate(name?: string): Promise<void>;
  connectMockHeartRate(): Promise<void>;
  disconnectHeartRate(): Promise<void>;
  /** Connect a Zwift Click/Ride/Play directly. If one is already connected, adds another side. */
  connectZwiftClick(name?: string): Promise<void>;
  connectMockController(): Promise<void>;
  disconnectController(): Promise<void>;
  /** On page load: reconnect remembered devices without prompting, where the browser allows it. */
  autoConnect(): Promise<void>;
  forgetDevices(kind: 'trainer' | 'shifters' | 'heartRate'): void;
}

interface Hooks {
  link: TrainerLink;
  say: Say;
  /** a reading arrived */
  onSample: (s: TrainerSample) => void;
  /** a trainer is about to connect: the bike is standing still */
  onNewTrainer: () => void;
}

/** a trainer that drops out of a ride is tried again by itself after these waits (ms); after that, it's up to the rider */
const TRAINER_RETRY_MS = [1000, 3000, 8000];

/** What we're listening to on a device, dropped all together. */
function listeners() {
  let offs: Unsubscribe[] = [];
  const drop = () => {
    offs.forEach((off) => off());
    offs = [];
  };
  const hold = (...next: Unsubscribe[]) => {
    drop();
    offs = next;
  };
  return { hold, drop };
}

export function createDeviceSlice(set: SetState, get: GetState, { link, say, onSample, onNewTrainer }: Hooks): DeviceSlice {
  const onTrainer = listeners();
  const onHeart = listeners();
  const onController = listeners();
  let lastHrAt = 0;

  const refreshRemembered = () => set({ remembered: loadRemembered() });
  /** `quiet`: an automatic reconnect that fails keeps it to itself. */
  const failure = (e: unknown, quiet: boolean) => (quiet ? get().error : errorMessage(e));

  /** Connect the trainer that was lost again, and carry on where the ride was. */
  const rejoin = async (quiet = false) => {
    const { trainer } = get();
    if (!trainer) return;
    set({ conn: 'connecting', error: null });
    try {
      await trainer.connect();
      const { ride, run, freeErg, trainer: still } = get();
      // disconnected by the rider meanwhile
      if (still !== trainer) return void trainer.disconnect().catch(() => undefined);
      set({ conn: 'connected', ride: ride ? { ...ride, lastT: null } : ride });
      if (run) link.send(run.resume());
      else if (freeErg.on) link.send([{ type: 'erg', watts: freeErg.watts }]);
    } catch (e) {
      if (get().trainer === trainer) set({ conn: 'lost', error: failure(e, quiet) });
    }
  };

  /** Mid-ride, the rider's hands are on the bars: try a trainer that dropped out again, unless they beat us to it. */
  const comeBack = async (trainer: Trainer) => {
    if (trainer.kind === 'mock') return;
    for (const wait of TRAINER_RETRY_MS) {
      await new Promise((r) => setTimeout(r, wait));
      if (get().trainer !== trainer || get().conn !== 'lost' || !get().ride) return;
      await rejoin(true);
    }
  };

  const attachTrainer = async (trainer: Trainer, quiet = false) => {
    onTrainer.drop();
    onNewTrainer();
    set((s) => ({ trainer, conn: 'connecting', error: null, freeErg: { ...s.freeErg, on: false } }));
    onTrainer.hold(
      trainer.onSample((s) => {
        onSample(s);
        if (get().heartRate != null && Date.now() - lastHrAt > HR_STALE_MS) set({ heartRate: null });
      }),
      trainer.onDisconnect(() => {
        set({ conn: 'lost' });
        void comeBack(trainer);
      }),
    );
    try {
      await trainer.connect();
      set({ conn: 'connected', shifting: link.canShift() });
      if (trainer instanceof BluetoothTrainer && trainer.identity) {
        rememberTrainer(trainer.identity);
        refreshRemembered();
      }
    } catch (e) {
      onTrainer.drop();
      // it may have got part of the way: let go, so it can be connected again, here or in another app
      void trainer.disconnect().catch(() => undefined);
      set({ trainer: null, conn: 'disconnected', error: failure(e, quiet) });
    }
  };

  const attachHeartRate = async (m: HeartRateSource, quiet = false) => {
    onHeart.hold(
      m.onHeartRate((bpm) => {
        lastHrAt = Date.now();
        set({ heartRate: bpm });
      }),
      m.onState((s) => set({ hrmConn: s, ...(s === 'connected' ? {} : { heartRate: null }) })),
    );
    set({ hrm: m, hrmConn: 'connecting', error: null });
    try {
      await m.connect();
      set({ hrmConn: 'connected' });
      if (m instanceof HeartRateMonitor && m.identity) {
        rememberHeartRate(m.identity);
        refreshRemembered();
      }
    } catch (e) {
      onHeart.drop();
      void m.disconnect().catch(() => undefined);
      set({ hrm: null, hrmConn: 'disconnected', error: failure(e, quiet) });
    }
  };

  const rememberPods = (c: Controller) => {
    if (!(c instanceof ZwiftClickController)) return;
    for (const p of c.podInfo) rememberShifter({ id: p.id, name: p.name });
    refreshRemembered();
  };

  const attachController = async (c: Controller, source: { device?: BluetoothDevice; name?: string } = {}, quiet = false) => {
    onController.hold(
      c.onAction((a) => get().controllerAction(a)),
      c.onDisconnect(() => set({ controllerConn: 'lost' })),
      ...(c instanceof ZwiftClickController ? [c.onChange(() => set((s) => ({ controllerRev: s.controllerRev + 1 })))] : []),
    );
    set({ controller: c, controllerConn: 'connecting', error: null });
    try {
      await (c instanceof ZwiftClickController ? c.connect(source) : c.connect());
      set({ controllerConn: 'connected' });
      say(c.name, 'connected');
      rememberPods(c);
    } catch (e) {
      onController.drop();
      set({ controller: null, controllerConn: 'disconnected', error: failure(e, quiet) });
    }
  };

  /** The Zwift controller that's connected now, to add another side to. */
  const connectedClick = () => {
    const { controller, controllerConn } = get();
    return controller instanceof ZwiftClickController && controllerConn === 'connected' ? controller : null;
  };

  return {
    trainer: null,
    conn: 'disconnected',
    sample: null,
    hrm: null,
    hrmConn: 'disconnected',
    heartRate: null,
    controller: null,
    controllerConn: 'disconnected',
    controllerRev: 0,
    remembered: loadRemembered(),
    autoStatus: {},

    connectBluetooth: (name) => attachTrainer(new BluetoothTrainer(name ? { name } : {})),
    connectMock: () => attachTrainer(new MockTrainer(() => get().profile.settings.simWatts)),
    reconnect: () => rejoin(),
    disconnect: async () => {
      const { trainer } = get();
      get().endRide();
      onTrainer.drop();
      await trainer?.disconnect().catch(() => undefined);
      set((s) => ({ trainer: null, conn: 'disconnected', sample: null, freeErg: { ...s.freeErg, on: false } }));
    },

    connectHeartRate: (name) => attachHeartRate(new HeartRateMonitor(name ? { name } : {})),
    connectMockHeartRate: () => attachHeartRate(new MockHeartRate(() => get().sample?.power ?? 0)),
    disconnectHeartRate: async () => {
      const m = get().hrm;
      onHeart.drop();
      await m?.disconnect().catch(() => undefined);
      set({ hrm: null, hrmConn: 'disconnected', heartRate: null });
    },

    connectZwiftClick: async (name) => {
      const source = name ? { name } : {};
      const click = connectedClick();
      if (!click) return attachController(new ZwiftClickController(), source);
      try {
        await click.connect(source); // add the other side
        say('The other side', 'connected');
        rememberPods(click);
      } catch (e) {
        set({ error: errorMessage(e) });
      }
    },
    connectMockController: () => attachController(new MockController()),
    disconnectController: async () => {
      const c = get().controller;
      onController.drop();
      await c?.disconnect().catch(() => undefined);
      set({ controller: null, controllerConn: 'disconnected' });
    },

    autoConnect: async () => {
      if (!canAutoReconnect()) return;
      const remembered = loadRemembered();
      const status = (patch: DeviceSlice['autoStatus']) => set((s) => ({ autoStatus: { ...s.autoStatus, ...patch } }));
      /** A remembered device once it's nearby, telling the rider meanwhile how to wake it. Null if it doesn't turn up. */
      const find = async (slot: keyof DeviceSlice['autoStatus'], known: RememberedDevice, hint: (name: string) => string, waitMs: number) => {
        const dev = await permittedDevice(known.id);
        if (!dev) return null;
        status({ [slot]: hint(dev.name ?? known.name) });
        return (await waitUntilNearby(dev, waitMs)) ? dev : null;
      };

      const trainerTask = async () => {
        if (!remembered.trainer || get().trainer) return;
        const dev = await find('trainer', remembered.trainer, (n) => `Looking for ${n}… switch it on or start pedaling.`, TRAINER_WAIT_MS);
        status({ trainer: undefined });
        if (dev && !get().trainer) await attachTrainer(new BluetoothTrainer({ device: dev }), true);
      };
      const heartTask = async () => {
        if (!remembered.heartRate || get().hrm) return;
        const dev = await find('heartRate', remembered.heartRate, (n) => `Looking for ${n}… put it on to wake it.`, WEARABLE_WAIT_MS);
        status({ heartRate: undefined });
        if (dev && !get().hrm) await attachHeartRate(new HeartRateMonitor({ device: dev }), true);
      };
      // Pods connect one at a time: the first creates the controller, later ones join it.
      let queue = Promise.resolve();
      const podTask = async (known: RememberedDevice) => {
        const dev = await find('shifters', known, () => 'Press a button on your Zwift Click to connect it.', WEARABLE_WAIT_MS);
        if (!dev) return;
        queue = queue.then(async () => {
          const click = connectedClick();
          if (click) {
            if (click.podInfo.some((p) => p.id === dev.id && p.state === 'connected')) return;
            await click.connect({ device: dev }).then(() => rememberPods(click)).catch(() => undefined);
          } else if (!get().controller) {
            await attachController(new ZwiftClickController(), { device: dev }, true);
          }
        });
        await queue;
      };
      await Promise.all([trainerTask(), heartTask(), Promise.all(remembered.shifters.map(podTask)).finally(() => status({ shifters: undefined }))]);
    },
    forgetDevices: (kind) => {
      if (kind === 'trainer') forgetTrainer();
      else if (kind === 'heartRate') forgetHeartRate();
      else forgetShifters();
      refreshRemembered();
    },
  };
}
