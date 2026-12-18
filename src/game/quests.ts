/**
 * Quests along a route, worked out as the rider moves from one distance to the next.
 *
 * - Waystones (one per km): 5 XP each, every lap.
 * - Each full loop (rides start at the start line): 10 XP.
 * - Climbs and sprints are timed segments: an attempt starts when you pass the start arch and ends at the summit or
 *   finish line. A pause (stopping pedalling) cancels it, and starting a ride halfway along doesn't count. ERG rides
 *   count: the time is what it is.
 *   - Climbs: 100 XP the first time each day; beating your previous best earns 50 XP more.
 *   - Sprints: 25 XP the first time each day; beating your previous best earns 50 XP more.
 * - Laps are counted when you cross the start line.
 *
 * An attempt notes the time at evenly spaced splits along the segment, and the best attempt keeps them, so the ride
 * view can show how far ahead of or behind your best you are at any point.
 */

import { segments, type Route, type Segment } from './routes';

export const WAYSTONE_XP = 5;
export const LAP_XP = 10;
export const CLIMB_XP = 100;
export const CLIMB_BEST_XP = 50;
export const SPRINT_XP = 25;
export const SPRINT_BEST_XP = 50;
/** an attempt notes its time at this many evenly spaced points along the segment (plus the start) */
export const SPLITS = 20;

/** Your record on one climb or sprint. */
export interface SegmentRecord {
  count: number;
  /** best start-to-finish time (s) */
  bestSec?: number;
  bestAt?: number;
  /** the best attempt's time at each split (SPLITS + 1 of them, from 0 at the start to bestSec at the end) */
  bestSplits?: number[];
  /** local date (YYYY-MM-DD) of the last completed attempt, for the once-a-day XP */
  lastDoneOn?: string;
}
export type ClimbRecord = SegmentRecord;

/** The rider's records, by segment id. */
export interface SegmentRecords {
  climbs: Record<string, SegmentRecord>;
  sprints: Record<string, SegmentRecord>;
}

export interface Attempt {
  kind: Segment['kind'];
  id: string;
  /** ride time and distance ridden at the start arch */
  startSec: number;
  startD: number;
  /** time (s since the start) at each split passed so far */
  splits: number[];
  /** highest power so far (W) */
  peakW: number;
}

export interface SegmentResult {
  id: string;
  sec: number;
  xp: number;
  best: boolean;
  peakW: number;
}

export interface QuestState {
  waystones: number;
  /** a climb or sprint in progress */
  attempt: Attempt | null;
  climbs: SegmentResult[];
  sprints: SegmentResult[];
  laps: number;
  xp: number;
}

export const emptyQuests = (): QuestState => ({ waystones: 0, attempt: null, climbs: [], sprints: [], laps: 0, xp: 0 });

interface Finish {
  /** the climb or sprint (`id` is taken by the ride view's notice feed) */
  segId: string;
  name: string;
  sec: number;
  xp: number;
  best: boolean;
  prevBestSec?: number;
  firstToday: boolean;
  peakW: number;
  /** average speed (km/h) */
  kph: number;
}

export type QuestEvent =
  | { kind: 'waystone'; xp: number }
  | { kind: 'lap'; lap: number; xp: number }
  | { kind: 'climbStart'; climbId: string; name: string; bestSec?: number }
  | ({ kind: 'summit' } & Finish)
  | { kind: 'climbCancelled'; climbId: string; name: string }
  | { kind: 'sprintStart'; sprintId: string; name: string; bestSec?: number }
  | ({ kind: 'sprintFinish' } & Finish)
  | { kind: 'sprintCancelled'; sprintId: string; name: string };

/** Distances where `marker` (a position in the lap) is passed when moving from prev to next, on any lap. */
function crossings(prev: number, next: number, lengthM: number, marker: number): number[] {
  const out: number[] = [];
  if (next <= prev) return out;
  let at = Math.floor((prev - marker) / lengthM) * lengthM + marker;
  if (at <= prev) at += lengthM;
  for (; at <= next; at += lengthM) out.push(at);
  return out;
}

/** One movement along the route: distance ridden and ride time before and after, and the power meanwhile. */
export interface Move {
  prevD: number;
  nextD: number;
  prevSec: number;
  nextSec: number;
  power?: number;
}

export interface QuestStep {
  quests: QuestState;
  records: SegmentRecords;
  events: QuestEvent[];
  /** XP earned by this step */
  xp: number;
}

/** Times are kept to a tenth of a second: finer than that, the trainer's few readings a second can't tell. */
const tenth = (s: number) => Math.round(s * 10) / 10;

