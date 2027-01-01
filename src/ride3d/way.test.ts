import { ChallengeRun } from '../game/challengeEngine';
import { RAMP_TEST, type Step } from '../game/challenges';
import { REFERENCE_SETUP } from '../game/physics';
import { getRoute } from '../game/routes';
import { listOf } from '../game/stepList';
import { START_IDS, routeOf, switchTurn, tripRoute, type StartId, type Trip } from '../game/world/trip';
import { defaultProfile } from '../store/persistence';
import { advanceRide, bikeNow, newRide, standstill } from '../store/rideSession';
import { rng } from './kit';
import { FAR_M, Holding, LANES, NO_WAY, stepColorAt, stepSays, stepShare, wayAhead, wideFor, type Riding } from './way';

const steps: Step[] = [
  { label: 'Warm up', kind: 'warmup', durationSec: 120, mode: 'erg', targetPctFtp: 55 },
  { label: 'Interval', kind: 'work', durationSec: 10, mode: 'erg', targetPctFtp: 100 },
  { label: 'Sprint', kind: 'effort', durationSec: 5, mode: 'free' },
  { label: 'Cool down', kind: 'cooldown', durationSec: 600, mode: 'erg', targetPctFtp: 50 },
];
const lake = getRoute('lake');
const on = (r: Partial<Riding>): Riding => ({ route: lake, d: 1000, v: 10, turn: null, attempt: null, workout: null, gap: null, ...r });
const rider = { heightCm: 178, weightKg: 82 };
const workout = { steps: listOf(steps), stepIndex: 0, stepElapsedSec: 110, ftp: 200, offsetW: 0, holds: 110, rider, bike: REFERENCE_SETUP };

/**
 * Ride the ramp test with a trainer that takes a moment to change its watts, and wobbles: how far off it was at most where
 * each of its steps was said to end (m), from when it came into sight, or with so many seconds left.
 */
function rampFrom(start: StartId, { ftp, every = 250, share = 1, within = Infinity, ...size }: { ftp: number; heightCm: number; weightKg: number; every?: number; share?: number; within?: number }) {
  const run = new ChallengeRun(RAMP_TEST, ftp);
  const [holding, random] = [new Holding(), rng(3)];
  let a: Pick<ReturnType<typeof advanceRide>, 'ride' | 'profile' | 'rolling'> = { ride: newRide('world', 0, start), profile: { ...defaultProfile(), ftp, ...size }, rolling: standstill() };
  const said: { step: number; d: number; ends: number; left: number }[] = [];
  let watts = 0;
  for (let t = 0; !run.done; t += every) {
    watts += (run.snapshot().targetWatts! * share - watts) * Math.min(1, every / 1500);
    const sample = { t, power: Math.round(watts * (0.96 + random() * 0.08)), cadence: 85, speedKph: 0 };
    a = advanceRide(a.ride, a.profile, a.rolling, { sample, heartRate: null, now: t, today: '2026-12-31' });
    run.update(sample);
    const { step, stepIndex, stepElapsedSec, stepRemainingSec: left, offsetW } = run.snapshot();
    holding.add(every / 1000, step, { ftp, offsetW }, sample.power);
    const { ride, profile, rolling } = a;
    const { lanes } = wayAhead(on({ route: routeOf(ride), d: ride.routeD, v: rolling.mps, workout: { steps: run.steps, stepIndex, stepElapsedSec, ftp, offsetW, holds: holding.watts, rider: profile, bike: bikeNow(profile, ride) } }));
    said.push({ step: stepIndex, d: ride.routeD, ends: lanes[0].toM, left });
  }
  return RAMP_TEST.steps.flatMap((_, i) => {
    const seen = said.filter(({ step, d, ends, left }) => step === i && ends < d + FAR_M && left < within);
    const ended = said.find(({ step }) => step === i + 1);
    return ended && seen.length ? [Math.max(...seen.map(({ ends }) => Math.abs(ends - ended.d)))] : [];
  });
}

