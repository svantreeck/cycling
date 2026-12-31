/** Whatever a rider does with a workout's steps, the ride is worth what they rode, and the workout what it's worth. */
import { vi } from 'vitest';
import type { TrainerSample } from '../ble/trainer';
import { WORKOUTS } from '../game/challenges';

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
const g = useGame.getState;
const workout = WORKOUTS.find((w) => w.id === 'wk-vo2-5x2')!;
const isWork = (label: string) => (s: { label: string }) => s.label.startsWith(label);

let t = 0;
let ridden = { sec: 0, stress: 0, joules: 0 };
/** Ride for so long, at what the trainer asks for. */
function ride(sec: number) {
  for (let i = 0; i < sec; i++) {
    vi.setSystemTime(Date.now() + 1000);
    // paused, the workout waits, but what they soft-pedal still counts for the ride
    const power = g().runSnap?.targetWatts ?? 100;
    fake.state.emit({ t: (t += 1000), power, cadence: 90, speedKph: 30 });
    ridden = { sec: ridden.sec + 1, stress: ridden.stress + (power / g().profile.ftp) ** 2, joules: ridden.joules + power };
  }
}
const clear = () => {
  while (g().celebrations.length) g().dismissCelebration();
};

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 17, 18, 0));
  await g().connectMock();
  g().updateProfile({ ftp: 200, settings: { ...g().profile.settings, onboarded: true } });
});

it.each([
  ['as it is', () => {}],
  [
    'with steps skipped, one started over and one gone back to',
    () => {
      const find = (label: string) => g().run!.steps.findIndex(isWork(label));
      g().goToStep(find('VO₂max 2'));
      ride(40);
      g().goToStep(find('VO₂max 2'));
      ride(150);
      expect(g().run!.changeAt(find('VO₂max 1'))).toBe('back');
      g().goToStep(find('VO₂max 1'));
    },
  ],
  [
    'with an interval once more, taken back and then done after all, and a pause',
    () => {
      const first = g().run!.steps.findIndex(isWork('VO₂max 1'));
      ride(g().run!.steps.slice(0, first + 1).reduce((a, s) => a + s.durationSec, 0) + 30);
      g().goToStep(first);
      ride(5);
      g().controllerAction('undo');
      g().controllerAction('hold');
      ride(20);
      g().controllerAction('hold');
      g().goToStep(first);
      expect(g().run!.steps).toHaveLength(workout.steps.length + 1);
    },
  ],
])('a workout %s', (_, change) => {
  g().startChallenge(workout.id);
  ridden = { sec: 0, stress: 0, joules: 0 };
  // the first reading only starts the clock
  ride(1);
  ridden = { sec: 0, stress: 0, joules: 0 };
  change();
  for (let i = 0; i < 7200 && g().run; i++) ride(1);
  // it's paid in full and counted once, and on top of that there's what was ridden
  expect(g().outcome).toMatchObject({ challenge: { id: workout.id }, result: { passed: true } });
  const [{ xp }] = g().ride!.challenges;
  expect(xp).toBeGreaterThanOrEqual(workout.xpReward);
  g().endRide();
  const { lastRide: summary, profile } = g();
  expect(summary!.challenges).toEqual([{ id: workout.id, passed: true, xp }]);
  expect(summary!.tss).toBe(Math.round(ridden.stress / 36));
  expect(summary!.kj).toBe(Math.round(ridden.joules / 1000));
  expect(summary!.durationSec).toBe(ridden.sec);
  expect(profile.rides.at(-1)).toEqual(summary);
  clear();
  g().dismissSummary();
});

it('each of them is worth the same, but for what was ridden', () => {
  const rides = g().profile.rides.slice(-3);
  // the first was the day's ride too, for half as much again
  expect(rides.map((r) => r.challenges[0].xp >= workout.xpReward)).toEqual([true, true, true]);
  expect(new Set(rides.slice(1).map((r) => r.challenges[0].xp)).size).toBe(1);
  expect(g().profile.completed[workout.id]).toMatchObject({ count: 3, attempts: 3 });
  // more was ridden with an interval more
  expect(rides[2].tss!).toBeGreaterThan(rides[0].tss!);
});
