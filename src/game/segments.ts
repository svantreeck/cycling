/**
 * Timed stretches of road: climbs, short hills, sprints and the whole lap.
 *
 * Every kind works the same way: an attempt starts at the start arch and ends at the finish, your three fastest times
 * are kept with their splits, and the first finish of the day and a new best earn XP. What differs between the kinds
 * is all in SEGMENT_KINDS, so a new kind starts with an entry there.
 *
 * A lap is timed alongside the climbs and sprints in it, and stopping doesn't cancel it: its clock runs on (quests.ts).
 */

export type SegmentKind = 'climb' | 'hill' | 'sprint' | 'lap';

/** an attempt notes its time at this many evenly spaced points along the segment (plus the start) */
export const SPLITS = 20;
/** a lap has hills in it, where the pace changes a lot from one of 20 points to the next */
export const LAP_SPLITS = 100;

export interface Segment {
  kind: SegmentKind;
  id: string;
  name: string;
  /** where it starts and ends along the loop */
  startM: number;
  endM: number;
}

export interface SegmentKindInfo {
  label: string;
  icon: string;
  /** on the map */
  color: string;
  /** XP for the first finish of the day, and on top of that for beating your best */
  xp: number;
  bestXp: number;
  /** timed to a tenth of a second, rather than whole seconds */
  tenths: boolean;
  splits: number;
  /** ridden to a top, so the height left is what counts rather than the distance */
  uphill: boolean;
  /** an all-out effort: its peak power and speed are worth showing */
  allOut: boolean;
  /** crowds line the road from this far before the finish to this far past it (m) */
  crowd: { beforeM: number; afterM: number };
  /** what the ride view says about it */
  say: {
    /** the title as an attempt begins, and what to do when there's no best to beat */
    start: (name: string) => string;
    firstTry: string;
    finished: string;
    /** where stopping cancels the attempt */
    stopped: string;
  };
}

export const SEGMENT_KINDS: Record<SegmentKind, SegmentKindInfo> = {
  climb: {
    label: 'Climb',
    icon: '⛰',
    color: '#ff7043',
    xp: 100,
    bestXp: 50,
    tenths: false,
    splits: SPLITS,
    uphill: true,
    allOut: false,
    crowd: { beforeM: 140, afterM: 15 },
    say: { start: (name) => `${name}: the climb begins`, firstTry: 'Ride to the summit arch for the time', finished: 'conquered', stopped: 'on a climb' },
  },
  // a minute or so, and several to a lap: together they're worth about one climb
  hill: {
    label: 'Hill',
    icon: '⛰',
    color: '#ff7043',
    xp: 35,
    bestXp: 50,
    tenths: true,
    splits: SPLITS,
    uphill: true,
    allOut: true,
    crowd: { beforeM: 60, afterM: 12 },
    say: { start: (name) => `GO! ${name}`, firstTry: 'Hard to the arch at the top', finished: 'conquered', stopped: 'on a hill' },
  },
  sprint: {
    label: 'Sprint',
    icon: '⚡',
    color: '#43d17a',
    xp: 25,
    bestXp: 50,
    tenths: true,
    splits: SPLITS,
    uphill: false,
    allOut: true,
    crowd: { beforeM: 60, afterM: 12 },
    say: { start: (name) => `GO! ${name}`, firstTry: 'Flat out to the finish line', finished: 'done', stopped: 'in a sprint' },
  },
  lap: {
    label: 'Lap',
    icon: '⏱',
    color: '#ffd54f',
    // every lap already earns LAP_XP
    xp: 0,
    bestXp: 50,
    tenths: false,
    splits: LAP_SPLITS,
    uphill: false,
    allOut: false,
    // the start line has its own
    crowd: { beforeM: 0, afterM: 0 },
    say: { start: (name) => `${name}: the clock is running`, firstTry: 'Ride back to the start arch for the time', finished: 'done', stopped: 'on a lap' },
  },
};

/** The kinds, in the order lists show them. */
export const KIND_ORDER = Object.keys(SEGMENT_KINDS) as SegmentKind[];

/** how many of your fastest times are kept per segment, so deleting the best brings back the one before */
export const TIMES_KEPT = 3;

/** One completed attempt: its time, when, and the time at each split. */
export interface SegmentTime {
  sec: number;
  at?: number;
  splits?: number[];
}

