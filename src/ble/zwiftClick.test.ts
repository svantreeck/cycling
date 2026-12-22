import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clickSides } from './clickButtons';
import { HOLD_MS, LOCKS_WITHIN_MS, ZwiftClickController } from './zwiftClick';
import { ZWIFT_ASYNC, ZWIFT_BTN, ZWIFT_SYNC_TX } from './zwiftProtocol';

/** A Click side the test drives by hand. */
class FakePod extends EventTarget {
  readonly name = 'Zwift Click';
  private chars = new Map<string, EventTarget & { value?: DataView }>();
  constructor(readonly id: string) {
    super();
  }
  readonly gatt = {
    connect: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async (uuid: string) => this.char(uuid) }) }),
    disconnect: () => {},
  };
  private char(uuid: string) {
    if (!this.chars.has(uuid)) this.chars.set(uuid, Object.assign(new EventTarget(), { startNotifications: async () => {}, writeValueWithResponse: async () => {} }));
    return this.chars.get(uuid)!;
  }
  private send(uuid: string, bytes: number[]) {
    const c = this.char(uuid);
    c.value = new DataView(new Uint8Array(bytes).buffer);
    c.dispatchEvent(new Event('characteristicvaluechanged'));
  }
  /** on the reply channel */
  say(...bytes: number[]) {
    this.send(ZWIFT_SYNC_TX, bytes);
  }
  /** the buttons held just now (a 0 bit is a held one) */
  hold(mask: number) {
    const map = 0xffff & ~mask;
    this.send(ZWIFT_ASYNC, [0x23, 0x08, (map & 0x7f) | 0x80, ((map >> 7) & 0x7f) | 0x80, map >> 14]);
  }
}

const RIDE_ON = [0x52, 0x69, 0x64, 0x65, 0x4f, 0x6e];
const CHALLENGE = [0xff, 0x03, 0x00, 0x01];
const state = (locked: 0 | 1) => [0xff, 0x05, 0x00, 0xea, 0x05, 2, 0x10, locked];

let click: ZwiftClickController;
let got: string[];
async function add(id: string) {
  const pod = new FakePod(id);
  await click.connect({ device: pod as unknown as BluetoothDevice });
  return pod;
}
beforeEach(() => {
  vi.useFakeTimers();
  click = new ZwiftClickController();
  got = [];
  click.onAction((a) => got.push(a));
});
afterEach(async () => {
  await click.disconnect();
  vi.useRealTimers();
});

describe('the A button', () => {
  it('is a press when let go, and a hold when kept down', async () => {
    const pod = await add('r');
    pod.hold(ZWIFT_BTN.a);
    expect(got).toEqual([]);
    vi.advanceTimersByTime(150);
    pod.hold(0);
    expect(got).toEqual(['select']);
    pod.hold(ZWIFT_BTN.a);
    vi.advanceTimersByTime(HOLD_MS);
    expect(got).toEqual(['select', 'hold']);
    vi.advanceTimersByTime(2000);
    pod.hold(0);
    expect(got).toEqual(['select', 'hold']);
  });

  it('still leaves the other buttons to act at once', async () => {
    const pod = await add('r');
    pod.hold(ZWIFT_BTN.b);
    expect(got).toEqual(['shiftDown']);
  });

  it('does nothing if the connection drops while it is down', async () => {
    const pod = await add('r');
    pod.hold(ZWIFT_BTN.a);
    pod.dispatchEvent(new Event('gattserverdisconnected'));
    vi.advanceTimersByTime(HOLD_MS);
    expect(got).toEqual([]);
  });
});

describe("Zwift's lock on the left side", () => {
  const both = async () => {
    const right = await add('r');
    right.say(...RIDE_ON);
    right.hold(ZWIFT_BTN.shiftUpRight);
    right.hold(0);
    return add('l');
  };
  const sides = () => clickSides(click.podInfo);

  it('leaves the right side to do it all, through every keepalive answer', async () => {
    const left = await both();
    left.say(...RIDE_ON);
    expect(sides()).toEqual({ left: true, right: true });
    left.say(...CHALLENGE);
    expect(sides()).toEqual({ left: false, right: true });
    left.say(...RIDE_ON);
    left.say(...state(0)); // working for now, but nobody has answered the challenge
    expect(sides()).toEqual({ left: false, right: true });
  });

  it('believes the side when it says it is locked, or not', async () => {
    const left = await both();
    left.say(...state(0));
    expect(sides().left).toBe(true);
    left.say(...state(1));
    expect(sides().left).toBe(false);
    left.say(...state(0));
    expect(sides().left).toBe(true);
  });

  it('counts the left side again if it still sends buttons after it should have stopped', async () => {
    const left = await both();
    left.say(...CHALLENGE);
    vi.advanceTimersByTime(20_000);
    left.hold(ZWIFT_BTN.shiftUpLeft);
    left.hold(0);
    expect(got.at(-1)).toBe('shiftDown'); // works while it lasts
    expect(sides().left).toBe(false);
    vi.advanceTimersByTime(LOCKS_WITHIN_MS);
    left.hold(ZWIFT_BTN.shiftUpLeft);
    expect(sides().left).toBe(true);
    left.say(...CHALLENGE);
    expect(sides().left).toBe(true);
  });
});
