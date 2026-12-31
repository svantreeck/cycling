import type { Step } from '../game/challenges';
import { getRoute } from '../game/routes';
import { listOf } from '../game/stepList';
import { switchTurn, tripRoute, type Trip } from '../game/world/trip';
import { FAR_M, LANES, NO_WAY, stepColorAt, stepSays, stepShare, wayAhead, wideFor, type Riding } from './way';

const steps: Step[] = [
  { label: 'Warm up', kind: 'warmup', durationSec: 120, mode: 'erg', targetPctFtp: 55 },
  { label: 'Interval', kind: 'work', durationSec: 10, mode: 'erg', targetPctFtp: 100 },
  { label: 'Sprint', kind: 'effort', durationSec: 5, mode: 'free' },
  { label: 'Cool down', kind: 'cooldown', durationSec: 600, mode: 'erg', targetPctFtp: 50 },
];
const lake = getRoute('lake');
const on = (r: Partial<Riding>): Riding => ({ route: lake, d: 1000, v: 10, turn: null, attempt: null, workout: null, gap: null, ...r });
const workout = { steps: listOf(steps), stepIndex: 0, stepElapsedSec: 110, ftp: 200, offsetW: 0 };

describe("a workout's steps", () => {
  it('lie one after the other from the rider on, at the speed they are going, as far as can be seen', () => {
    const { lanes } = wayAhead(on({ workout }));
    expect(lanes.map((l) => [l.id, l.fromM, l.toM])).toEqual([[0, 1000, 1100], [1, 1100, 1200], [2, 1200, 1250], [3, 1250, 7250]]);
    expect(lanes.map((l) => l.starts)).toEqual(['110 W', '200 W', 'SPRINT', '100 W']);
    // the last one in sight is the last one laid
    expect(wayAhead(on({ v: 20, workout })).lanes.length).toBe(2);
    expect(wayAhead(on({ d: 0, workout: { ...workout, steps: listOf(Array.from({ length: 40 }, () => ({ ...steps[2], durationSec: 1 }))) } })).lanes.length).toBe(LANES);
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
