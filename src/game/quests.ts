/**
 * Quests along a route, worked out as the rider moves from one distance to the next.
 *
 * - Waystones (one per km): 5 XP each, every lap.
 * - Each full loop (rides start at the start line): 10 XP.
 * - Climbs: a timed attempt starts when you pass the start arch and ends at the summit. A pause (stopping
 *   pedalling) cancels it, and starting a ride halfway up doesn't count. The first climb of each one per day earns
 *   100 XP; beating your previous best time earns 50 XP more. ERG rides count: the time is what it is.
 * - Laps are counted when you cross the start line.
 */

import { type Route } from './routes';

export const WAYSTONE_XP = 5;
export const LAP_XP = 10;
export const CLIMB_XP = 100;
export const CLIMB_BEST_XP = 50;

export interface ClimbRecord {
  count: number;
  /** best start-arch-to-summit time (s) */
  bestSec?: number;
  bestAt?: number;
  /** local date (YYYY-MM-DD) of the last completed climb, for the once-a-day XP */
  lastDoneOn?: string;
}

export interface QuestState {
  waystones: number;
  /** a climb in progress: which, and the ride time at its start arch */
  attempt: { climbId: string; startSec: number } | null;
  climbs: { climbId: string; sec: number; xp: number; best: boolean }[];
  laps: number;
  xp: number;
}

export const emptyQuests = (): QuestState => ({ waystones: 0, attempt: null, climbs: [], laps: 0, xp: 0 });

export type QuestEvent =
  | { kind: 'waystone'; xp: number }
  | { kind: 'lap'; lap: number; xp: number }
  | { kind: 'climbStart'; climbId: string; name: string; bestSec?: number }
  | { kind: 'summit'; climbId: string; name: string; sec: number; xp: number; best: boolean; prevBestSec?: number; firstToday: boolean }
  | { kind: 'climbCancelled'; climbId: string; name: string };

/** Distances where `marker` (a position in the lap) is passed when moving from prev to next, on any lap. */
function crossings(prev: number, next: number, lengthM: number, marker: number): number[] {
  const out: number[] = [];
  if (next <= prev) return out;
  let at = Math.floor((prev - marker) / lengthM) * lengthM + marker;
  if (at <= prev) at += lengthM;
  for (; at <= next; at += lengthM) out.push(at);
  return out;
}

export interface QuestStep {
  quests: QuestState;
  records: Record<string, ClimbRecord>;
  events: QuestEvent[];
  /** XP earned by this step */
  xp: number;
}

/**
 * Move from `prevD` to `nextD` metres ridden (ride time `prevSec` → `nextSec`). `records` are the rider's climb
 * records; `today` and `now` stamp a completed climb.
 */
export function advanceQuests(
  route: Route,
  quests: QuestState,
  records: Record<string, ClimbRecord>,
  prevD: number,
  nextD: number,
  prevSec: number,
  nextSec: number,
  today: string,
  now = Date.now(),
): QuestStep {
  const hits: { d: number; apply: () => void }[] = [];
  const events: QuestEvent[] = [];
  let q = quests;
  let recs = records;
  let xp = 0;
  const timeAt = (d: number) => prevSec + ((nextSec - prevSec) * (d - prevD)) / (nextD - prevD || 1);

  for (const w of route.waystones) {
    for (const d of crossings(prevD, nextD, route.lengthM, w)) {
      hits.push({
        d,
        apply: () => {
          q = { ...q, waystones: q.waystones + 1 };
          xp += WAYSTONE_XP;
          events.push({ kind: 'waystone', xp: WAYSTONE_XP });
        },
      });
    }
  }
  for (const d of crossings(prevD, nextD, route.lengthM, 0)) {
    if (d <= 0) continue;
    hits.push({
      d,
      apply: () => {
        q = { ...q, laps: q.laps + 1 };
        xp += LAP_XP;
        events.push({ kind: 'lap', lap: q.laps, xp: LAP_XP });
      },
    });
  }
  for (const c of route.climbs) {
    for (const d of crossings(prevD, nextD, route.lengthM, c.startM)) {
      hits.push({
        d,
        apply: () => {
          q = { ...q, attempt: { climbId: c.id, startSec: timeAt(d) } };
          events.push({ kind: 'climbStart', climbId: c.id, name: c.name, bestSec: recs[c.id]?.bestSec });
        },
      });
    }
    for (const d of crossings(prevD, nextD, route.lengthM, c.summitM)) {
      hits.push({
        d,
        apply: () => {
          if (q.attempt?.climbId !== c.id) return;
          const sec = Math.round((timeAt(d) - q.attempt.startSec) * 10) / 10;
          const rec = recs[c.id] ?? { count: 0 };
          const firstToday = rec.lastDoneOn !== today;
          const best = rec.bestSec != null && sec < rec.bestSec;
          const gained = (firstToday ? CLIMB_XP : 0) + (best ? CLIMB_BEST_XP : 0);
          xp += gained;
          recs = {
            ...recs,
            [c.id]: {
              count: rec.count + 1,
              lastDoneOn: today,
              ...(rec.bestSec == null || sec < rec.bestSec ? { bestSec: sec, bestAt: now } : { bestSec: rec.bestSec, bestAt: rec.bestAt }),
            },
          };
          q = { ...q, attempt: null, climbs: [...q.climbs, { climbId: c.id, sec, xp: gained, best }] };
          events.push({ kind: 'summit', climbId: c.id, name: c.name, sec, xp: gained, best, prevBestSec: rec.bestSec, firstToday });
        },
      });
    }
  }

  hits.sort((a, b) => a.d - b.d).forEach((h) => h.apply());
  if (xp) q = { ...q, xp: q.xp + xp };
  return { quests: q, records: recs, events, xp };
}

/** The ride paused (the rider stopped pedalling): a climb in progress no longer counts. */
export function pauseQuests(route: Route, quests: QuestState): { quests: QuestState; events: QuestEvent[] } {
  if (!quests.attempt) return { quests, events: [] };
  const climb = route.climbs.find((c) => c.id === quests.attempt!.climbId);
  return {
    quests: { ...quests, attempt: null },
    events: climb ? [{ kind: 'climbCancelled', climbId: climb.id, name: climb.name }] : [],
  };
}
