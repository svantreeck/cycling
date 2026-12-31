import { RAMP_TEST, WORKOUTS } from '../game/challenges';
import { getRoute, routeAt } from '../game/routes';
import { SEGMENT_KINDS } from '../game/segments';
import { finishRun } from './finishRun';
import { defaultProfile, type Profile } from './persistence';
import { advanceRide, finishRide, gainXp, newRide, standstill, type Advance, levelUp, together } from './rideSession';

const START = new Date(2026, 11, 17, 18, 0).getTime();
const DAY = 86_400_000;
const track = { points: [], distance: 5000 };

/** Ride `sec` one-second readings on from `from`, or from the start of the valley loop. */
function ride(sec: number, power: number, opts: { cadence?: number; hr?: number; from?: Advance; profile?: Profile; startM?: number } = {}): Advance & { all: Advance[] } {
  const { cadence = 85, hr = null } = opts;
  let a = opts.from ?? ({ ride: { ...newRide('valley', START), routeD: opts.startM ?? 0 }, profile: opts.profile ?? defaultProfile(), rolling: standstill() } as Advance);
  const t0 = a.ride.lastT ?? 0;
  const all: Advance[] = [];
  for (let i = 1; i <= sec; i++) {
    a = advanceRide(a.ride, a.profile, a.rolling, { sample: { t: t0 + i * 1000, power, cadence, speedKph: 0 }, heartRate: hr, now: START + i * 1000, today: '2026-12-17' });
    all.push(a);
  }
  return { ...a, all };
}

describe('riding, one reading at a time', () => {
  it('adds up time, work, zones, heart rate and XP, and moves along the road', () => {
    const a = ride(61, 150, { hr: 130 }); // the first reading only starts the clock
    expect(a.ride).toMatchObject({ elapsedSec: 60, joules: 9000, maxPower: 150, hrSec: 60, maxHr: 130, paused: false });
    expect(a.ride.zoneSec).toEqual([0, 60, 0, 0, 0, 0, 0]);
    expect(a.ride.xp).toBeCloseTo(12, 5);
    expect(a.profile.levels.totalXp).toBeCloseTo(12, 5);
    expect(a.ride.routeD).toBeGreaterThan(200);
    expect(a.kph).toBeGreaterThan(20);
  });

  it('never changes what it was given', () => {
    const before = newRide('valley', START);
    const copy = structuredClone(before);
    advanceRide({ ...before, lastT: 0 }, defaultProfile(), standstill(), { sample: { t: 1000, power: 200, cadence: 90, speedKph: 0 }, heartRate: 120, now: START, today: '2026-12-17' });
    expect(before).toEqual(copy);
  });

  it('coasts when the rider stops pedaling, then pauses until they start again', () => {
    const moving = ride(30, 200);
    const coasting = ride(10, 0, { cadence: 0, from: moving });
    expect(coasting.ride.paused).toBe(false);
    expect(coasting.kph).toBeGreaterThan(15);
    expect(coasting.kph).toBeLessThan(moving.kph);
    const stopped = ride(120, 0, { cadence: 0, from: coasting });
    expect(stopped.ride.paused).toBe(true);
    expect(stopped.rolling.mps).toBe(0);
    const again = ride(5, 200, { from: stopped });
    expect(again.ride).toMatchObject({ paused: false, elapsedSec: stopped.ride.elapsedSec + 5 });
  });

  it('pauses after 5 s when the bike has hardly got going', () => {
    const crawl = ride(2, 60);
    const stopped = ride(10, 0, { cadence: 0, from: crawl });
    expect(stopped.ride.paused).toBe(true);
    expect(stopped.ride.elapsedSec).toBe(crawl.ride.elapsedSec + 4);
  });

  it('coasts all the way down a mountain', () => {
    const route = getRoute('emberwood');
    const down = Array.from({ length: Math.floor(route.lengthM / 50) }, (_, i) => i * 50).find((d) => [0, 200, 400, 600, 800].every((x) => routeAt(route, d + x).grade < -3))!;
    let a = { ride: { ...newRide('emberwood', START), routeD: down, lastT: 0 }, profile: defaultProfile(), rolling: { mps: 10, lastT: 0 } } as Advance;
    a = ride(60, 0, { cadence: 0, from: a });
    expect(a.ride.paused).toBe(false);
    expect(a.kph).toBeGreaterThan(35);
  });

  it("a stop doesn't cancel the lap: its clock runs on, even if the trainer goes quiet meanwhile", () => {
    const lapSec = (x: Advance) => x.ride.elapsedSec - x.ride.quests.lap!.startSec;
    const moving = ride(30, 200);
    expect(lapSec(moving)).toBe(29);
    const stopped = ride(10, 0, { cadence: 0, from: moving });
    expect(lapSec(stopped)).toBe(39);
    const sample = { t: stopped.ride.lastT! + 600_000, power: 200, cadence: 85, speedKph: 0 };
    const back = advanceRide(stopped.ride, stopped.profile, stopped.rolling, { sample, heartRate: null, now: START, today: '2026-12-17' });
    expect(lapSec(back)).toBe(639);
    expect(back.ride.elapsedSec).toBe(stopped.ride.elapsedSec + 5);
  });

  it('a gap in the readings counts as 5 s at most', () => {
    const a = ride(10, 200);
    const b = advanceRide(a.ride, a.profile, a.rolling, { sample: { t: a.ride.lastT! + 60_000, power: 200, cadence: 85, speedKph: 0 }, heartRate: null, now: START, today: '2026-12-17' });
    expect(b.ride.elapsedSec).toBe(a.ride.elapsedSec + 5);
  });

  it('a sprint time is worth saving straight away, with its XP', () => {
    const sprint = getRoute('valley').segments[0];
    const a = ride(60, 400, { startM: sprint.startM - 50 });
    const done = a.all.filter((x) => x.worthSaving);
    expect(done.length).toBeGreaterThanOrEqual(1);
    expect(done[0].profile.segments[sprint.id].count).toBe(1);
    expect(done[0].profile.levels.totalXp).toBeGreaterThan(SEGMENT_KINDS.sprint.xp);
  });
});

