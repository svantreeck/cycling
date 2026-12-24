import { vi } from 'vitest';
import { BluetoothTrainer } from './ftms';
import { FTMS_CONTROL_POINT, FTMS_SERVICE, INDOOR_BIKE_DATA } from './ftmsParsers';
import type { TrainerSample } from './trainer';

/** A Bluetooth trainer the test plays the part of: `say` sends one packet of bike data. */
function fakeTrainer({ reachable = true } = {}) {
  const characteristic = () => {
    const c = Object.assign(new EventTarget(), {
      value: undefined as DataView | undefined,
      startNotifications: async () => c,
      writeValueWithResponse: async (bytes: Uint8Array) => {
        const reply = new DataView(new Uint8Array([0x80, bytes[0], 0x01]).buffer);
        queueMicrotask(() => send(c, reply));
      },
    });
    return c;
  };
  const send = (c: ReturnType<typeof characteristic>, value: DataView) => {
    c.value = value;
    c.dispatchEvent(new Event('characteristicvaluechanged'));
  };
  const chars = { [INDOOR_BIKE_DATA]: characteristic(), [FTMS_CONTROL_POINT]: characteristic() };
  const service = { getCharacteristic: async (id: string) => chars[id] };
  const disconnect = vi.fn();
  const gatt = {
    connect: () => (reachable ? Promise.resolve({ getPrimaryService: async (id: string) => (id === FTMS_SERVICE ? service : Promise.reject(new Error('no'))) }) : new Promise(() => {})),
    disconnect,
  };
  const device = Object.assign(new EventTarget(), { id: 'x', name: 'Fake', gatt }) as unknown as BluetoothDevice;
  const say = (...bytes: number[]) => send(chars[INDOOR_BIKE_DATA], new DataView(new Uint8Array(bytes).buffer));
  return { device, say, disconnect };
}

const u16 = (n: number) => [n & 0xff, n >> 8];

describe('a Bluetooth trainer', () => {
  beforeAll(() => void vi.stubGlobal('navigator', { bluetooth: {} }));
  afterAll(() => void vi.unstubAllGlobals());

  const connected = async () => {
    const fake = fakeTrainer();
    const trainer = new BluetoothTrainer({ device: fake.device });
    const got: TrainerSample[] = [];
    trainer.onSample((s) => got.push(s));
    await trainer.connect();
    return { ...fake, trainer, got };
  };

  it('passes on speed, cadence and power', async () => {
    const { say, got, trainer } = await connected();
    expect(trainer.capabilities).toEqual({ erg: true, simulation: true });
    say(...u16(0x44), ...u16(3000), ...u16(180), ...u16(210));
    expect(got).toMatchObject([{ power: 210, cadence: 90, speedKph: 30 }]);
    expect(got[0].noCadence).toBeUndefined();
  });

  it('puts a reading sent in two packets together, instead of dropping to 0 W on every other one', async () => {
    const { say, got } = await connected();
    say(...u16(0x41), ...u16(200)); // more to come, power
    say(...u16(0x04), ...u16(3000), ...u16(180)); // speed and cadence
    say(...u16(0x41), ...u16(205));
    say(...u16(0x04), ...u16(3000), ...u16(180));
    expect(got.map((s) => s.power)).toEqual([200, 205]);
    expect(got[1]).toMatchObject({ cadence: 90, speedKph: 30 });
  });

  it("says when the trainer doesn't measure cadence", async () => {
    const { say, got } = await connected();
    say(...u16(0x40), ...u16(3000), ...u16(210));
    expect(got[0]).toMatchObject({ power: 210, cadence: 0, noCadence: true });
  });

  it("gives up on one that's switched off", async () => {
    vi.useFakeTimers();
    const { device, disconnect } = fakeTrainer({ reachable: false });
    const failed = expect(new BluetoothTrainer({ device }).connect()).rejects.toThrow("Couldn't reach Fake");
    await vi.advanceTimersByTimeAsync(20_000);
    await failed;
    expect(disconnect).toHaveBeenCalled();
    vi.useRealTimers();
  });
});
