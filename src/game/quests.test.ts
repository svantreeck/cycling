import { describe, expect, it } from 'vitest';
import { advanceQuests, emptyQuests, LAP_XP, pauseQuests, stoppedFor, WAYSTONE_XP, type QuestEvent, type QuestState } from './quests';
import { getRoute, segmentsOf, type Route } from './routes';
import { LAP_SPLITS, SEGMENT_KINDS, SPLITS, type SegmentRecords } from './segments';

const ember = getRoute('emberwood');
const valley = getRoute('valley');
const peak = ember.segments.find((x) => x.kind === 'climb')!;
const dash = valley.segments[0];
const none = (): SegmentRecords => ({});
const { climb, sprint } = SEGMENT_KINDS;
const isFinish = (e: QuestEvent) => e.kind === 'segmentFinish';

/** Ride from `from` to `to` meters at a steady `mps`, in 10 m steps, at `power` watts. */
function ride(from: number, to: number, mps = 5, quests = emptyQuests(), records = none(), today = '2026-12-17', route: Route = ember, power = 250) {
  let q: QuestState = quests;
  let recs = records;
  let xp = 0;
  const events: QuestEvent[] = [];
  let sec = 0;
  for (let d = from; d < to; d += 10) {
    const next = Math.min(to, d + 10);
    const step = advanceQuests(route, q, recs, { prevD: d, nextD: next, prevSec: sec, nextSec: sec + (next - d) / mps, power }, today);
    sec += (next - d) / mps;
    q = step.quests;
    recs = step.records;
    xp += step.xp;
    events.push(...step.events);
  }
  return { q, recs, xp, events, sec };
}

describe('route quests', () => {
  it('every kilometer is worth 5 XP, every lap, and comes in quietly', () => {
    const { q, xp, events } = ride(0, ember.lengthM * 2 + 100, 50);
    expect(q.waystones).toBe(ember.waystones.length * 2);
    expect(xp).toBeGreaterThanOrEqual(ember.waystones.length * 2 * WAYSTONE_XP);
    expect(events.every((e) => /^(lap|segment)/.test(e.kind))).toBe(true);
    expect(q.laps).toBe(2);
  });

  it('each full loop of the route is worth 10 XP', () => {
    const { events, q } = ride(0, ember.lengthM * 2 + 100, 50);
    const laps = events.filter((e) => e.kind === 'lap');
    expect(laps).toMatchObject([
      { kind: 'lap', lap: 1, xp: LAP_XP },
      { kind: 'lap', lap: 2, xp: LAP_XP },
    ]);
    expect(LAP_XP).toBe(10);
    const segXp = q.segments.reduce((a, c) => a + c.xp, 0);
    expect(q.xp).toBe(ember.waystones.length * 2 * WAYSTONE_XP + 2 * LAP_XP + segXp);
  });

  it('a full climb is timed from the start arch to the summit and earns 100 XP the first time today', () => {
    const { q, recs, events } = ride(peak.startM - 50, peak.endM + 50, 4);
    const summit = events.find(isFinish);
    expect(summit).toMatchObject({ segKind: 'climb', segId: peak.id, firstToday: true, best: false, xp: climb.xp });
    expect(q.segments[0].sec).toBeCloseTo((peak.endM - peak.startM) / 4, 0);
    expect(recs[peak.id]).toMatchObject({ count: 1, lastDoneOn: '2026-12-17', bestSec: q.segments[0].sec });
  });

  it('the same climb again the same day earns nothing, unless it beats the best time', () => {
    const first = ride(peak.startM - 50, peak.endM + 50, 4);
    const slower = ride(peak.startM - 50, peak.endM + 50, 3, emptyQuests(), first.recs);
    expect(slower.events.find(isFinish)).toMatchObject({ xp: 0, best: false, firstToday: false });
    const faster = ride(peak.startM - 50, peak.endM + 50, 5, emptyQuests(), first.recs);
    expect(faster.events.find(isFinish)).toMatchObject({ xp: climb.bestXp, best: true });
    expect(faster.recs[peak.id].bestSec).toBeLessThan(first.recs[peak.id].bestSec!);
    // next day: 100 XP again, and 50 more for a best
    const tomorrow = ride(peak.startM - 50, peak.endM + 50, 6, emptyQuests(), faster.recs, '2026-12-18');
    expect(tomorrow.events.find(isFinish)).toMatchObject({ xp: climb.xp + climb.bestXp, firstToday: true, best: true });
  });

  it("starting halfway up doesn't count, and a pause cancels the attempt", () => {
    const midway = ride(peak.startM + 500, peak.endM + 50);
    expect(midway.events.some(isFinish)).toBe(false);

    const up = ride(peak.startM - 50, peak.startM + 1000);
    expect(up.q.attempt?.id).toBe(peak.id);
    const paused = pauseQuests(ember, up.q);
    expect(paused.events[0]).toMatchObject({ kind: 'segmentCanceled', segKind: 'climb' });
    const rest = ride(peak.startM + 1000, peak.endM + 50, 4, paused.quests);
    expect(rest.events.some(isFinish)).toBe(false);
  });

  it('a single big step that passes several markers applies them in order', () => {
    const step = advanceQuests(ember, emptyQuests(), none(), { prevD: peak.startM - 10, nextD: peak.endM + 10, prevSec: 0, nextSec: 600 }, '2026-12-17');
    expect(step.events.map((e) => e.kind)).toEqual(expect.arrayContaining(['segmentStart', 'segmentFinish']));
    expect(step.quests.segments[0].sec).toBeCloseTo(600 * ((peak.endM - peak.startM) / (peak.endM - peak.startM + 20)), 0);
    // its splits were filled in along the way
    expect(step.records[peak.id].bestSplits).toHaveLength(SPLITS + 1);
  });

  it('counts the climb on later laps too', () => {
    const lap2Start = ember.lengthM + peak.startM;
    const { events } = ride(lap2Start - 20, ember.lengthM + peak.endM + 20, 4);
    expect(events.filter(isFinish)).toHaveLength(1);
  });
});

