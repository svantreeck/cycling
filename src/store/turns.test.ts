import { vi } from 'vitest';
import type { TrainerSample } from '../ble/trainer';
import { WORKOUTS } from '../game/challenges';
import { tripRoute } from '../game/world/trip';

/** A trainer the test drives by hand. */
const fake = vi.hoisted(() => {
  const state = { emit: (_s: TrainerSample) => {} };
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
    async setErgPower() {}
    async setFreeRide() {}
  }
  return { state, FakeTrainer };
});
vi.mock('../ble/mockTrainer', () => ({ MockTrainer: fake.FakeTrainer }));

const { useGame } = await import('./gameStore');
const { riddenBy, turnNow } = await import('./rideSlice');
const g = useGame.getState;
const A = (how: 'select' | 'hold' = 'select') => g().controllerAction(how);

const { turns } = tripRoute({ start: 'town', switched: [] });
const top = turns.find((t) => t.exit.to === 'lakeToMountain')!;
let t = 0;
/** Put the rider this far before the place where the roads part, riding along at some 11 m/s. */
function before(m: number, power = 300) {
  useGame.setState((s) => ({ ride: { ...s.ride!, trip: { start: 'town', switched: [] }, routeD: top.parts - m - 60 } }));
  while (g().ride!.routeD < top.parts - m) {
    vi.setSystemTime(Date.now() + 100);
    fake.state.emit({ t: (t += 100), power, cadence: 90, speedKph: 40 });
  }
}
const goesUp = () => tripRoute(g().ride!.trip!).turns[top.nth].takes;

describe('A at a junction', () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 17, 18, 0));
    await g().connectMock();
    g().updateProfile({ settings: { ...g().profile.settings, onboarded: true } });
    g().startRide();
    // up to speed
    for (let i = 0; i < 60; i++) {
      vi.setSystemTime(Date.now() + 1000);
      fake.state.emit({ t: (t += 1000), power: 300, cadence: 90, speedKph: 40 });
    }
  });
  beforeEach(() => useGame.setState({ workoutMap: null }));

  it('turns, and turns back, right up to where the roads part, which is after the other one begins', () => {
    before(150);
    A();
    expect(goesUp()).toBe(true);
    before(8);
    expect(g().ride!.routeD).toBeGreaterThan(top.at + 50);
    expect(goesUp()).toBe(false);
    A();
    expect(goesUp()).toBe(true);
    A();
    expect(goesUp()).toBe(false);
  });

  it('goes by where the rider is when they press, not where they were at the last reading', () => {
    before(8);
    vi.setSystemTime(Date.now() + 1000);
    expect(riddenBy(g())).toBeGreaterThan(top.parts);
    expect(turnNow(g())).toMatchObject({ turn: { nth: top.nth }, open: false });
    A();
    expect(goesUp()).toBe(false);
    // no further than that, though, however long the readings stay away
    const at = riddenBy(g());
    vi.setSystemTime(Date.now() + 60_000);
    expect(riddenBy(g()) - at).toBeLessThan(10);
  });

  it('a press just too late does nothing else instead, but a hold still pauses the workout', () => {
    g().startChallenge(WORKOUTS.find((w) => w.steps.length >= 5)!.id);
    g().jumpToStep(2);
    before(0);
    expect(turnNow(g())!.open).toBe(false);
    A();
    expect(g().runSnap!.stepIndex).toBe(2);
    expect(g().workoutMap).toBeNull();
    A('hold');
    expect(g().runSnap!.manualPause).toBe(true);
    A('hold');
    // at the junction itself a hold is a slow press
    before(50);
    A('hold');
    expect(goesUp()).toBe(true);
    expect(g().runSnap!.manualPause).toBe(false);
    // and past it A is for the workout again: the jump can be undone
    useGame.setState((s) => ({ ride: { ...s.ride!, routeD: top.forks + 200 } }));
    A();
    expect(g().runSnap!.stepIndex).toBe(0);
  });

  it("riding free, a hold is a slow press there too; once you've stopped it ends the ride, as the screen says", () => {
    g().endRide();
    g().dismissSummary();
    while (g().celebrations.length) g().dismissCelebration();
    g().startRide();
    before(100);
    A('hold');
    expect(goesUp()).toBe(true);
    expect(g()).toMatchObject({ freeErg: { on: false }, pace: { on: false } });
    for (let i = 0; i < 400 && !g().ride!.paused; i++) {
      vi.setSystemTime(Date.now() + 1000);
      fake.state.emit({ t: (t += 1000), power: 0, cadence: 0, speedKph: 0 });
    }
    useGame.setState((s) => ({ ride: { ...s.ride!, routeD: top.parts - 60 } }));
    expect(turnNow(g())).toMatchObject({ open: true });
    A();
    expect(goesUp()).toBe(false);
    A('hold');
    expect(g().ride).toBeNull();
  });
});
