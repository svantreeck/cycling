import { vi } from 'vitest';
import type { TrainerSample } from '../ble/trainer';
import { suggestToday } from '../game/coach';
import { getRoute } from '../game/routes';
import { SEGMENT_KINDS } from '../game/segments';

/** A trainer the test drives by hand: it records what it was told and emits the samples we give it. */
const fake = vi.hoisted(() => {
  const state = { grades: [] as number[], erg: [] as number[], emit: (_s: TrainerSample) => {} };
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
    async setErgPower(w: number) {
      state.erg.push(w);
    }
    async setFreeRide(g = 0) {
      state.grades.push(g);
    }
  }
  return { state, FakeTrainer };
});
vi.mock('../ble/mockTrainer', () => ({ MockTrainer: fake.FakeTrainer }));

const { useGame } = await import('./gameStore');

const ember = getRoute('emberwood');
const peak = ember.segments[0];
let t = 0;
/** Ride `sec` seconds at `power`, one sample a second. */
function pedal(sec: number, power: number) {
  for (let i = 0; i < sec; i++) {
    vi.setSystemTime(Date.now() + 1000);
    fake.state.emit({ t: (t += 1000), power, cadence: 85, speedKph: 30 });
  }
}

describe('riding a route', () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 17, 18, 0));
    await useGame.getState().connectMock();
    useGame.getState().updateProfile({ settings: { ...useGame.getState().profile.settings, onboarded: true, climbFeel: 0.5 } });
  });

  it('goes to a land by its own route, or from its start in the world when that is picked', () => {
    const { setRoute, goTo } = useGame.getState();
    setRoute('lake');
    goTo('emberwood');
    expect(useGame.getState().routeId).toBe('emberwood');
    setRoute('world');
    goTo('rolling');
    expect(useGame.getState()).toMatchObject({ routeId: 'world', tripStart: 'hills' });
  });

  it('starts on the chosen route and remembers it for next time', () => {
    useGame.getState().setRoute('emberwood');
    useGame.getState().startRide();
    const s = useGame.getState();
    expect(s.ride?.routeId).toBe('emberwood');
    expect(s.profile.lastRoute).toBe('emberwood');
  });

  it('moves along the road at the physics speed, slower uphill', () => {
    pedal(60, 200);
    const flat = useGame.getState().virtualKph!;
    expect(useGame.getState().ride!.routeD).toBeGreaterThan(300);
    expect(flat).toBeGreaterThan(18);
    // ride on to the climb, then up it
    while (useGame.getState().ride!.routeD < peak.startM + 300) pedal(10, 250);
    expect(useGame.getState().virtualKph!).toBeLessThan(flat * 0.7);
  });

  it('in Sim mode the trainer feels half the gradient (Climb feel 50%) in the 1:1 gear', () => {
    pedal(3, 250);
    // the grade is re-sent only when it changes, so compare the last one sent with the road where we are now
    const road = ember.grades[Math.floor((useGame.getState().ride!.routeD % ember.lengthM) / ember.stepM)];
    const sent = fake.state.grades.at(-1)!;
    expect(sent).toBeGreaterThan(road * 0.5 - 1);
    expect(sent).toBeLessThan(road * 0.5 + 1);
  });

  it('a climb started at the arch and ridden to the summit earns climb XP and a best time', () => {
    const xpBefore = useGame.getState().ride!.xp;
    while (useGame.getState().ride!.routeD < peak.endM + 50) pedal(10, 250);
    const s = useGame.getState();
    expect(s.ride!.quests.segments).toHaveLength(1);
    expect(s.ride!.xp - xpBefore).toBeGreaterThan(SEGMENT_KINDS.climb.xp);
    expect(s.profile.segments[peak.id].bestSec).toBeGreaterThan(600);
    expect(s.questFeed.some((e) => e.kind === 'segmentFinish')).toBe(true);
  });

  it('the ride summary records the route, waystones and climbs', () => {
    useGame.getState().endRide();
    const r = useGame.getState().lastRide!;
    expect(r.route).toMatchObject({ id: 'emberwood', laps: 0 });
    expect(r.route!.waystones).toBeGreaterThan(5);
    expect(r.route!.segments[0]).toMatchObject({ id: peak.id, kind: 'climb' });
    expect(r.xpEarned).toBeGreaterThanOrEqual(r.route!.questXp);
  });

  it('a time can be deleted, keeping the XP and the ride it came from', () => {
    const before = useGame.getState().profile;
    useGame.getState().deleteSegmentTime(peak.id, 0);
    const after = useGame.getState().profile;
    expect(after.segments[peak.id].bestSec).toBeUndefined();
    expect(after.segments[peak.id].count).toBe(1);
    expect(after.levels).toEqual(before.levels);
    expect(after.rides).toEqual(before.rides);
  });

  it("on the coach's mountain day, A rides from the start picked in the world, and the mountain by itself otherwise", () => {
    const { profile, setRoute, setTripStart, dismissSummary, controllerAction, endRide } = useGame.getState();
    dismissSummary();
    // three easy rides, the last two days ago: rested, and due a hard day
    const easy = (days: number) => ({ ...profile.rides[0], id: `easy${days}`, startedAt: Date.now() - days * 86400000, durationSec: 2700, zoneSec: [0, 2700, 0, 0, 0, 0, 0], tss: 30, simulated: false, route: undefined, challenges: [], feel: 'right' as const });
    useGame.setState({ celebrations: [], profile: { ...profile, rides: [easy(9), easy(6), easy(2)], ftpHistory: [{ at: Date.now() - 20 * 86400000, ftp: profile.ftp }] } });
    expect(suggestToday(useGame.getState().profile).free).toMatchObject({ routeId: 'emberwood', leads: true });
    setRoute('world');
    setTripStart('valley');
    controllerAction('select');
    expect(useGame.getState().ride).toMatchObject({ routeId: 'world', trip: { start: 'valley' } });
    endRide();
    dismissSummary();
    useGame.setState({ celebrations: [] });
    setRoute('lake');
    controllerAction('select');
    expect(useGame.getState().ride?.routeId).toBe('emberwood');
  });
});