/** Your record on one climb, sprint or lap. */
export interface SegmentRecord {
  count: number;
  /** best start-to-finish time (s) */
  bestSec?: number;
  bestAt?: number;
  /** the best attempt's time at each split (its kind's number of them + 1, from 0 at the start to bestSec at the end) */
  bestSplits?: number[];
  /** the next fastest times after the best, fastest first */
  runnersUp?: SegmentTime[];
  /** local date (YYYY-MM-DD) of the last completed attempt, for the once-a-day XP */
  lastDoneOn?: string;
}

/** The rider's records, by segment id. */
export type SegmentRecords = Record<string, SegmentRecord>;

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

/**
 * The record of a loop whose start line has moved on by `share` of the way round. Its times still count, as it's the same
 * road; their splits are turned round with the line, so your ghost passes every place as fast as you did.
 */
export function lineMoved(rec: SegmentRecord, share: number): SegmentRecord {
  const turn = (t: SegmentTime): SegmentTime => {
    const s = t.splits ?? [];
    const n = s.length - 1;
    const at = Math.round(n * share);
    return at > 0 ? { ...t, splits: s.map((_, k) => hundredth(at + k <= n ? s[at + k] - s[at] : s[n] - s[at] + s[at + k - n])) } : t;
  };
  return withTimes(rec, segmentTimes(rec).map(turn));
}

/** Add a finished attempt to a record. `splits` runs from the start arch (0) to the finish, `n` of them in all. */
export function addTime(rec: SegmentRecord = { count: 0 }, rawSec: number, splits: number[], today: string, now: number, n = SPLITS) {
  const sec = tenth(rawSec);
  const times = segmentTimes(rec);
  // among your fastest? An equal time ranks after the one that was there first
  times.splice(times.filter((t) => t.sec <= sec).length, 0, { sec, at: now, splits: fillSplits([...splits, sec], n) });
  return {
    record: withTimes({ ...rec, count: rec.count + 1, lastDoneOn: today }, times),
    sec,
    firstToday: rec.lastDoneOn !== today,
    best: rec.bestSec != null && sec < rec.bestSec,
    prevBestSec: rec.bestSec,
  };
}

/** Add an attempt ridden in someone's draft: it's another time up the road, but its time isn't one of yours. */
export function addDrafted(rec: SegmentRecord = { count: 0 }, rawSec: number, today: string) {
  return {
    record: { ...rec, count: rec.count + 1, lastDoneOn: today },
    sec: tenth(rawSec),
    firstToday: rec.lastDoneOn !== today,
    best: false,
    prevBestSec: rec.bestSec,
  };
}

/** An attempt's splits, all n + 1 of them (any missed are filled in evenly). */
function fillSplits(s: number[], n: number): number[] {
  if (s.length === n + 1) return s.map(hundredth);
  const end = s.at(-1)!;
  return Array.from({ length: n + 1 }, (_, k) => hundredth(k < s.length - 1 ? s[k] : (end * k) / n));
}

/** The best attempt's splits. Records from before splits were kept assume an even pace. */
function bestSplits(rec: SegmentRecord): number[] | null {
  if (rec.bestSec == null) return null;
  const s = rec.bestSplits;
  return s && s.length > 1 ? s : [0, rec.bestSec];
}

/** Time `u` (0…1) of the way from split k to the next: a monotone cubic through the splits, so speed never jumps. */
function splitCurve(s: number[], k: number, u: number): number {
  // seconds per split at each end: the harmonic mean of the splits on either side, which can't overshoot
  const slope = (i: number) => {
    const before = s[i] - s[i - 1];
    const after = s[i + 1] - s[i];
    if (i === 0) return after;
    if (i === s.length - 1) return before;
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
  const n = s.length - 1;
  if (sec >= s[n]) return 1;
  let k = 0;
  while (k < n - 1 && s[k + 1] <= sec) k++;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (splitCurve(s, k, mid) < sec) lo = mid;
    else hi = mid;
  }
  return (k + (lo + hi) / 2) / n;
}

/**
 * How far behind (+) or ahead (−) of your best you are, in seconds, `frac` of the way along a segment after `elapsed`
 * seconds. Null without a best to compare with. On the same curve as the ghost, so the two always agree.
 */
export function gapToBest(rec: SegmentRecord | undefined, frac: number, elapsed: number): number | null {
  const s = rec && bestSplits(rec);
  if (!s) return null;
  const n = s.length - 1;
  const x = Math.min(1, Math.max(0, frac)) * n;
  const k = Math.min(n - 1, Math.floor(x));
  return elapsed - splitCurve(s, k, x - k);
}