describe("a workout's steps", () => {
  it('lie one after the other from the rider on, as far as can be seen', () => {
    const { lanes } = wayAhead(on({ workout }));
    expect(lanes.map((l) => l.id)).toEqual([0, 1, 2, 3]);
    expect(lanes.map((l) => l.fromM)).toEqual([1000, ...lanes.slice(0, 3).map((l) => l.toM)]);
    // 10 s at 10 m/s, or a little more or less, and the last goes on past what can be seen
    expect(lanes[0].toM / 1100).toBeCloseTo(1, 1);
    expect(lanes[3].toM).toBeGreaterThan(1000 + FAR_M);
    expect(lanes.map((l) => l.starts)).toEqual(['110 W', '200 W', 'SPRINT', '100 W']);
    // each at its own watts: with more of them they get further in the same time
    const long = (ftp: number) => wayAhead(on({ workout: { ...workout, ftp } })).lanes.slice(0, 2).map((l) => l.toM - l.fromM);
    expect(long(400)[0]).toBe(long(200)[0]);
    expect(long(400)[1]).toBeGreaterThan(long(200)[1] + 5);
    // the last one in sight is the last one laid
    expect(wayAhead(on({ v: 20, workout })).lanes.length).toBe(2);
    expect(wayAhead(on({ d: 0, workout: { ...workout, steps: listOf(Array.from({ length: 40 }, () => ({ ...steps[2], durationSec: 1 }))) } })).lanes.length).toBe(LANES);
  });

  it.each(START_IDS)('keep their place on the road from %s, up and down its hills, whoever rides', (start) => {
    for (const who of [{ heightCm: 163, weightKg: 52, ftp: 170 }, { heightCm: 193, weightKg: 110, ftp: 240 }, { heightCm: 193, weightKg: 110, ftp: 240, every: 1000 }]) {
      const off = rampFrom(start, who);
      expect(off.length).toBeGreaterThan(20);
      expect(Math.max(...off)).toBeLessThan(8);
    }
  });

  it('soon do so too for someone who rides at less than they ask for, as they go by what was ridden lately', () => {
    const who = { heightCm: 193, weightKg: 110, ftp: 240, share: 0.92 };
    expect(Math.max(...rampFrom('mountain', who))).toBeLessThan(20);
    expect(Math.max(...rampFrom('mountain', { ...who, within: 30 }))).toBeLessThan(3);
    const [holding, [easy, hard]] = [new Holding(), listOf(steps)];
    const ride = (sec: number, s: typeof easy, rides: number) => {
      for (let i = 0; i < sec * 4; i++) holding.add(0.25, s, workout, rides);
      return holding.watts;
    };
    expect(ride(0.25, easy, 0)).toBeCloseTo(110, 5);
    expect(ride(60, easy, 100)).toBeCloseTo(100, 0);
    // they'll go on as before after a stop, and another step asks for something else
    expect(ride(20, easy, 0)).toBeCloseTo(100, 0);
    expect(ride(0.25, hard, 0)).toBeCloseTo(200, 5);
  });

  it('are still laid out for someone who stands still, and for one who rides at nothing', () => {
    const [first, second] = wayAhead(on({ v: 0, workout })).lanes;
    // they'll get going first
    expect(first.toM).toBeGreaterThan(1010);
    expect(first.toM).toBeLessThan(wayAhead(on({ workout })).lanes[0].toM - 20);
    expect(second.fromM).toBe(first.toM);
    expect(wayAhead(on({ v: 0, workout: { ...workout, holds: 0, offsetW: -500, stepElapsedSec: 0 } })).lanes[0].toM).toBeLessThan(1001);
  });

  it('are wider the harder they are', () => {
    const [easy, hard, sprint] = wayAhead(on({ workout })).lanes.map((l) => l.wide);
    expect(easy).toBeCloseTo(0.55, 5);
    expect(hard).toBeCloseTo(1.7, 5);
    expect(sprint).toBeCloseTo(2.4, 5);
    for (let f = 0; f < 2; f += 0.05) expect(wideFor(f + 0.05)).toBeGreaterThanOrEqual(wideFor(f));
  });

  it('show the watts you ride at, in the color of the zone those are in', () => {
    const tempo = { label: 'Tempo', kind: 'work', durationSec: 600, mode: 'erg', targetPctFtp: 88 } as const;
    expect(stepSays(tempo, 200, 10)).toBe('186 W');
    expect(stepShare(tempo, 200, 10)).toBeCloseTo(0.93, 5);
    // 10 W more on an FTP of 200 W lifts 88% to 93%
    expect(stepColorAt(tempo, 200, 10)).not.toBe(stepColorAt(tempo, 200, 0));
    // where it's up to the rider their adjustment changes nothing
    expect([stepShare(steps[2], 200, 20), stepSays(steps[2], 200, 20)]).toEqual([1.5, 'SPRINT']);
    expect(stepSays({ label: 'Spin easy', kind: 'rest', durationSec: 60, mode: 'free' }, 200)).toBe('SPIN EASY');
  });

  it('come first on a climb, and nothing is said about the pacer', () => {
    const climb = lake.segments.find((s) => s.kind === 'climb')!;
    const way = wayAhead(on({ d: climb.startM + 50, attempt: climb.id, workout, gap: 9 }));
    expect(way.lanes[0].id).toBe(0);
    expect(way.slip).toBe(0);
  });
});

