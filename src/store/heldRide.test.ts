import type { TrainerSample } from '../ble/trainer';
import { WORKOUTS } from '../game/challenges';
import { RUN_UP_M } from '../game/world/trip';

/** A trainer the test drives by hand, which notes the watts it's asked for. */
const fake = vi.hoisted(() => {
  const state = { emit: (_s: TrainerSample) => {}, asked: [] as number[] };
  class FakeTrainer {
    name = 'Fake';
    kind = 'mock' as const;
    capabilities = { erg: true, simulation: true };
    async connect() {}
    async disconnect() {}
    onSample(cb: (s: TrainerSample) => void) {
      state.emit = cb;
      return () => {};
    }
    onDisconnect() {
      return () => {};
    }
    async setErgPower(watts: number) {
      state.asked.push(watts);
    }
    async setFreeRide() {}
  }
  return { state, FakeTrainer };
});
const device = vi.hoisted(() => ({ has3D: true }));
vi.mock('../ble/mockTrainer', () => ({ MockTrainer: fake.FakeTrainer }));
vi.mock('../has3d', () => ({ has3D: () => device.has3D }));

const { useGame } = await import('./gameStore');
const { riddenM } = await import('./rideSession');
const g = useGame.getState;

let t = 0;
function pedal(sec: number, power = 150) {
  for (let i = 0; i < sec; i++) {
    vi.setSystemTime(Date.now() + 1000);
    fake.state.emit({ t: (t += 1000), power, cadence: 85, speedKph: 30 });
  }
}
const workout = WORKOUTS[0];
/** as the 3D view does when it comes, goes, or gives up */
const show = (shown: boolean) => g().setWorldShown(shown);

describe('a ride started while the world is still loading', () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 30, 18, 0));
    await g().connectMock();
  });
  afterAll(() => void vi.useRealTimers());
  beforeEach(() => {
    device.has3D = true;
    fake.state.asked = [];
  });
  afterEach(() => {
    g().endRide();
    g().dismissSummary();
    show(false);
  });

  it('waits at the start line, and then starts from nothing', () => {
    g().startRide();
    pedal(20);
    expect(g()).toMatchObject({ held: true, virtualKph: 0, sample: { power: 150, cadence: 85 } });
    expect(g().ride).toMatchObject({ elapsedSec: 0, routeD: -RUN_UP_M, joules: 0, xp: 0, paused: false });
    show(true);
    pedal(11); // the first reading only starts the clock
    expect(g().ride).toMatchObject({ elapsedSec: 10, joules: 1500 });
    expect(riddenM(g().ride!)).toBeGreaterThan(10);
    expect(riddenM(g().ride!)).toBeLessThan(80);
  });

  it("doesn't start a workout's clock either, though the trainer has its first watts", () => {
    g().startChallenge(workout.id);
    expect(fake.state.asked).toHaveLength(1);
    pedal(20);
    expect(g().runSnap).toMatchObject({ stepIndex: 0, stepElapsedSec: 0 });
    show(true);
    pedal(11);
    expect(g().runSnap).toMatchObject({ stepIndex: 0, stepElapsedSec: 10 });
    expect(g().ride!.elapsedSec).toBe(10);
  });

  it('goes at once when the world is in view already, or there is none', () => {
    show(true);
    g().startChallenge(workout.id);
    pedal(11);
    expect(g().runSnap!.stepElapsedSec).toBe(10);
    g().endRide();
    show(false);
    device.has3D = false;
    g().startChallenge(workout.id);
    pedal(11);
    expect(g().runSnap!.stepElapsedSec).toBe(10);
  });

  it("isn't stopped by a world that's built again", () => {
    show(true);
    g().startChallenge(workout.id);
    pedal(11);
    show(false);
    pedal(10);
    expect(g().runSnap!.stepElapsedSec).toBe(20);
  });

  it("doesn't wait for ever", () => {
    g().startChallenge(workout.id);
    pedal(89);
    expect(g().held).toBe(true);
    pedal(12);
    expect(g().held).toBe(false);
    expect(g().runSnap!.stepElapsedSec).toBe(11);
  });

  it('can be given up, and is as if it had never been', () => {
    const rides = g().profile.rides.length;
    g().setPace({ on: true });
    g().startChallenge(workout.id);
    pedal(5);
    g().cancelRide();
    expect(g()).toMatchObject({ ride: null, run: null, runSnap: null, held: false, lastRide: null, screen: 'home' });
    expect(g().profile.rides).toHaveLength(rides);
    // but only until it has begun
    g().startRide();
    show(true);
    g().cancelRide();
    expect(g().ride).not.toBeNull();
  });

  it('that ends before it began leaves nothing behind', () => {
    const rides = g().profile.rides.length;
    g().startChallenge(workout.id);
    pedal(70);
    g().endRide();
    expect(g()).toMatchObject({ ride: null, run: null, held: false });
    expect(g().profile.rides).toHaveLength(rides);
  });
});
