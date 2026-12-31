import { describe, expect, it } from 'vitest';
import { advanceQuests, emptyQuests, type QuestEvent } from '../quests';
import type { Segment, SegmentRecords } from '../segments';
import { addRide, totalsOf, withWorld } from '../totals';
import { getRoute, LAND_IDS, routeAt, type Route } from '../routes';
import { worldRoads } from './roads';
import { aroundHere, roadAt, roundFacts, routeOf, RUN_UP_M, START_IDS, switchTurn, tripRoute, turnTaken, turnToChoose, type Trip } from './trip';

/** Ride a trip at a steady 10 m/s, from where rides begin, with something to do on the way. */
function ride(trip: Trip, toM: number, onTheWay?: (d: number, trip: Trip) => Trip) {
  let quests = emptyQuests();
  let records: SegmentRecords = {};
  const events: QuestEvent[] = [];
  const sec = (d: number) => (d + RUN_UP_M) / 10;
  for (let d = -RUN_UP_M; d < toM; d += 5) {
    trip = onTheWay?.(d, trip) ?? trip;
    const step = advanceQuests(tripRoute(trip, d), quests, records, { prevD: d, nextD: d + 5, prevSec: sec(d), nextSec: sec(d + 5), power: 200 }, '2026-12-24', 0);
    ({ quests, records } = step);
    events.push(...step.events);
  }
  return { trip, quests, records, events };
}

const { roads } = worldRoads();
const lap = (id: 'lake' | 'mountain' | 'valley' | 'hills') => roads[id].route.lap.id;

