/**
 * Quests along a route, worked out as the rider moves from one distance to the next.
 *
 * - Every kilometer: 5 XP, every lap. It comes in quietly, with no event.
 * - Each full loop (rides start at the start line): 10 XP.
 * - Climbs and sprints are timed segments (see segments.ts): an attempt starts when you pass the start arch and ends at
 *   the summit or finish line. A pause (stopping pedaling) cancels it, and starting a ride halfway along doesn't count.
 *   ERG rides count: the time is what it is. One ridden in the pacer's draft, even part of the way, earns its XP for the
 *   day but isn't kept as one of your times.
 * - Laps are counted when you cross the start line, and timed from it: the first from a standing start, the rest flying.
 *   Beating your best lap earns extra. A lap is long enough to need a drink, so stopping doesn't cancel it: the clock
 *   runs on while you're stopped. In the world a round may come past two start lines; the lap is from the one you came to
 *   first, and from the other if you then go another way.
 *
 * An attempt notes the time at evenly spaced splits along the segment, and your fastest times keep them, so the ride
 * view can show how far ahead of or behind your best you are at any point, and send a ghost along at that pace.
 */

import type { Route } from './routes';
import { addDrafted, addTime, SEGMENT_KINDS, type Segment, type SegmentKind, type SegmentRecords } from './segments';

/** for each kilometer; "waystones" are what the places it comes in used to be called, and still are in saved rides */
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
  /** some of it was ridden in the pacer's draft */
  drafted?: true;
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
  /** ridden in the pacer's draft, so it isn't one of your times */
  drafted?: true;
}

