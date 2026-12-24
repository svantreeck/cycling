import { vi } from 'vitest';
import type { TrainerSample } from '../ble/trainer';

/** Bluetooth devices the test plays the part of. `broken` ones refuse to connect. */
const fake = vi.hoisted(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  const devices = ['trainer', 'heart', 'podR', 'podL'].map((id) => ({ id, name: `My ${id}` }));
  vi.stubGlobal('navigator', { userAgent: '', bluetooth: { getDevices: async () => devices } });

  const state = { broken: new Set<string>(), sample: (_: TrainerSample) => {}, drop: () => {}, bpm: (_: number) => {}, controllers: 0 };
  type Source = { device?: { id: string; name: string }; name?: string };
  const idOf = (s: Source, otherwise: string) => s.device?.id ?? s.name ?? otherwise;
  const join = async (id: string) => {
    if (state.broken.has(id)) throw new Error(`${id} is out of reach`);
  };
  class BluetoothTrainer {
    name = 'Trainer';
    kind = 'ftms';
    capabilities = { erg: true, simulation: true };
    identity;
    constructor(public source: Source) {
      this.identity = { id: idOf(source, 'trainer'), name: 'Trainer' };
    }
    connect = () => join(this.identity.id);
    async disconnect() {}
    onSample(cb: typeof state.sample) {
      state.sample = cb;
      return () => (state.sample = () => {});
    }
    onDisconnect(cb: () => void) {
      state.drop = cb;
      return () => {};
    }
    async setErgPower() {}
    async setFreeRide() {}
  }
  class HeartRateMonitor {
    identity;
    constructor(source: Source) {
      this.identity = { id: idOf(source, 'heart'), name: 'Strap' };
    }
    connect = () => join(this.identity.id);
    async disconnect() {}
    onHeartRate(cb: typeof state.bpm) {
      state.bpm = cb;
      return () => {};
    }
    onState = () => () => {};
  }
  class ZwiftClickController {
    name = 'Zwift Click';
    podInfo: { id: string; name: string; side: string; state: string }[] = [];
    constructor() {
      state.controllers++;
    }
    async connect(source: Source) {
      const id = idOf(source, 'podR');
      await join(id);
      this.podInfo.push({ id, name: id, side: id === 'podL' ? 'left' : 'right', state: 'connected' });
    }
    async disconnect() {}
    onAction = () => () => {};
    onDisconnect = () => () => {};
    onChange = () => () => {};
  }
  return { state, store, BluetoothTrainer, HeartRateMonitor, ZwiftClickController };
});
vi.mock('../ble/ftms', () => ({ BluetoothTrainer: fake.BluetoothTrainer }));
vi.mock('../ble/heartRate', () => ({ HeartRateMonitor: fake.HeartRateMonitor, MockHeartRate: class {} }));
vi.mock('../ble/zwiftClick', () => ({ ZwiftClickController: fake.ZwiftClickController }));

const { DEVICES_KEY } = await import('../ble/remembered');
const { useGame } = await import('./gameStore');
const g = () => useGame.getState();

const remember = (d: object) => fake.store.set(DEVICES_KEY, JSON.stringify(d));
const pods = () => (g().controller as unknown as { podInfo: { id: string }[] }).podInfo.map((p) => p.id);
const letGo = async () => {
  await g().disconnect();
  await g().disconnectHeartRate();
  await g().disconnectController();
};