describe('XP', () => {
  it('celebrates a new level, with the tier it brings, and nothing otherwise', () => {
    const p = { ...defaultProfile(), levels: { level: 4, xp: 0, totalXp: 0 } };
    expect(gainXp(p, 10).celebrations).toEqual([]);
    const up = gainXp(p, 700);
    expect(up.profile.levels.level).toBe(5);
    expect(up.celebrations).toMatchObject([{ kind: 'levelUp', levels: [5], tiers: [{ title: 'Domestique' }] }]);
  });

  it('celebrates each star past the top level', () => {
    const p = { ...defaultProfile(), levels: { level: 100, xp: 49_990, totalXp: 500_000 } };
    expect(gainXp(p, 5).celebrations).toEqual([]);
    expect(gainXp(p, 20).celebrations).toEqual([{ kind: 'star', stars: 1 }]);
  });
});

describe('what there was to celebrate on a ride', () => {
  it('comes again after it as one of each kind', () => {
    const all = together([levelUp(3, 4), { kind: 'earned', ids: ['century'] }, levelUp(4, 6), { kind: 'star', stars: 1 }, { kind: 'earned', ids: ['sprinter'] }, { kind: 'star', stars: 2 }]);
    expect(all).toEqual([{ kind: 'levelUp', levels: [4, 5, 6], tiers: [expect.objectContaining({ title: 'Domestique' })] }, { kind: 'earned', ids: ['century', 'sprinter'] }, { kind: 'star', stars: 2 }]);
  });
});