describe('riding through the world', () => {
  it('begins a little way before the line, which starts the first lap as you cross it', () => {
    const trip: Trip = { start: 'town', switched: [] };
    const route = tripRoute(trip);
    // that's the end of the loop, though the trip has only just begun
    expect(roadAt(route, -RUN_UP_M)).toEqual({ road: 'lake', d: roads.lake.route.lengthM - RUN_UP_M });
    const from = routeAt(route, -RUN_UP_M);
    const line = routeAt(route, 0);
    expect(Math.hypot(line.x - from.x, line.z - from.z)).toBeCloseTo(RUN_UP_M, 0);
    const early = advanceQuests(route, emptyQuests(), {}, { prevD: -RUN_UP_M, nextD: -7, prevSec: 0, nextSec: 2 }, '2026-12-24', 0);
    expect(early.quests.lap).toBeNull();
    const over = advanceQuests(route, early.quests, {}, { prevD: -7, nextD: 1, prevSec: 2, nextSec: 4 }, '2026-12-24', 0);
    expect(over.quests.lap).toMatchObject({ startD: 0, startSec: 3.75 });
  });

  it('times laps of the loop you stay on', () => {
    const L = roads.lake.route.lengthM;
    const { quests, records } = ride({ start: 'town', switched: [] }, L * 2 + 20);
    expect(quests.laps).toBe(2);
    expect(records[lap('lake')]!.bestSec).toBeCloseTo(L / 10, 0);
    // kept apart from the times on the route by itself
    expect(records[getRoute('lake').lap.id]).toBeUndefined();
    expect(quests.segments.filter((s) => s.kind === 'climb')).toHaveLength(2);
  });

  it('times whole laps of the valley, from its line, for who starts there and who comes in along the way', () => {
    const L = roads.valley.route.lengthM;
    const { quests, records } = ride({ start: 'valley', switched: [] }, L * 2 + 20);
    expect(quests.laps).toBe(2);
    expect(records[lap('valley')]).toMatchObject({ count: 2, bestSec: L / 10 });
    // past the hills' road and Jadewater's, up to the mountain, and down to the valley from there
    const trip: Trip = { start: 'town', switched: [2, 3] };
    const r = tripRoute(trip);
    const into = r.legs.find((l) => l.road === 'valley')!;
    const lines = r.lines!.filter((at) => at > into.at);
    const there = ride(trip, lines[1] + 20);
    expect(lines[0] - into.at).toBeLessThan(L);
    expect(there.records[lap('valley')]).toMatchObject({ count: 1, bestSec: L / 10 });
  });

  it('times a lap of the hills from the station, along the beach, through the town and back', () => {
    const { lengthM } = roundFacts('hills');
    const { quests, records } = ride({ start: 'hills', switched: [] }, lengthM * 2 + 20);
    // the town's line on the way is no lap of its own
    expect(quests.laps).toBe(2);
    expect(records[lap('hills')]).toMatchObject({ count: 2 });
    expect(records[lap('hills')]!.bestSec).toBeCloseTo(lengthM / 10, 0);
    expect(records[lap('hills')]!.bestSplits![50]).toBeCloseTo(lengthM / 20, 0);
    expect(records[lap('lake')]).toBeUndefined();
  });

  it('times a lap of the lake from the line in the town for one who came there from the hills, and stays', () => {
    const trip: Trip = { start: 'hills', switched: [] };
    const off = tripRoute(trip).turns.find((t) => t.exit.to === 'hills')!;
    const line = tripRoute(trip).lines![1];
    const L = roads.lake.route.lengthM;
    const { quests, records } = ride(trip, line + L + 20, (d, t) => (d === Math.floor((off.at - 100) / 5) * 5 ? switchTurn(t, off.nth) : t));
    expect(quests.laps).toBe(1);
    expect(records[lap('hills')]).toBeUndefined();
    expect(records[lap('lake')]!.bestSec).toBeCloseTo(L / 10, 0);
    // with all of its splits, though it was only known to be one of the lake after the first few
    records[lap('lake')]!.bestSplits!.forEach((sec, k) => expect(sec).toBeCloseTo((L * k) / 1000, 0));
  });

  it('leaves the lap when you go another way', () => {
    const trip: Trip = { start: 'hills', switched: [] };
    const cut = tripRoute(trip).turns.find((t) => t.exit.to === 'hillsToValley')!;
    const { quests, records } = ride({ ...trip, switched: [cut.nth] }, 21_000);
    expect(quests.laps).toBe(1);
    expect(records[lap('valley')]).toBeDefined();
    expect(records[lap('hills')]).toBeUndefined();
  });

  it('gives no lap for part of one loop and part of another', () => {
    const top = tripRoute({ start: 'town', switched: [] }).turns.find((t) => t.exit.to === 'lakeToMountain')!;
    const { quests, records } = ride({ start: 'town', switched: [] }, 45_000, (d, t) => (d === Math.floor((top.at - 100) / 5) * 5 ? switchTurn(t, top.nth) : t));
    expect(records[lap('lake')]).toBeUndefined();
    // up to the mountain's line, and once round from there
    expect(records[lap('mountain')]).toBeDefined();
    expect(quests.laps).toBe(1);
  });

  it('turns a lap of the lake into one of the hills on the way, by the turn taken', () => {
    const first = tripRoute({ start: 'town', switched: [] }).turns[0];
    expect(first.exit.to).toBe('hills');
    const { records } = ride({ start: 'town', switched: [] }, roundFacts('hills').lengthM + 20, (d, t) => (d === 100 ? switchTurn(t, first.nth) : t));
    expect(records[lap('hills')]).toBeDefined();
  });

  describe('at a junction', () => {
    /** each of them once, with the trip that leaves it alone and the one that goes the other way */
    const trips = START_IDS.map((start): Trip => ({ start, switched: [] }));
    const all = [...new Map(trips.flatMap((trip) => tripRoute(trip).turns.filter((t) => t.at < 30_000).map((turn) => [turn.exit.to, { trip, turn }]))).values()];
    /** how far apart the two ways are at d (m) */
    const apart = (trip: Trip, nth: number, d: number) => {
      const [a, b] = [trip, switchTurn(trip, nth)].map((t) => routeAt(tripRoute(t), d));
      return Math.hypot(a.x - b.x, a.z - b.z);
    };

    it.each(all.map((x) => [x.turn.exit.to, x] as const))('asks from twenty seconds before the roads part until they do: %s', (_, { trip, turn }) => {
      const r = tripRoute(trip);
      for (const mps of [3, 8, 17, 25]) {
        const from = turn.parts - Math.max(130, mps * 20);
        expect(turnToChoose(r, from - 1, mps)).not.toBe(turn);
        expect(turnToChoose(r, from + 1, mps)).toBe(turn);
        // well past where the other road begins, as there's nothing to be seen of it there yet
        expect(turnToChoose(r, turn.at + 20, mps)).toBe(turn);
        expect(turnToChoose(r, turn.parts - 1, mps)).toBe(turn);
        expect(turnToChoose(r, turn.parts, mps)).toBeNull();
      }
    });

    it.each(all.map((x) => [x.turn.exit.to, x] as const))('can be changed while the two are still one road: %s', (_, { trip, turn }) => {
      for (let d = turn.at - 10; d < turn.parts; d += 5) expect(apart(trip, turn.nth, d)).toBeLessThan(2.1);
      expect(apart(trip, turn.nth, turn.forks + 1)).toBeGreaterThan(8.5);
    });

    it('says which way you are going until you are past the fork, and for five seconds at least', () => {
      for (const { trip, turn } of all) {
        const r = tripRoute(trip);
        for (const mps of [2, 8, 17]) {
          expect(turnTaken(r, turn.parts - 1, mps)).toBeNull();
          expect(turnTaken(r, turn.parts, mps)).toBe(turn);
          expect(turnTaken(r, turn.forks - 1, mps)).toBe(turn);
          expect(turnTaken(r, turn.parts + mps * 4.9, mps)).toBe(turn);
          expect(turnTaken(r, Math.max(turn.forks, turn.parts + mps * 5) + 1, mps)).toBeNull();
        }
      }
    });

    it('asks about the next one as soon as it has to, however soon after the last', () => {
      const r = tripRoute({ start: 'town', switched: [] });
      r.turns.slice(1).forEach((t, i) => {
        const d = t.parts - 25 * 20 + 1;
        expect(turnToChoose(r, d, 25)).toBe(t);
        expect(turnTaken(r, d, 25)).toBeNull();
        expect(r.turns[i].forks).toBeLessThan(d);
      });
    });

    it('has none on a route by itself', () => {
      expect(turnToChoose(getRoute('lake'), 100, 8)).toBeNull();
      expect(turnTaken(getRoute('lake'), 100, 8)).toBeNull();
    });
  });

  it('shows the climbs and sprints ahead, each once, and the name of the road', () => {
    const r = tripRoute({ start: 'mountain', switched: [] });
    const here = aroundHere(r, 1000);
    expect(here.name).toBe('Emberwood Peaks');
    expect(new Set(here.segments.map((s) => s.id)).size).toBe(here.segments.length);
    expect(here.segments[0].startM).toBeGreaterThan(0);
  });

  it('counts toward the distance, the climbing, the lands lapped and the summits', () => {
    const none = totalsOf([]);
    const { roads } = worldRoads();
    const seg = ({ id, kind }: Segment) => ({ id, kind, sec: 60, best: false });
    const climb = (r: Route) => r.segments.find((s) => s.kind === 'climb')!;
    // the lake's own climb is no summit
    const done = [roads.lake.route.lap, climb(roads.lake.route), climb(roads.mountain.route)].map(seg);
    const t = addRide(none, { id: '1', startedAt: 1, durationSec: 1, kj: 1, avgPower: 1, maxPower: 1, zoneSec: [], xpEarned: 1, challenges: [], distanceM: 12_000, route: { id: 'world', trip: { start: 'town', switched: [] }, laps: 1, waystones: 3, segments: done, questXp: 0 } });
    expect(t.lapped).toEqual(['lake']);
    expect(t.summits).toBe(1);
    expect(t.climbM).toBeGreaterThan(40);
    expect(t.distanceM).toBe(12_000);
  });

  it('knows a lap of every land when it has been ridden', () => {
    const { roads } = worldRoads();
    const laps = (['valley', 'hills', 'mountain', 'lake', 'jade'] as const).map((r) => roads[r].route.lap.id);
    const rides = laps.map((id, i) => ({ id: `${i}`, startedAt: i, durationSec: 1, kj: 1, avgPower: 1, maxPower: 1, zoneSec: [], xpEarned: 1, challenges: [], distanceM: 0, route: { id: 'world' as const, trip: { start: 'town' as const, switched: [] }, laps: 1, waystones: 0, segments: [{ id, kind: 'lap' as const, sec: 60, best: false }], questXp: 0 } }));
    expect(new Set(totalsOf(rides).lapped)).toEqual(new Set(LAND_IDS));
    // rides from before they counted do too, once and not again
    const before = { ...totalsOf([]), lapped: ['lake' as const] };
    const now = withWorld(before, rides);
    expect(new Set(now.lapped)).toEqual(new Set(LAND_IDS));
    expect(withWorld(now, rides)).toEqual(now);
  });

  it('gives a loop as itself', () => {
    expect(routeOf({ routeId: 'valley' })).toBe(getRoute('valley'));
  });
});
