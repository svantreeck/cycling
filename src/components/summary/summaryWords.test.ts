import { WORKOUTS } from '../../game/challenges';
import { addStats, emptyStats, statGains } from '../../game/stats';
import { STARTS, START_IDS, timedOn } from '../../game/world/trip';
import type { RideRoute, RideSummary } from '../../store/persistence';
import { earnedOn, rideFacts, timesOf, zonesOf } from './summaryWords';

const lap = timedOn(STARTS.town.round).lap;
const [climb, beach] = timedOn(STARTS.town.round).segments;
const route: RideRoute = {
  id: 'world',
  trip: { start: 'town', switched: [] },
  laps: 1,
  waystones: 12,
  questXp: 260,
  segments: [
    { id: lap.id, kind: 'lap', sec: 2050, best: true, avgW: 183 },
    { id: beach.id, kind: 'sprint', sec: 21.4, best: false, peakW: 512, avgW: 430 },
    { id: climb.id, kind: 'climb', sec: 252, best: false, peakW: 310, avgW: 226, drafted: true },
  ],
};
const ride = (more: Partial<RideSummary> = {}): RideSummary => ({
  id: 'r', startedAt: 0, durationSec: 2652, kj: 1483, avgPower: 183, maxPower: 512, zoneSec: [480, 1440, 0, 720, 0, 8, 4], xpEarned: 1000,
  challenges: [], tss: 71, distanceM: 20_000, avgHr: 149, maxHr: 171, best20W: 212, route, ...more,
});

describe('a ride in numbers', () => {
  it('has them all, in the rider\'s units', () => {
    expect(rideFacts(ride(), 'mph').map((f) => `${f.value} ${f.unit ?? ''}, ${f.label}`)).toEqual([
      '44:12 , riding',
      expect.stringMatching(/^12\.4 mi, [\d,]+ ft up$/),
      '183 W, average, 512 max',
      '149 bpm, average, 171 max',
      '71 TSS, training load',
      '1,483 kJ, of work',
      '212 W, best 20 minutes',
    ]);
    expect(rideFacts(ride(), 'kmh')[1]).toMatchObject({ value: '20.0', unit: 'km' });
  });

  it('or as many as were kept', () => {
    const old = ride({ distanceM: undefined, avgHr: undefined, maxHr: undefined, tss: undefined, best20W: undefined, route: undefined });
    expect(rideFacts(old, 'mph').map((f) => f.label)).toEqual(['riding', 'average, 512 max', 'of work']);
    expect(rideFacts({ ...old, distanceM: 5000 }, 'mph')[1].label).toBe('ridden');
  });
});

describe('what was timed on a ride', () => {
  it('goes by kind, with the watts that say most about it', () => {
    expect(timesOf(ride())).toEqual([
      { kind: 'climb', name: 'Cascade Climb', time: '4:12', best: false, say: "226 W, in the pacer's draft" },
      { kind: 'sprint', name: 'Beach Parade', time: '21.4 s', best: false, say: '512 W at the most' },
      { kind: 'lap', name: 'Lap 1', time: '34:10', best: true, say: 'Silvermere, 183 W on average' },
    ]);
  });
  it('is nothing without a route', () => {
    expect(timesOf(ride({ route: undefined }))).toEqual([]);
  });
  it('has a name wherever in the world it was', () => {
    for (const start of START_IDS) {
      const { segments, lap } = timedOn(STARTS[start].round);
      const timed = [...segments, lap].map(({ id, kind }) => ({ id, kind, sec: 60, best: false }));
      expect(timesOf({ route: { ...route, segments: timed } }).map((t) => t.name)).toEqual(expect.arrayContaining([...segments.map((s) => s.name), 'Lap 1']));
    }
  });
});

describe('the time in each zone', () => {
  it('is by what it builds, and the two hardest go together', () => {
    expect(zonesOf(ride()).map((z) => [z.name, z.sec])).toEqual([['Recovery', 480], ['Endurance', 1440], ['Threshold', 720], ['Anaerobic', 12]]);
  });
  it('tells of a new level only right after the ride', () => {
    const { zoneSec } = ride();
    // a ride's worth short of the next level, and then there
    const near = { ...emptyStats(), endurance: 49.9 };
    const level = (after: typeof near | undefined, name: string) => zonesOf({ zoneSec }, after).find((z) => z.name === name)!.level;
    expect(level(addStats(near, statGains(zoneSec)), 'Endurance')).toBe(2);
    expect(level(addStats(emptyStats(), statGains(zoneSec)), 'Endurance')).toBeNull();
    expect(level(undefined, 'Endurance')).toBeNull();
  });
});

describe("where a ride's XP came from", () => {
  const w = WORKOUTS.find((c) => c.id === 'wk-thr-3x10')!;
  const xp = (lines: string[]) => lines.reduce((sum, l) => sum + Number(/: ([\d,]+) XP/.exec(l)?.[1].replace(',', '') ?? 0), 0);

  it('adds up to all of it', () => {
    const r = ride({ xpEarned: 2480, challenges: [{ id: w.id, passed: true, xp: 1203 }, { id: 'ramp-test', passed: false, xp: 0 }] });
    expect(earnedOn(r)).toEqual(['Riding: 1,017 XP', 'Quests: 260 XP', 'Threshold 3×10: 1,203 XP', 'Ramp Test: ended early']);
    expect(xp(earnedOn(r))).toBe(2480);
  });

  it('has more to say of a workout that has only just ended', () => {
    const r = ride({ xpEarned: 700, challenges: [{ id: w.id, passed: true, xp: 200 }] });
    const lines = ['Workout bonus: 135 XP (training load 67 TSS)', "Today's ride bonus ×1.5: +65 XP"];
    expect(earnedOn(r, { challenge: w, result: { passed: true, aborted: false, reason: '' }, xp: 200, lines, oldFtp: 220 })).toEqual(['Riding: 240 XP', 'Quests: 260 XP', ...lines]);
  });

  it('is only the riding, if that was all', () => {
    expect(earnedOn(ride({ xpEarned: 12, route: undefined }))).toEqual(['Riding: 12 XP']);
  });
});