describe('devices', () => {
  beforeAll(() => void vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] }));
  beforeEach(() => {
    fake.state.broken.clear();
    fake.state.controllers = 0;
  });
  afterEach(letGo);

  it('on opening the app, connects everything remembered, both Click sides to one controller', async () => {
    remember({ trainer: { id: 'trainer', name: 'T' }, heartRate: { id: 'heart', name: 'H' }, shifters: [{ id: 'podR', name: 'R' }, { id: 'podL', name: 'L' }] });
    await g().autoConnect();
    expect(g()).toMatchObject({ conn: 'connected', hrmConn: 'connected', controllerConn: 'connected', error: null });
    expect(pods()).toEqual(['podR', 'podL']);
    expect(fake.state.controllers).toBe(1);
    expect(Object.values(g().autoStatus).filter(Boolean)).toEqual([]);
  });

  it("says nothing when a remembered device won't connect by itself, but does when the rider asked for it", async () => {
    remember({ trainer: { id: 'trainer', name: 'T' }, shifters: [{ id: 'podR', name: 'R' }] });
    fake.state.broken.add('trainer').add('podR');
    await g().autoConnect();
    expect(g()).toMatchObject({ conn: 'disconnected', trainer: null, controller: null, error: null });
    await g().connectBluetooth();
    expect(g()).toMatchObject({ conn: 'disconnected', trainer: null, error: 'trainer is out of reach' });
    await g().connectZwiftClick();
    expect(g()).toMatchObject({ controller: null, error: 'podR is out of reach' });
  });

  it('leaves devices alone that are already connected', async () => {
    remember({ trainer: { id: 'trainer', name: 'T' }, heartRate: { id: 'heart', name: 'H' }, shifters: [{ id: 'podR', name: 'R' }] });
    await g().connectBluetooth('mine');
    await g().connectHeartRate('strap');
    await g().connectZwiftClick('podR');
    const { trainer, hrm, controller } = g();
    await g().autoConnect();
    expect([g().trainer, g().hrm, g().controller]).toEqual([trainer, hrm, controller]);
    expect(pods()).toEqual(['podR']);
  });

  it('a second Click side joins the first, and both are remembered', async () => {
    remember({ shifters: [] });
    await g().connectZwiftClick('podR');
    const first = g().controller;
    await g().connectZwiftClick('podL');
    expect(g().controller).toBe(first);
    expect(g().remembered.shifters.map((s) => s.id)).toEqual(['podR', 'podL']);
    // a side that fails to join leaves the other one working
    fake.state.broken.add('podX');
    await g().connectZwiftClick('podX');
    expect(g()).toMatchObject({ controllerConn: 'connected', error: 'podX is out of reach' });
  });

  it('remembers what connects, and forgets it when told to', async () => {
    remember({ shifters: [] });
    await g().connectBluetooth();
    await g().connectHeartRate();
    expect(g().remembered).toMatchObject({ trainer: { id: 'trainer' }, heartRate: { id: 'heart' } });
    g().forgetDevices('trainer');
    g().forgetDevices('heartRate');
    expect(g().remembered).toEqual({ shifters: [] });
  });

  it('tries a trainer that drops out of a ride again by itself, and carries on', async () => {
    await g().connectBluetooth();
    g().startRide();
    fake.state.broken.add('trainer');
    fake.state.drop();
    expect(g().conn).toBe('lost');
    await vi.advanceTimersByTimeAsync(1000);
    expect(g()).toMatchObject({ conn: 'lost', error: null });
    fake.state.broken.clear();
    await vi.advanceTimersByTimeAsync(3000);
    expect(g().conn).toBe('connected');
    expect(g().ride).not.toBeNull();
    // with no ride on, it's left alone
    g().endRide();
    fake.state.drop();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(g().conn).toBe('lost');
  });

  it('keeps a ride that was cut short when the browser closed', async () => {
    await g().connectBluetooth();
    g().startRide();
    const t0 = Date.now();
    for (let i = 0; i <= 100; i++) {
      vi.setSystemTime(t0 + i * 1000);
      if (i % 10 === 0) g().updateProfile({ name: `Rider ${i}` });
      fake.state.sample({ t: t0 + i * 1000, power: 180, cadence: 90, speedKph: 0 });
    }
    const id = `${g().ride!.startedAt}`;
    // the profile being saved for other reasons doesn't put it off
    const left = fake.store.get('cyclingquest.unfinished')!;
    expect(left).toBeTruthy();
    // the page goes, and comes back with only what was saved
    useGame.setState({ ride: null });
    g().recoverRide();
    const saved = g().profile.rides.at(-1)!;
    expect(saved).toMatchObject({ id, avgPower: 180 });
    expect(saved.durationSec).toBeGreaterThan(60);
    expect(g()).toMatchObject({ recovered: true, lastRide: { id } });
    expect(fake.store.has('cyclingquest.unfinished')).toBe(false);
    // the same ride doesn't go in twice
    fake.store.set('cyclingquest.unfinished', left);
    const rides = g().profile.rides.length;
    g().recoverRide();
    expect(g().profile.rides.length).toBe(rides);
    g().dismissSummary();
  });

  it('drops a heart rate that has stopped coming after 5 s', async () => {
    await g().connectBluetooth();
    await g().connectHeartRate();
    fake.state.bpm(142);
    const at = (sec: number) => {
      vi.setSystemTime(Date.now() + sec * 1000);
      fake.state.sample({ t: Date.now(), power: 100, cadence: 90, speedKph: 0 });
      return g().heartRate;
    };
    expect(at(4)).toBe(142);
    expect(at(2)).toBeNull();
  });
});