describe('sprints', () => {
  it("the rollers' three timed hills are together worth about one climb a day", () => {
    const hills = segmentsOf(getRoute('rolling'), 'hill');
    expect(hills).toHaveLength(3);
    expect(Math.abs(hills.length * SEGMENT_KINDS.hill.xp - climb.xp)).toBeLessThanOrEqual(10);
  });

  it('every route has its sprints: 3 on the flat valley, 2 on the rollers, 1 by the big climb', () => {
    expect(segmentsOf(valley, 'sprint')).toHaveLength(3);
    expect(segmentsOf(getRoute('rolling'), 'sprint')).toHaveLength(2);
    expect(segmentsOf(ember, 'sprint')).toHaveLength(1);
  });

  it('a sprint is timed start to finish, to a tenth, and earns 25 XP the first time today', () => {
    const { q, recs, events } = ride(dash.startM - 30, dash.endM + 30, 13, emptyQuests(), none(), '2026-12-17', valley, 700);
    expect(events.find((e) => e.kind === 'segmentStart')).toMatchObject({ segKind: 'sprint', segId: dash.id, name: dash.name });
    const fin = events.find(isFinish);
    expect(fin).toMatchObject({ segKind: 'sprint', xp: sprint.xp, firstToday: true, best: false, peakW: 700 });
    const want = (dash.endM - dash.startM) / 13;
    expect(q.segments[0].sec).toBeCloseTo(want, 1);
    expect(q.segments[0].sec * 10).toBe(Math.round(q.segments[0].sec * 10));
    expect(fin && 'kph' in fin && fin.kph).toBeCloseTo(13 * 3.6, 0);
    expect(recs[dash.id]).toMatchObject({ count: 1, bestSec: q.segments[0].sec });
    expect(Object.keys(recs)).toEqual([dash.id]);
  });

  it('beating your best sprint earns 50 XP, even later the same day', () => {
    const first = ride(dash.startM - 30, dash.endM + 30, 12, emptyQuests(), none(), '2026-12-17', valley);
    const again = ride(dash.startM - 30, dash.endM + 30, 11, emptyQuests(), first.recs, '2026-12-17', valley);
    expect(again.events.find(isFinish)).toMatchObject({ xp: 0, best: false });
    const faster = ride(dash.startM - 30, dash.endM + 30, 14, emptyQuests(), first.recs, '2026-12-17', valley);
    expect(faster.events.find(isFinish)).toMatchObject({ xp: sprint.bestXp, best: true, prevBestSec: first.recs[dash.id].bestSec });
  });

  it('peak power is the highest power during the sprint, not before it', () => {
    let q = emptyQuests();
    let recs = none();
    const step = (from: number, to: number, power: number) => {
      const s = advanceQuests(valley, q, recs, { prevD: from, nextD: to, prevSec: from / 12, nextSec: to / 12, power }, '2026-12-17');
      q = s.quests;
      recs = s.records;
      return s;
    };
    step(dash.startM - 40, dash.startM - 10, 1200);
    step(dash.startM - 10, dash.startM + 50, 600);
    step(dash.startM + 50, dash.startM + 150, 900);
    const fin = step(dash.startM + 150, dash.endM + 10, 400).events.find(isFinish);
    expect(fin).toMatchObject({ peakW: 900 });
  });

  it('a pause cancels a sprint', () => {
    const half = ride(dash.startM - 20, dash.startM + 100, 12, emptyQuests(), none(), '2026-12-17', valley);
    expect(half.q.attempt).toMatchObject({ id: dash.id });
    expect(pauseQuests(valley, half.q).events[0]).toMatchObject({ kind: 'segmentCanceled', segKind: 'sprint', segId: dash.id });
  });
});

