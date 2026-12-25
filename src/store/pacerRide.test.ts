import { vi } from 'vitest';
import type { TrainerSample } from '../ble/trainer';
import { WORKOUTS } from '../game/challenges';
import { wheelGap } from '../game/pacer';

/** A trainer the test drives by hand. */
const fake = vi.hoisted(() => {
  const state = { erg: [] as number[], free: 0, canErg: true, emit: (_s: TrainerSample) => {} };
  class FakeTrainer {
    name = 'Fake';
    kind = 'mock' as const;
    get capabilities() {
      return { erg: state.canErg, simulation: state.canErg };
    }
    async connect() {}
    async disconnect() {}
    onSample(cb: (s: TrainerSample) => void) {
      state.emit = cb;
      return () => {};
    }
    onDisconnect() {
      return () => {};
    }
    async setErgPower(w: number) {
      state.erg.push(w);
    }
    async setFreeRide() {
      state.free++;
    }
  }
  return { state, FakeTrainer };
});
vi.mock('../ble/mockTrainer', () => ({ MockTrainer: fake.FakeTrainer }));

const { useGame } = await import('./gameStore');
const s = () => useGame.getState();

let t = 0;
function pedal(sec: number, power: number) {
  for (let i = 0; i < sec; i++) {
    vi.setSystemTime(Date.now() + 1000);
    fake.state.emit({ t: (t += 1000), power, cadence: power ? 85 : 0, speedKph: 30 });
  }
}

describe('riding with the pacer', () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 24, 18, 0));
    await s().connectMock();
    s().setTripStart('valley');
  });
  beforeEach(() => s().startRide());
  afterEach(() => s().endRide());

  it('starts at an easy share of FTP, and follows you from a standstill', () => {
    expect(s().pace.on).toBe(false);
    expect(s().pace.watts).toBe(Math.round((s().profile.ftp * 0.7) / 5) * 5);
    s().setPace({ on: true, watts: 180 });
    pedal(120, 168);
    const { ride } = s();
    expect(ride!.pacer!.mps).toBeGreaterThan(5);
    expect(Math.abs(wheelGap(ride!.pacer!, ride!.routeD))).toBeLessThan(5);
  });

  it('gets you further for the same power', () => {
    pedal(300, 168);
    const alone = s().ride!.routeD;
    s().endRide();
    s().startRide();
    s().setPace({ on: true, watts: 180 });
    pedal(300, 168);
    expect(s().ride!.routeD).toBeGreaterThan(alone * 1.015);
  });

  it('stops when you stop, and goes when you go', () => {
    s().setPace({ on: true, watts: 180 });
    pedal(120, 180);
    pedal(180, 0);
    expect(s().ride!.paused).toBe(true);
    const at = s().ride!.pacer!;
    expect(at.mps).toBe(0);
    pedal(30, 0);
    expect(s().ride!.pacer).toEqual(at);
    pedal(5, 180);
    expect(s().ride!.pacer!.d).toBeGreaterThan(at.d);
  });

  it('is there instead of ERG, never as well', () => {
    s().setFreeErg({ on: true, watts: 150 });
    s().setPace({ on: true });
    expect(s().freeErg.on).toBe(false);
    s().setFreeErg({ on: true });
    expect(s().pace.on).toBe(false);
    pedal(1, 150);
    expect(s().ride!.pacer).toBeUndefined();
  });

  it('takes harder and easier, while the shifters still shift', () => {
    s().setPace({ on: true, watts: 180 });
    const { gear } = s();
    s().controllerAction('harder');
    expect(s().pace.watts).toBe(185);
    expect(s().gear).toBe(gear);
    s().controllerAction('shiftUp');
    expect(s().pace.watts).toBe(185);
    expect(s().gear).toBe(gear + 1);
  });

  it('leaves for a workout, and at the end of the ride', () => {
    s().setPace({ on: true });
    pedal(5, 150);
    s().startChallenge(WORKOUTS[0].id);
    pedal(1, 150);
    expect(s().pace.on).toBe(false);
    expect(s().ride!.pacer).toBeUndefined();
    s().setPace({ on: true });
    expect(s().pace.on).toBe(false);
    s().endRide();
    s().startRide();
    s().setPace({ on: true });
    s().endRide();
    expect(s().pace.on).toBe(false);
  });

  it("needs nothing of the trainer but the rider's power", () => {
    fake.state.canErg = false;
    s().setPace({ on: true, watts: 180 });
    pedal(60, 180);
    expect(s().pace.on).toBe(true);
    expect(s().ride!.pacer).toBeDefined();
    fake.state.canErg = true;
  });
});