export interface QuestState {
  /** kilometers that have earned their XP */
  waystones: number;
  /** a climb or sprint in progress */
  attempt: Attempt | null;
  /** the lap in progress, alongside it */
  lap: Attempt | null;
  /** and one from another start line you've come past on the way round, in case you don't finish that */
  spare?: Attempt | null;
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
  /** its time is there unless the lap wasn't ridden from the start line */
  | { kind: 'lap'; lap: number; xp: number; time?: { sec: number; best: boolean; prevBestSec?: number; avgW: number; drafted?: true } }
  | ({ kind: 'segmentStart'; bestSec?: number; drafted?: true } & About)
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
      drafted?: true;
    } & About)
  | ({ kind: 'segmentCanceled' } & About);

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
  /** in the pacer's draft */
  drafted?: boolean;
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
  // an open route comes to each place just once: it has every lap and segment of its own
  const passing = (marker: number) => (route.open ? (marker > prevD && marker <= nextD ? [marker] : []) : crossings(prevD, nextD, route.lengthM, marker));
  const hits: { d: number; order: number; apply: () => void }[] = [];
  const events: QuestEvent[] = [];
  let q = quests;
  let recs = records;
  let xp = 0;
  const timeAt = (d: number) => prevSec + ((nextSec - prevSec) * (d - prevD)) / (nextD - prevD || 1);
  const power = move.power ?? 0;
  const draft = move.drafted && { drafted: true as const };
  const begin = (seg: Segment, d: number): Attempt => ({ id: seg.id, startSec: timeAt(d), startD: d, splits: [0], peakW: power, joules: 0, ...draft });
  const effort = (a: Attempt | null) => a && { ...a, peakW: Math.max(a.peakW, power), joules: a.joules + power * (nextSec - prevSec), ...draft };
  q = { ...q, attempt: effort(q.attempt), lap: effort(q.lap), ...(q.spare && { spare: effort(q.spare) }) };
  /** the lap that starts where this did, if it's still one that can be finished past d */
  const lapBy = (a: Attempt | null | undefined, d: number) => (a && route.laps?.find((l) => l.startM === a.startD && l.endM > d)) || undefined;
  /** This attempt as one at that lap: what splits it has passed there, as if ridden evenly until now. */
  const asLap = (a: Attempt, l: Segment): Attempt => {
    const [rode, each] = [prevD - a.startD, (l.endM - l.startM) / SEGMENT_KINDS.lap.splits];
    return { ...a, id: l.id, splits: Array.from({ length: Math.floor(rode / each) + 1 }, (_, k) => k && ((prevSec - a.startSec) * k * each) / rode) };
  };
  // which lap it'll be is up to the turns taken on it
  if (route.open && q.lap) {
    const [now, other] = [lapBy(q.lap, prevD), lapBy(q.spare, prevD)];
    if (now) {
      if (now.id !== q.lap.id) q = { ...q, lap: asLap(q.lap, now) };
    } else if (other) q = { ...q, lap: asLap(q.spare!, other), spare: null };
  }
  /** Put a finished attempt in the records and the ride's results. */
  const finish = (seg: Segment, a: Attempt, d: number) => {
    const worth = SEGMENT_KINDS[seg.kind];
    const rode = timeAt(d) - a.startSec;
    const { record, sec, firstToday, best, prevBestSec } = a.drafted ? addDrafted(recs[seg.id], rode, today) : addTime(recs[seg.id], rode, a.splits, today, now, worth.splits);
    const drafted = a.drafted && { drafted: a.drafted };
    const gained = (firstToday ? worth.xp : 0) + (best ? worth.bestXp : 0);
    const peakW = Math.round(a.peakW);
    const avgW = sec > 0 ? Math.round(a.joules / sec) : 0;
    xp += gained;
    recs = { ...recs, [seg.id]: record };
    q = { ...q, segments: [...q.segments, { id: seg.id, kind: seg.kind, sec, xp: gained, best, peakW, avgW, ...drafted }] };
    return { sec, xp: gained, best, prevBestSec, firstToday, peakW, avgW, ...drafted };
  };
  /** Note the time at each of a segment's splits; only the attempt's next one counts (not one passed before its start). */
  const splits = (seg: Segment, slot: 'attempt' | 'lap') => {
    const n = SEGMENT_KINDS[seg.kind].splits;
    for (let k = 1; k < n; k++)
      for (const d of passing(seg.startM + ((seg.endM - seg.startM) * k) / n))
        hits.push({
          d,
          order: 2,
          apply: () => {
            const a = q[slot];
            if (a?.id === seg.id && (!route.open || a.startD === seg.startM) && a.splits.length === k) q = { ...q, [slot]: { ...a, splits: [...a.splits, timeAt(d) - a.startSec] } };
          },
        });
  };

  for (const w of route.waystones) {
    for (const d of passing(w)) {
      hits.push({
        d,
        order: 0,
        apply: () => {
          q = { ...q, waystones: q.waystones + 1 };
          xp += WAYSTONE_XP;
        },
      });
    }
  }
  // on an open route a lap is one it has only if it's all ridden, from a start line round to the same one
  const lapFrom = (d: number) => (route.open ? route.laps?.find((l) => l.startM === d) : null) ?? route.lap;
  const lapTo = (d: number) => (route.open ? route.laps?.find((l) => l.endM === d && l.startM === q.lap?.startD) : route.lap);
  // a ride starts on the line, or just before it: its first meter past that starts the first lap
  if (prevD <= 0 && nextD > 0 && !q.lap && (!route.open || route.lines?.[0] === 0)) q = { ...q, lap: begin(lapFrom(0), 0) };
  (route.open ? route.laps ?? [] : [route.lap]).forEach((l) => splits(l, 'lap'));
  for (const d of route.open ? (route.lines ?? []).flatMap(passing) : passing(0)) {
    if (d <= 0) continue;
    hits.push({
      d,
      order: 0,
      apply: () => {
        const lap = lapTo(d);
        if (!lap && lapBy(q.lap, d)) {
          q = { ...q, spare: begin(lapFrom(d), d) };
          return;
        }
        const done = lap && q.lap && finish(lap, q.lap, d);
        q = { ...q, laps: q.laps + (lap ? 1 : 0), lap: begin(lapFrom(d), d) };
        if (!lap) return;
        xp += LAP_XP;
        events.push({
          kind: 'lap',
          lap: q.laps,
          xp: LAP_XP + (done?.xp ?? 0),
          ...(done && { time: { sec: done.sec, best: done.best, prevBestSec: done.prevBestSec, avgW: done.avgW, ...(done.drafted && { drafted: done.drafted }) } }),
        });
      },
    });
  }

  for (const seg of route.segments) {
    const len = seg.endM - seg.startM;
    for (const d of passing(seg.startM)) {
      hits.push({
        d,
        // a finish and the next start can't share a spot, but if they did, finish first
        order: 1,
        apply: () => {
          q = { ...q, attempt: begin(seg, d) };
          events.push({ kind: 'segmentStart', ...about(seg), bestSec: recs[seg.id]?.bestSec, ...draft });
        },
      });
    }
    splits(seg, 'attempt');
    for (const d of passing(seg.endM)) {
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
export function stoppedFor(quests: QuestState, sec: number): QuestState {
  const { lap, spare } = quests;
  if (!lap || sec <= 0) return quests;
  return { ...quests, lap: { ...lap, startSec: lap.startSec - sec }, ...(spare && { spare: { ...spare, startSec: spare.startSec - sec } }) };
}

/** The ride paused (the rider stopped pedaling): a climb or sprint in progress no longer counts. A lap still does. */
export function pauseQuests(route: Route, quests: QuestState): { quests: QuestState; events: QuestEvent[] } {
  const a = quests.attempt;
  if (!a) return { quests, events: [] };
  const seg = route.segments.find((s) => s.id === a.id);
  return { quests: { ...quests, attempt: null }, events: seg ? [{ kind: 'segmentCanceled', ...about(seg) }] : [] };
}