/** Move along the route. `records` are the rider's segment records; `today` and `now` stamp a completed one. */
export function advanceQuests(route: Route, quests: QuestState, records: SegmentRecords, move: Move, today: string, now = Date.now()): QuestStep {
  const { prevD, nextD, prevSec, nextSec } = move;
  const hits: { d: number; order: number; apply: () => void }[] = [];
  const events: QuestEvent[] = [];
  let q = quests;
  let recs = records;
  let xp = 0;
  const timeAt = (d: number) => prevSec + ((nextSec - prevSec) * (d - prevD)) / (nextD - prevD || 1);
  if (q.attempt && move.power != null && move.power > q.attempt.peakW) q = { ...q, attempt: { ...q.attempt, peakW: move.power } };

  for (const w of route.waystones) {
    for (const d of crossings(prevD, nextD, route.lengthM, w)) {
      hits.push({
        d,
        order: 0,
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
      order: 0,
      apply: () => {
        q = { ...q, laps: q.laps + 1 };
        xp += LAP_XP;
        events.push({ kind: 'lap', lap: q.laps, xp: LAP_XP });
      },
    });
  }

  for (const seg of segments(route)) {
    const len = seg.endM - seg.startM;
    const climb = seg.kind === 'climb';
    const book = climb ? 'climbs' : 'sprints';
    for (const d of crossings(prevD, nextD, route.lengthM, seg.startM)) {
      hits.push({
        d,
        // a finish and the next start can't share a spot, but if they did, finish first
        order: 1,
        apply: () => {
          q = { ...q, attempt: { kind: seg.kind, id: seg.id, startSec: timeAt(d), startD: d, splits: [0], peakW: move.power ?? 0 } };
          const bestSec = recs[book][seg.id]?.bestSec;
          events.push(climb ? { kind: 'climbStart', climbId: seg.id, name: seg.name, bestSec } : { kind: 'sprintStart', sprintId: seg.id, name: seg.name, bestSec });
        },
      });
    }
    // splits every SPLITS-th of the way; only the attempt's next one counts (not one passed before the start arch)
    for (let k = 1; k < SPLITS; k++) {
      for (const d of crossings(prevD, nextD, route.lengthM, seg.startM + (len * k) / SPLITS)) {
        hits.push({
          d,
          order: 2,
          apply: () => {
            const a = q.attempt;
            if (a?.id !== seg.id || a.splits.length !== k) return;
            q = { ...q, attempt: { ...a, splits: [...a.splits, timeAt(d) - a.startSec] } };
          },
        });
      }
    }
    for (const d of crossings(prevD, nextD, route.lengthM, seg.endM)) {
      hits.push({
        d,
        order: 0,
        apply: () => {
          const a = q.attempt;
          if (a?.id !== seg.id) return;
          const sec = tenth(timeAt(d) - a.startSec);
          const rec = recs[book][seg.id] ?? { count: 0 };
          const firstToday = rec.lastDoneOn !== today;
          const best = rec.bestSec != null && sec < rec.bestSec;
          const gained = (firstToday ? (climb ? CLIMB_XP : SPRINT_XP) : 0) + (best ? (climb ? CLIMB_BEST_XP : SPRINT_BEST_XP) : 0);
          xp += gained;
          const newBest = rec.bestSec == null || sec < rec.bestSec;
          recs = {
            ...recs,
            [book]: {
              ...recs[book],
              [seg.id]: {
                count: rec.count + 1,
                lastDoneOn: today,
                ...(newBest ? { bestSec: sec, bestAt: now, bestSplits: fillSplits([...a.splits, sec]) } : { bestSec: rec.bestSec, bestAt: rec.bestAt, bestSplits: rec.bestSplits }),
              },
            },
          };
          const result: SegmentResult = { id: seg.id, sec, xp: gained, best, peakW: Math.round(a.peakW) };
          q = { ...q, attempt: null, [book]: [...q[book], result] };
          const finish: Finish = { segId: seg.id, name: seg.name, sec, xp: gained, best, prevBestSec: rec.bestSec, firstToday, peakW: Math.round(a.peakW), kph: sec > 0 ? (len / sec) * 3.6 : 0 };
          events.push(climb ? { kind: 'summit', ...finish } : { kind: 'sprintFinish', ...finish });
        },
      });
    }
  }

  hits.sort((a, b) => a.d - b.d || a.order - b.order).forEach((h) => h.apply());
  if (xp) q = { ...q, xp: q.xp + xp };
  return { quests: q, records: recs, events, xp };
}

/** A best attempt's splits, all SPLITS + 1 of them (any missed are filled in evenly). */
function fillSplits(s: number[]): number[] {
  if (s.length === SPLITS + 1) return s.map(tenth);
  const end = s.at(-1)!;
  return Array.from({ length: SPLITS + 1 }, (_, k) => tenth(k < s.length - 1 ? s[k] : (end * k) / SPLITS));
}

/**
 * How far behind (+) or ahead (−) of your best you are, in seconds, `frac` of the way along a segment after `elapsed`
 * seconds. Null without a best to compare with. Records from before splits were kept assume an even pace.
 */
export function gapToBest(rec: SegmentRecord | undefined, frac: number, elapsed: number): number | null {
  if (rec?.bestSec == null) return null;
  const f = Math.min(1, Math.max(0, frac));
  let bestAt = rec.bestSec * f;
  const s = rec.bestSplits;
  if (s && s.length === SPLITS + 1) {
    const x = f * SPLITS;
    const k = Math.min(SPLITS - 1, Math.floor(x));
    bestAt = s[k] + (s[k + 1] - s[k]) * (x - k);
  }
  return elapsed - bestAt;
}

/** The ride paused (the rider stopped pedalling): a climb or sprint in progress no longer counts. */
export function pauseQuests(route: Route, quests: QuestState): { quests: QuestState; events: QuestEvent[] } {
  const a = quests.attempt;
  if (!a) return { quests, events: [] };
  const seg = segments(route).find((s) => s.id === a.id);
  return {
    quests: { ...quests, attempt: null },
    events: !seg ? [] : seg.kind === 'climb' ? [{ kind: 'climbCancelled', climbId: seg.id, name: seg.name }] : [{ kind: 'sprintCancelled', sprintId: seg.id, name: seg.name }],
  };
}
