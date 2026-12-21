/**
 * Quests along a route, worked out as the rider moves from one distance to the next.
 *
 * - Waystones (one per km): 5 XP each, every lap.
 * - Each full loop (rides start at the start line): 10 XP.
 * - Climbs and sprints are timed segments (see segments.ts): an attempt starts when you pass the start arch and ends at
 *   the summit or finish line. A pause (stopping pedalling) cancels it, and starting a ride halfway along doesn't count.
 *   ERG rides count: the time is what it is.
 * - Laps are counted when you cross the start line, and timed from it: the first from a standing start, the rest flying.
 *   Beating your best lap earns extra. A lap is long enough to need a drink, so stopping doesn't cancel it: the clock
 *   runs on while you're stopped.
 *
 * An attempt notes the time at evenly spaced splits along the segment, and your fastest times keep them, so the ride
 * view can show how far ahead of or behind your best you are at any point, and send a ghost along at that pace.
 */

import type { Route } from './routes';
import { addTime, SEGMENT_KINDS, type Segment, type SegmentKind, type SegmentRecords } from './segments';

export const WAYSTONE_XP = 5;
export const LAP_XP = 10;

/** A climb, sprint or lap in progress. */
export interface Attempt {
  /** the segment */
  id: string;
  /** ride time and distance ridden at the start arch */
  startSec: number;
  startD: number;
  /** time (s since the start) at each split passed so far */
  splits: number[];
  /** highest power so far (W) */
  peakW: number;
  /** work done so far (J) */
  joules: number;
}

export interface SegmentResult {
  id: string;
  kind: SegmentKind;
  sec: number;
  xp: number;
  best: boolean;
  peakW: number;
  /** average power (W), stops and all */
  avgW: number;
}

export interface QuestState {
  waystones: number;
  /** a climb or sprint in progress */
  attempt: Attempt | null;
  /** the lap in progress, alongside it */
  lap: Attempt | null;
  /** climbs, sprints and laps finished, in the order ridden */
  segments: SegmentResult[];
  laps: number;
  xp: number;
}

export const emptyQuests = (): QuestState => ({ waystones: 0, attempt: null, lap: null, segments: [], laps: 0, xp: 0 });

/** Which segment an event is about (`id` and `kind` are taken: by the ride view's notice feed, and the event itself). */
interface About {
  segId: string;
  segKind: SegmentKind;
  name: string;
}
const about = (s: Segment): About => ({ segId: s.id, segKind: s.kind, name: s.name });

export type QuestEvent =
  | { kind: 'waystone'; xp: number }
  /** its time is there unless the lap wasn't ridden from the start line */
  | { kind: 'lap'; lap: number; xp: number; time?: { sec: number; best: boolean; prevBestSec?: number; avgW: number } }
  | ({ kind: 'segmentStart'; bestSec?: number } & About)
  | ({
      kind: 'segmentFinish';
      sec: number;
      xp: number;
      best: boolean;
      prevBestSec?: number;
      firstToday: boolean;
      peakW: number;
      /** average speed (km/h) */
      kph: number;
    } & About)
  | ({ kind: 'segmentCancelled' } & About);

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

