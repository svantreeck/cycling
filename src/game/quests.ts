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
 * An attempt notes the time at evenly spaced splits along the segment, and your fastest times keep them, so the ride
 * view can show how far ahead of or behind your best you are at any point, and send a ghost along at that pace.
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

/** how many of your fastest times are kept per segment, so deleting the best brings back the one before */
export const TIMES_KEPT = 3;

/** One completed attempt: its time, when, and the time at each split. */
export interface SegmentTime {
  sec: number;
  at?: number;
  splits?: number[];
}

/** Your record on one climb or sprint. */
export interface SegmentRecord {
  count: number;
  /** best start-to-finish time (s) */
  bestSec?: number;
  bestAt?: number;
  /** the best attempt's time at each split (SPLITS + 1 of them, from 0 at the start to bestSec at the end) */
  bestSplits?: number[];
  /** the next fastest times after the best, fastest first */
  runnersUp?: SegmentTime[];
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
/** Splits are kept finer, so rounding doesn't show as a wobble in the ghost's speed. */
const hundredth = (s: number) => Math.round(s * 100) / 100;

/** Your fastest times on a segment, best first. */
export function segmentTimes(rec: SegmentRecord | undefined): SegmentTime[] {
  if (rec?.bestSec == null) return [];
  return [{ sec: rec.bestSec, at: rec.bestAt, splits: rec.bestSplits }, ...(rec.runnersUp ?? [])];
}

/** The record with these times (best first) in place of its own. */
function withTimes(rec: SegmentRecord, times: SegmentTime[]): SegmentRecord {
  const { bestSec: _s, bestAt: _a, bestSplits: _p, runnersUp: _r, ...rest } = rec;
  const [best, ...others] = times.slice(0, TIMES_KEPT);
  if (!best) return rest;
  return { ...rest, bestSec: best.sec, bestAt: best.at, bestSplits: best.splits, ...(others.length ? { runnersUp: others } : {}) };
}

/**
 * Delete one of your times (0 = the best); the next fastest moves up. How often you've ridden the segment and whether
 * you've done it today stay, so its daily XP can't be earned again.
 */
export function deleteTime(rec: SegmentRecord, index: number): SegmentRecord {
  return withTimes(rec, segmentTimes(rec).filter((_, i) => i !== index));
}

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
          // among your fastest? An equal time ranks after the one that was there first
          const times = segmentTimes(rec);
          const rank = times.filter((t) => t.sec <= sec).length;
          times.splice(rank, 0, { sec, at: now, splits: fillSplits([...a.splits, sec]) });
          recs = {
            ...recs,
            [book]: {
              ...recs[book],
              [seg.id]: withTimes({ ...rec, count: rec.count + 1, lastDoneOn: today }, times),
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

/** An attempt's splits, all SPLITS + 1 of them (any missed are filled in evenly). */
function fillSplits(s: number[]): number[] {
  if (s.length === SPLITS + 1) return s.map(hundredth);
  const end = s.at(-1)!;
  return Array.from({ length: SPLITS + 1 }, (_, k) => hundredth(k < s.length - 1 ? s[k] : (end * k) / SPLITS));
}

/** The best attempt's splits. Records from before splits were kept assume an even pace. */
function bestSplits(rec: SegmentRecord): number[] | null {
  if (rec.bestSec == null) return null;
  const s = rec.bestSplits;
  return s?.length === SPLITS + 1 ? s : Array.from({ length: SPLITS + 1 }, (_, k) => (rec.bestSec! * k) / SPLITS);
}

/** Time `u` (0…1) of the way from split k to the next: a monotone cubic through the splits, so speed never jumps. */
function splitCurve(s: number[], k: number, u: number): number {
  // seconds per split at each end: the harmonic mean of the splits on either side, which can't overshoot
  const slope = (i: number) => {
    const before = s[i] - s[i - 1];
    const after = s[i + 1] - s[i];
    if (i === 0) return after;
    if (i === SPLITS) return before;
    return before > 0 && after > 0 ? (2 * before * after) / (before + after) : 0;
  };
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * s[k] + (u3 - 2 * u2 + u) * slope(k) + (3 * u2 - 2 * u3) * s[k + 1] + (u3 - u2) * slope(k + 1);
}

/** Where your best attempt was after `sec` seconds, as a fraction of the segment (0…1). Null without a best. */
export function bestFracAt(rec: SegmentRecord | undefined, sec: number): number | null {
  const s = rec && bestSplits(rec);
  if (!s) return null;
  if (sec <= 0) return 0;
  if (sec >= s[SPLITS]) return 1;
  let k = 0;
  while (k < SPLITS - 1 && s[k + 1] <= sec) k++;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (splitCurve(s, k, mid) < sec) lo = mid;
    else hi = mid;
  }
  return (k + (lo + hi) / 2) / SPLITS;
}

/**
 * How far behind (+) or ahead (−) of your best you are, in seconds, `frac` of the way along a segment after `elapsed`
 * seconds. Null without a best to compare with. On the same curve as the ghost, so the two always agree.
 */
export function gapToBest(rec: SegmentRecord | undefined, frac: number, elapsed: number): number | null {
  const s = rec && bestSplits(rec);
  if (!s) return null;
  const x = Math.min(1, Math.max(0, frac)) * SPLITS;
  const k = Math.min(SPLITS - 1, Math.floor(x));
  return elapsed - splitCurve(s, k, x - k);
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