describe('finishing a ride', () => {
  it('sums it up and adds it to the history', () => {
    const a = ride(121, 210, { hr: 140 });
    const f = finishRide(a.ride, a.profile, track);
    expect(f.summary).toMatchObject({ id: `${START}`, durationSec: 120, kj: 25, avgPower: 210, maxPower: 210, avgHr: 140, maxHr: 140, distanceM: 5000, route: { id: 'valley', laps: 0 } });
    expect(f.kept).toBe(true);
    expect(f.profile.rides).toEqual([f.summary]);
    expect(f.profile.stats.threshold).toBeGreaterThan(0);
  });

  it('notes the best 20 minutes, and whether it was the simulator', () => {
    const points = (sec: number) => Array.from({ length: sec }, (_, i) => ({ sec: i, power: 205, cadence: 85, speedKph: 25, distanceM: i * 7 }));
    const a = ride(121, 205);
    const f = finishRide(a.ride, a.profile, { points: points(1500), distance: 5000 });
    expect(f.summary.best20W).toBe(205);
    expect(f.summary.simulated).toBeUndefined();
    expect(finishRide(a.ride, a.profile, { points: points(600), distance: 5000 }).summary.best20W).toBeUndefined();
    // a few seconds of it is enough, even if a trainer took over
    const sim = advanceRide(a.ride, a.profile, a.rolling, { sample: { t: a.ride.lastT! + 1000, power: 900, cadence: 85, speedKph: 0 }, heartRate: null, simulated: true, now: START, today: '2026-12-17' });
    const after = ride(60, 205, { from: sim });
    expect(finishRide(after.ride, after.profile, track).summary.simulated).toBe(true);
  });

  it("doesn't keep a ride under a minute, though its XP stays", () => {
    const a = ride(40, 210);
    const f = finishRide(a.ride, a.profile, track);
    expect(f.kept).toBe(false);
    expect(f.profile.rides).toEqual([]);
    expect(f.profile.levels.totalXp).toBeGreaterThan(0);
  });
});

describe('finishing a workout or the ramp test', () => {
  const passed = { passed: true, aborted: false, reason: '' };
  const wk = WORKOUTS[0];

  it("counts it, pays its XP and claims the bonus only for today's ride", () => {
    const { profile, outcome } = finishRun(defaultProfile(), wk, passed, false, START);
    expect(profile.completed[wk.id]).toEqual({ attempts: 1, count: 1, lastCompletedAt: START });
    expect(outcome.xp).toBe(wk.xpReward);
    expect(profile.levels.totalXp).toBe(wk.xpReward);
    expect(profile.bonusClaimedOn).toBeUndefined();
    expect(finishRun(defaultProfile(), wk, passed, true, START).profile.bonusClaimedOn).toBe('2026-12-17');
  });

  it('one ended early counts as an attempt and nothing more', () => {
    const { profile, outcome } = finishRun(defaultProfile(), wk, { passed: false, aborted: true, reason: '' }, true, START);
    expect(profile.completed[wk.id]).toMatchObject({ attempts: 1, count: 0 });
    expect(outcome.xp).toBe(0);
    expect(profile.bonusClaimedOn).toBeUndefined();
  });

  it('a passed ramp test sets the FTP, and at the end of a block earns one promotion', () => {
    const day26 = START + 2 * DAY; // the last days of a 28-day block that began on a Monday
    const p: Profile = { ...defaultProfile(), plan: { goal: 'ftp', minutesByDay: [60, 60, 60, 60, 60, 60, 60], createdAt: START - 24 * DAY } };
    const first = finishRun(p, RAMP_TEST, { ...passed, newFtp: 220 }, false, day26);
    expect(first.profile).toMatchObject({ ftp: 220, ftpHistory: [{ at: day26, ftp: 220 }], promotions: [{ block: 1, oldFtp: 200, newFtp: 220 }] });
    expect(first.outcome.promotion).toEqual({ rank: 1, block: 1 });
    expect(first.outcome.lines).toContain('Training block 1 complete: 300 XP');
    const second = finishRun(first.profile, RAMP_TEST, { ...passed, newFtp: 225 }, false, day26 + DAY);
    expect(second.profile.promotions).toHaveLength(1);
    expect(second.outcome.promotion).toBeUndefined();
  });

  it('a ramp test stopped too early leaves the FTP alone', () => {
    const { profile } = finishRun(defaultProfile(), RAMP_TEST, { passed: false, aborted: false, reason: '', newFtp: 120 }, false, START);
    expect(profile.ftp).toBe(200);
    expect(profile.ftpHistory).toEqual([]);
  });
});