/** Move along the route. `records` are the rider's segment records; `today` and `now` stamp a completed one. */
export function advanceQuests(route: Route, quests: QuestState, records: SegmentRecords, move: Move, today: string, now = Date.now()): QuestStep {
  const { prevD, nextD, prevSec, nextSec } = move;
  const hits: { d: number; order: number; apply: () => void }[] = [];
  const events: QuestEvent[] = [];
  let q = quests;
  let recs = records;
  let xp = 0;
  const timeAt = (d: number) => prevSec + ((nextSec - prevSec) * (d - prevD)) / (nextD - prevD || 1);
  const power = move.power ?? 0;
  const begin = (seg: Segment, d: number): Attempt => ({ id: seg.id, startSec: timeAt(d), startD: d, splits: [0], peakW: power, joules: 0 });
  const effort = (a: Attempt | null) => a && { ...a, peakW: Math.max(a.peakW, power), joules: a.joules + power * (nextSec - prevSec) };
  q = { ...q, attempt: effort(q.attempt), lap: effort(q.lap) };
  /** Put a finished attempt in the records and the ride's results. */
  const finish = (seg: Segment, a: Attempt, d: number) => {
    const worth = SEGMENT_KINDS[seg.kind];
    const { record, sec, firstToday, best, prevBestSec } = addTime(recs[seg.id], timeAt(d) - a.startSec, a.splits, today, now, worth.splits);
    const gained = (firstToday ? worth.xp : 0) + (best ? worth.bestXp : 0);
    const peakW = Math.round(a.peakW);
    const avgW = sec > 0 ? Math.round(a.joules / sec) : 0;
    xp += gained;
    recs = { ...recs, [seg.id]: record };
    q = { ...q, segments: [...q.segments, { id: seg.id, kind: seg.kind, sec, xp: gained, best, peakW, avgW }] };
    return { sec, xp: gained, best, prevBestSec, firstToday, peakW, avgW };
  };
  /** Note the time at each of a segment's splits; only the attempt's next one counts (not one passed before its start). */
  const splits = (seg: Segment, slot: 'attempt' | 'lap') => {
    const n = SEGMENT_KINDS[seg.kind].splits;
    for (let k = 1; k < n; k++)
      for (const d of crossings(prevD, nextD, route.lengthM, seg.startM + ((seg.endM - seg.startM) * k) / n))
        hits.push({
          d,
          order: 2,
          apply: () => {
            const a = q[slot];
            if (a?.id === seg.id && a.splits.length === k) q = { ...q, [slot]: { ...a, splits: [...a.splits, timeAt(d) - a.startSec] } };
          },
        });
  };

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
  // a ride starts on the line, so its first metre starts the first lap
  if (prevD === 0 && nextD > 0 && !q.lap) q = { ...q, lap: begin(route.lap, 0) };
  splits(route.lap, 'lap');
  for (const d of crossings(prevD, nextD, route.lengthM, 0)) {
    if (d <= 0) continue;
    hits.push({
      d,
      order: 0,
      apply: () => {
        const done = q.lap && finish(route.lap, q.lap, d);
        q = { ...q, laps: q.laps + 1, lap: begin(route.lap, d) };
        xp += LAP_XP;
        events.push({
          kind: 'lap',
          lap: q.laps,
          xp: LAP_XP + (done?.xp ?? 0),
          ...(done && { time: { sec: done.sec, best: done.best, prevBestSec: done.prevBestSec, avgW: done.avgW } }),
        });
      },
    });
  }

  for (const seg of route.segments) {
    const len = seg.endM - seg.startM;
    for (const d of crossings(prevD, nextD, route.lengthM, seg.startM)) {
      hits.push({
        d,
        // a finish and the next start can't share a spot, but if they did, finish first
        order: 1,
        apply: () => {
          q = { ...q, attempt: begin(seg, d) };
          events.push({ kind: 'segmentStart', ...about(seg), bestSec: recs[seg.id]?.bestSec });
        },
      });
    }
    splits(seg, 'attempt');
    for (const d of crossings(prevD, nextD, route.lengthM, seg.endM)) {
      hits.push({
        d,
        order: 0,
        apply: () => {
          const a = q.attempt;
          if (a?.id !== seg.id) return;
          const { avgW: _, ...done } = finish(seg, a, d);
          q = { ...q, attempt: null };
          events.push({ kind: 'segmentFinish', ...about(seg), ...done, kph: done.sec > 0 ? (len / done.sec) * 3.6 : 0 });
        },
      });
    }
  }

  hits.sort((a, b) => a.d - b.d || a.order - b.order).forEach((h) => h.apply());
  if (xp) q = { ...q, xp: q.xp + xp };
  return { quests: q, records: recs, events, xp };
}

/** Time spent stopped, which the ride's own clock leaves out: the lap's counts it. */
export const stoppedFor = (quests: QuestState, sec: number): QuestState => (quests.lap && sec > 0 ? { ...quests, lap: { ...quests.lap, startSec: quests.lap.startSec - sec } } : quests);

/** The ride paused (the rider stopped pedalling): a climb or sprint in progress no longer counts. A lap still does. */
export function pauseQuests(route: Route, quests: QuestState): { quests: QuestState; events: QuestEvent[] } {
  const a = quests.attempt;
  if (!a) return { quests, events: [] };
  const seg = route.segments.find((s) => s.id === a.id);
  return { quests: { ...quests, attempt: null }, events: seg ? [{ kind: 'segmentCancelled', ...about(seg) }] : [] };
}