describe('timed laps', () => {
  const L = valley.lengthM;
  const lapsOf = (events: QuestEvent[]) => events.flatMap((e) => (e.kind === 'lap' ? [e] : []));

  it('times every lap from the start line, the first from the start of the ride, with its average power', () => {
    const { events, recs, q } = ride(0, L * 2 + 50, 10, undefined, undefined, undefined, valley, 220);
    const laps = lapsOf(events);
    expect(laps).toHaveLength(2);
    for (const l of laps) {
      expect(l.time!.sec).toBeCloseTo(L / 10, 0);
      expect(l.time!.avgW).toBeCloseTo(220, -1);
    }
    expect(recs[valley.lap.id]).toMatchObject({ count: 2, bestSec: laps[0].time!.sec });
    expect(recs[valley.lap.id].bestSplits).toHaveLength(LAP_SPLITS + 1);
    expect(q.segments.filter((s) => s.kind === 'lap')).toHaveLength(2);
    // the third is under way
    expect(q.lap!.startD).toBe(2 * L);
  });

  it('beating your best lap earns extra, on top of what every lap does', () => {
    const first = ride(0, L, 10, undefined, undefined, undefined, valley);
    const [l] = lapsOf(ride(0, L, 11, undefined, first.recs, undefined, valley).events);
    expect(l).toMatchObject({ xp: LAP_XP + SEGMENT_KINDS.lap.bestXp, time: { best: true, prevBestSec: L / 10 } });
    const [slow] = lapsOf(ride(0, L, 9, undefined, first.recs, undefined, valley).events);
    expect(slow).toMatchObject({ xp: LAP_XP, time: { best: false } });
  });

  it('the sprints and climbs in it are timed all the same', () => {
    const { q } = ride(0, L, 10, undefined, undefined, undefined, valley);
    expect(q.segments.map((s) => s.kind)).toEqual(['sprint', 'sprint', 'sprint', 'lap']);
  });

  it('stopping costs time but does not cancel it, unlike a sprint', () => {
    const half = ride(0, dash.startM + 100, 10, undefined, undefined, undefined, valley);
    expect(half.q.attempt).not.toBeNull();
    const stopped = stoppedFor(pauseQuests(valley, half.q).quests, 90);
    expect(stopped.attempt).toBeNull();
    let q = stopped;
    let sec = half.sec;
    const events: QuestEvent[] = [];
    for (let d = dash.startM + 100; d < L; d += 10, sec += 1) {
      const step = advanceQuests(valley, q, {}, { prevD: d, nextD: d + 10, prevSec: sec, nextSec: sec + 1 }, '2026-12-17');
      q = step.quests;
      events.push(...step.events);
    }
    expect(lapsOf(events)[0].time!.sec).toBeCloseTo(L / 10 + 90, 0);
  });

  it('a lap joined partway round is counted but not timed', () => {
    const [l] = lapsOf(ride(3000, L + 10, 10, undefined, undefined, undefined, valley).events);
    expect(l).toEqual({ kind: 'lap', lap: 1, xp: LAP_XP });
  });
});

describe("in the pacer's draft", () => {
  const len = dash.endM - dash.startM;
  /** the sprint in two halves, the first with or without a draft */
  function dashed(drafted: boolean, records = none()) {
    const half = dash.startM + len / 2;
    const a = advanceQuests(valley, emptyQuests(), records, { prevD: dash.startM - 10, nextD: half, prevSec: 0, nextSec: 10, power: 300, drafted }, '2026-12-17');
    const b = advanceQuests(valley, a.quests, a.records, { prevD: half, nextD: dash.endM + 5, prevSec: 10, nextSec: 20, power: 300 }, '2026-12-17');
    return { ...b, done: b.events.find(isFinish) };
  }

  it("a time isn't kept, even if only some of it was drafted, but the day's XP is earned", () => {
    const { records, quests, done, xp } = dashed(true);
    expect(records[dash.id]).toEqual({ count: 1, lastDoneOn: '2026-12-17' });
    expect(quests.segments[0]).toMatchObject({ id: dash.id, drafted: true, best: false });
    expect(done).toMatchObject({ drafted: true, firstToday: true, xp: sprint.xp });
    expect(xp).toBe(sprint.xp);
  });

  it('a faster time leaves your best as it was', () => {
    const mine = { count: 3, bestSec: 60, lastDoneOn: '2026-12-01' };
    expect(dashed(true, { [dash.id]: mine }).records[dash.id]).toEqual({ ...mine, count: 4, lastDoneOn: '2026-12-17' });
    expect(dashed(false, { [dash.id]: mine }).records[dash.id].bestSec).toBeLessThan(60);
  });
});
