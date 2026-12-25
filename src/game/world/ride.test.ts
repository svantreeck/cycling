import { describe, expect, it } from 'vitest';
import { advanceQuests, emptyQuests, type QuestEvent } from '../quests';
import type { SegmentRecords } from '../segments';
import { addRide, totalsOf } from '../totals';
import { getRoute } from '../routes';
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

  it('times a lap of the hills out of the town, along the beach and back', () => {
    const { quests, records } = ride({ start: 'hills', switched: [] }, roundFacts('hills').lengthM + 20);
    expect(quests.laps).toBe(1);
    expect(records[lap('hills')]).toBeDefined();
    expect(records[lap('lake')]).toBeUndefined();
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

  it('counts toward the distance and the climbing, but not the four routes', () => {
    const none = totalsOf([]);
    const t = addRide(none, { id: '1', startedAt: 1, durationSec: 1, kj: 1, avgPower: 1, maxPower: 1, zoneSec: [], xpEarned: 1, challenges: [], distanceM: 12_000, route: { id: 'world', trip: { start: 'town', switched: [] }, laps: 1, waystones: 3, segments: [], questXp: 0 } });
    expect(t.lapped).toEqual([]);
    expect(t.climbM).toBeGreaterThan(40);
    expect(t.distanceM).toBe(12_000);
  });

  it('gives a loop as itself', () => {
    expect(routeOf({ routeId: 'valley' })).toBe(getRoute('valley'));
  });
});
