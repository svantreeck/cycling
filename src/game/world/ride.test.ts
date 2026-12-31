import { describe, expect, it } from 'vitest';
import { advanceQuests, emptyQuests, type QuestEvent } from '../quests';
import type { Segment, SegmentRecords } from '../segments';
import { addRide, totalsOf, withWorld } from '../totals';
import { getRoute, LAND_IDS, type Route } from '../routes';
import { worldRoads } from './roads';
import { aroundHere, roundFacts, routeOf, switchTurn, tripRoute, turnToChoose, type Trip } from './trip';

/** Ride a trip at a steady 10 m/s, with something to do on the way. */
function ride(trip: Trip, toM: number, onTheWay?: (d: number, trip: Trip) => Trip) {
  let quests = emptyQuests();
  let records: SegmentRecords = {};
  const events: QuestEvent[] = [];
  for (let d = 0; d < toM; d += 5) {
    trip = onTheWay?.(d, trip) ?? trip;
    const step = advanceQuests(tripRoute(trip, d), quests, records, { prevD: d, nextD: d + 5, prevSec: d / 10, nextSec: (d + 5) / 10, power: 200 }, '2026-12-24', 0);
    ({ quests, records } = step);
    events.push(...step.events);
  }
  return { trip, quests, records, events };
}

const { roads } = worldRoads();
const lap = (id: 'lake' | 'mountain' | 'valley' | 'hills') => roads[id].route.lap.id;

describe('riding through the world', () => {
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

  it('offers the turn some twenty seconds before it, and no longer once it is reached', () => {
    const trip: Trip = { start: 'town', switched: [] };
    const r = tripRoute(trip);
    const top = r.turns.find((t) => t.exit.to === 'lakeToMountain')!;
    expect(turnToChoose(r, top.at - 300, 8)).toBeNull();
    expect(turnToChoose(r, top.at - 155, 8)).toBe(top);
    expect(turnToChoose(r, top.at - 5, 8)).toBeNull();
    expect(turnToChoose(getRoute('lake'), top.at - 100, 8)).toBeNull();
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