describe('climbs and sprints', () => {
  const climb = lake.segments.find((s) => s.kind === 'climb')!;
  const sprint = lake.segments.find((s) => s.kind === 'sprint')!;

  it('have their own color from their arch to their end, from as soon as they are in sight', () => {
    expect(wayAhead(on({ d: climb.startM - FAR_M - 5 }))).toBe(NO_WAY);
    const [up] = wayAhead(on({ d: climb.startM - 100 })).lanes;
    expect(up).toMatchObject({ fromM: climb.startM, toM: climb.endM });
    const [flat] = wayAhead(on({ d: sprint.startM + 30, attempt: sprint.id })).lanes;
    expect(flat.toM).toBe(sprint.endM);
    expect(flat.color).not.toBe(up.color);
    expect(up.starts).toBeUndefined();
  });

  it('are gone for a rider who is on one without being timed', () => {
    expect(wayAhead(on({ d: climb.startM + 60, attempt: null })).lanes).toEqual([]);
  });

  it('come round again on a loop', () => {
    const d = lake.lengthM * 2 + climb.startM - 50;
    expect(wayAhead(on({ d })).lanes[0].fromM).toBeCloseTo(d + 50, 3);
  });
});

describe('a junction', () => {
  const trip: Trip = { start: 'town', switched: [] };
  const top = tripRoute(trip).turns.find((t) => t.exit.to === 'lakeToMountain')!;
  const at = (t: Trip) => wayAhead(on({ route: tripRoute(t), d: top.at - 60, turn: tripRoute(t).turns[top.nth] }));

  it('shows the way you are going past it, and dashes along the other', () => {
    const { lanes, fork, other } = at(trip);
    expect(lanes).toHaveLength(1);
    expect(lanes[0].toM).toBeGreaterThan(top.forks);
    // the last arch before it is at the top of the climb
    expect(fork).toEqual({ nth: top.nth, at: top.at, takes: false, arch: lake.segments.find((s) => s.kind === 'climb')!.endM });
    expect(other).toMatchObject({ at: 0, on: top.at });
    expect(other!.fromM).toBeCloseTo(top.parts - top.at - 6, 3);
  });

  it('changes sides with the choice: the dashes are on the road you had', () => {
    const before = at(trip);
    const { fork, other } = at(switchTurn(trip, top.nth));
    expect(fork!.takes).toBe(true);
    expect(other!.route).not.toBe(before.other!.route);
    expect(other!.at).toBe(top.exit.d);
  });

  it('in a workout leaves the line to the steps', () => {
    const { lanes, other } = wayAhead(on({ route: tripRoute(trip), d: top.at - 60, turn: top, workout }));
    expect(lanes.map((l) => l.id)).toEqual([0, 1, 2, 3]);
    expect(other).not.toBeNull();
  });
});

describe('the pacer', () => {
  const calm = { d: 200 };
  it('has the road up to them turn orange as you slip back, and not while you hold the wheel', () => {
    expect(wayAhead(on({ ...calm, gap: 1 }))).toBe(NO_WAY);
    expect(wayAhead(on({ ...calm, gap: 2.9 }))).toBe(NO_WAY);
    expect(wayAhead(on({ ...calm, gap: 4 })).slip).toBeCloseTo(0.5, 5);
    expect(wayAhead(on({ ...calm, gap: 15 })).slip).toBe(1);
  });
});
