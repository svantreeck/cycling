/**
 * Quests along a route, worked out as the rider moves from one distance to the next.
 *
 * - Waystones (one per km): 5 XP each, every lap.
 * - Each full loop (rides start at the start line): 10 XP.
 * - Climbs and sprints are timed segments (see segments.ts): an attempt starts when you pass the start arch and ends at
 *   the summit or finish line. A pause (stopping pedalling) cancels it, and starting a ride halfway along doesn't count.
 *   ERG rides count: the time is what it is.
 * - Laps are counted when you cross the start line.
 *
 * An attempt notes the time at evenly spaced splits along the segment, and your fastest times keep them, so the ride
 * view can show how far ahead of or behind your best you are at any point, and send a ghost along at that pace.
 */

import type { Route } from './routes';
import { addTime, SEGMENT_KINDS, SPLITS, type Segment, type SegmentKind, type SegmentRecords } from './segments';

export const WAYSTONE_XP = 5;
export const LAP_XP = 10;

/** A climb or sprint in progress. */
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
}

export interface SegmentResult {
  id: string;
  kind: SegmentKind;
  sec: number;
  xp: number;
  best: boolean;
  peakW: number;
}

export interface QuestState {
  waystones: number;
  /** a climb or sprint in progress */
  attempt: Attempt | null;
  /** climbs and sprints finished, in the order ridden */
  segments: SegmentResult[];
  laps: number;
  xp: number;
}

export const emptyQuests = (): QuestState => ({ waystones: 0, attempt: null, segments: [], laps: 0, xp: 0 });

/** Which segment an event is about (`id` and `kind` are taken: by the ride view's notice feed, and the event itself). */
interface About {
  segId: string;
  segKind: SegmentKind;
  name: string;
}
const about = (s: Segment): About => ({ segId: s.id, segKind: s.kind, name: s.name });

export type QuestEvent =
  | { kind: 'waystone'; xp: number }
  | { kind: 'lap'; lap: number; xp: number }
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

  for (const seg of route.segments) {
    const len = seg.endM - seg.startM;
    const worth = SEGMENT_KINDS[seg.kind];
    for (const d of crossings(prevD, nextD, route.lengthM, seg.startM)) {
      hits.push({
        d,
        // a finish and the next start can't share a spot, but if they did, finish first
        order: 1,
        apply: () => {
          q = { ...q, attempt: { id: seg.id, startSec: timeAt(d), startD: d, splits: [0], peakW: move.power ?? 0 } };
          events.push({ kind: 'segmentStart', ...about(seg), bestSec: recs[seg.id]?.bestSec });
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
          const { record, sec, firstToday, best, prevBestSec } = addTime(recs[seg.id], timeAt(d) - a.startSec, a.splits, today, now);
          const gained = (firstToday ? worth.xp : 0) + (best ? worth.bestXp : 0);
          const peakW = Math.round(a.peakW);
          xp += gained;
          recs = { ...recs, [seg.id]: record };
          q = { ...q, attempt: null, segments: [...q.segments, { id: seg.id, kind: seg.kind, sec, xp: gained, best, peakW }] };
          events.push({ kind: 'segmentFinish', ...about(seg), sec, xp: gained, best, prevBestSec, firstToday, peakW, kph: sec > 0 ? (len / sec) * 3.6 : 0 });
        },
      });
    }
  }

  hits.sort((a, b) => a.d - b.d || a.order - b.order).forEach((h) => h.apply());
  if (xp) q = { ...q, xp: q.xp + xp };
  return { quests: q, records: recs, events, xp };
}

/** The ride paused (the rider stopped pedalling): a climb or sprint in progress no longer counts. */
export function pauseQuests(route: Route, quests: QuestState): { quests: QuestState; events: QuestEvent[] } {
  const a = quests.attempt;
  if (!a) return { quests, events: [] };
  const seg = route.segments.find((s) => s.id === a.id);
  return { quests: { ...quests, attempt: null }, events: seg ? [{ kind: 'segmentCancelled', ...about(seg) }] : [] };
}
