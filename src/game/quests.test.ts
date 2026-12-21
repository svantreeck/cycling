import { describe, expect, it } from 'vitest';
import {
  advanceQuests,
  bestFracAt,
  CLIMB_BEST_XP,
  CLIMB_XP,
  deleteTime,
  emptyQuests,
  gapToBest,
  LAP_XP,
  pauseQuests,
  segmentTimes,
  SPLITS,
  SPRINT_BEST_XP,
  SPRINT_XP,
  WAYSTONE_XP,
  type QuestEvent,
  type QuestState,
  type SegmentRecords,
} from './quests';
import { getRoute, type Route } from './routes';

const ember = getRoute('emberwood');
const valley = getRoute('valley');
const peak = ember.climbs[0];
const dash = valley.sprints[0];
const none = (): SegmentRecords => ({ climbs: {}, sprints: {} });

/** Ride from `from` to `to` metres at a steady `mps`, in 10 m steps, at `power` watts. */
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
  it('waystones are worth 5 XP each, every lap', () => {
    const { q, xp } = ride(0, ember.lengthM * 2 + 100, 50);
    expect(q.waystones).toBe(ember.waystones.length * 2);
    expect(xp).toBeGreaterThanOrEqual(ember.waystones.length * 2 * WAYSTONE_XP);
    expect(q.laps).toBe(2);
  });

  it('each full loop of the route is worth 10 XP', () => {
    const { events, q } = ride(0, ember.lengthM * 2 + 100, 50);
    const laps = events.filter((e) => e.kind === 'lap');
    expect(laps).toEqual([
      { kind: 'lap', lap: 1, xp: LAP_XP },
      { kind: 'lap', lap: 2, xp: LAP_XP },
    ]);
    expect(LAP_XP).toBe(10);
    const segXp = [...q.climbs, ...q.sprints].reduce((a, c) => a + c.xp, 0);
    expect(q.xp).toBe(ember.waystones.length * 2 * WAYSTONE_XP + 2 * LAP_XP + segXp);
  });

  it('a full climb is timed from the start arch to the summit and earns 100 XP the first time today', () => {
    const { q, recs, events } = ride(peak.startM - 50, peak.summitM + 50, 4);
    const summit = events.find((e) => e.kind === 'summit');
    expect(summit).toMatchObject({ kind: 'summit', firstToday: true, best: false, xp: CLIMB_XP });
    expect(q.climbs[0].sec).toBeCloseTo((peak.summitM - peak.startM) / 4, 0);
    expect(recs.climbs[peak.id]).toMatchObject({ count: 1, lastDoneOn: '2026-12-17', bestSec: q.climbs[0].sec });
  });

  it('the same climb again the same day earns nothing, unless it beats the best time', () => {
    const first = ride(peak.startM - 50, peak.summitM + 50, 4);
    const slower = ride(peak.startM - 50, peak.summitM + 50, 3, emptyQuests(), first.recs);
    expect(slower.events.find((e) => e.kind === 'summit')).toMatchObject({ xp: 0, best: false, firstToday: false });
    const faster = ride(peak.startM - 50, peak.summitM + 50, 5, emptyQuests(), first.recs);
    expect(faster.events.find((e) => e.kind === 'summit')).toMatchObject({ xp: CLIMB_BEST_XP, best: true });
    expect(faster.recs.climbs[peak.id].bestSec).toBeLessThan(first.recs.climbs[peak.id].bestSec!);
    // next day: 100 XP again, and 50 more for a best
    const tomorrow = ride(peak.startM - 50, peak.summitM + 50, 6, emptyQuests(), faster.recs, '2026-12-18');
    expect(tomorrow.events.find((e) => e.kind === 'summit')).toMatchObject({ xp: CLIMB_XP + CLIMB_BEST_XP, firstToday: true, best: true });
  });

  it("starting halfway up doesn't count, and a pause cancels the attempt", () => {
    const midway = ride(peak.startM + 500, peak.summitM + 50);
    expect(midway.events.some((e) => e.kind === 'summit')).toBe(false);

    const up = ride(peak.startM - 50, peak.startM + 1000);
    expect(up.q.attempt?.id).toBe(peak.id);
    const paused = pauseQuests(ember, up.q);
    expect(paused.events[0]).toMatchObject({ kind: 'climbCancelled' });
    const rest = ride(peak.startM + 1000, peak.summitM + 50, 4, paused.quests);
    expect(rest.events.some((e) => e.kind === 'summit')).toBe(false);
  });

  it('a single big step that passes several markers applies them in order', () => {
    const step = advanceQuests(ember, emptyQuests(), none(), { prevD: peak.startM - 10, nextD: peak.summitM + 10, prevSec: 0, nextSec: 600 }, '2026-12-17');
    expect(step.events.map((e) => e.kind)).toEqual(expect.arrayContaining(['climbStart', 'summit']));
    expect(step.quests.climbs[0].sec).toBeCloseTo(600 * ((peak.summitM - peak.startM) / (peak.summitM - peak.startM + 20)), 0);
    // its splits were filled in along the way
    expect(step.records.climbs[peak.id].bestSplits).toHaveLength(SPLITS + 1);
  });

  it('counts the climb on later laps too', () => {
    const lap2Start = ember.lengthM + peak.startM;
    const { events } = ride(lap2Start - 20, ember.lengthM + peak.summitM + 20, 4);
    expect(events.filter((e) => e.kind === 'summit')).toHaveLength(1);
  });
});

describe('sprints', () => {
  it('every route has its sprints: 3 on the flat valley, 2 on the rollers, 1 by the big climb', () => {
    expect(valley.sprints).toHaveLength(3);
    expect(getRoute('rolling').sprints).toHaveLength(2);
    expect(ember.sprints).toHaveLength(1);
  });

  it('a sprint is timed start to finish, to a tenth, and earns 25 XP the first time today', () => {
    const { q, recs, events } = ride(dash.startM - 30, dash.finishM + 30, 13, emptyQuests(), none(), '2026-12-17', valley, 700);
    expect(events.find((e) => e.kind === 'sprintStart')).toMatchObject({ sprintId: dash.id, name: dash.name });
    const fin = events.find((e) => e.kind === 'sprintFinish');
    expect(fin).toMatchObject({ kind: 'sprintFinish', xp: SPRINT_XP, firstToday: true, best: false, peakW: 700 });
    const want = (dash.finishM - dash.startM) / 13;
    expect(q.sprints[0].sec).toBeCloseTo(want, 1);
    expect(q.sprints[0].sec * 10).toBe(Math.round(q.sprints[0].sec * 10));
    expect(fin && 'kph' in fin && fin.kph).toBeCloseTo(13 * 3.6, 0);
    expect(recs.sprints[dash.id]).toMatchObject({ count: 1, bestSec: q.sprints[0].sec });
    // sprints keep their own records, apart from climbs
    expect(recs.climbs).toEqual({});
  });

  it('beating your best sprint earns 50 XP, even later the same day', () => {
    const first = ride(dash.startM - 30, dash.finishM + 30, 12, emptyQuests(), none(), '2026-12-17', valley);
    const again = ride(dash.startM - 30, dash.finishM + 30, 11, emptyQuests(), first.recs, '2026-12-17', valley);
    expect(again.events.find((e) => e.kind === 'sprintFinish')).toMatchObject({ xp: 0, best: false });
    const faster = ride(dash.startM - 30, dash.finishM + 30, 14, emptyQuests(), first.recs, '2026-12-17', valley);
    expect(faster.events.find((e) => e.kind === 'sprintFinish')).toMatchObject({ xp: SPRINT_BEST_XP, best: true, prevBestSec: first.recs.sprints[dash.id].bestSec });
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
    const fin = step(dash.startM + 150, dash.finishM + 10, 400).events.find((e) => e.kind === 'sprintFinish');
    expect(fin).toMatchObject({ peakW: 900 });
  });

  it('a pause cancels a sprint', () => {
    const half = ride(dash.startM - 20, dash.startM + 100, 12, emptyQuests(), none(), '2026-12-17', valley);
    expect(half.q.attempt).toMatchObject({ kind: 'sprint', id: dash.id });
    expect(pauseQuests(valley, half.q).events[0]).toMatchObject({ kind: 'sprintCancelled', sprintId: dash.id });
  });
});

describe('gap to your best', () => {
  it('compares with your best at the same point, using its splits', () => {
    // a steady best: halfway in half the time
    const best = ride(dash.startM - 30, dash.finishM + 30, 12, emptyQuests(), none(), '2026-12-17', valley).recs.sprints[dash.id];
    expect(best.bestSplits).toHaveLength(SPLITS + 1);
    const half = best.bestSplits![SPLITS / 2];
    expect(half).toBeCloseTo(best.bestSec! / 2, 0);
    expect(gapToBest(best, 0.5, half - 0.4)).toBeCloseTo(-0.4, 5);
    expect(gapToBest(best, 0.5, half + 1)).toBeCloseTo(1, 5);
    expect(gapToBest(best, 1, best.bestSec!)).toBeCloseTo(0, 5);
  });

  it('assumes an even pace for a best kept before splits, and says nothing without a best', () => {
    expect(gapToBest({ count: 1, bestSec: 100 }, 0.25, 30)).toBeCloseTo(5, 5);
    expect(gapToBest(undefined, 0.5, 10)).toBeNull();
    expect(gapToBest({ count: 0 }, 0.5, 10)).toBeNull();
  });
});

describe('your best attempt, second by second', () => {
  // a sprint that starts slow, surges and fades
  const pace = Array.from({ length: SPLITS }, (_, k) => 1.5 - 0.6 * Math.sin((Math.PI * k) / SPLITS));
  const bestSplits = pace.reduce((a, p) => [...a, a.at(-1)! + p], [0]);
  const rec = { count: 1, bestSec: bestSplits.at(-1)!, bestSplits };

  it('passes every split on time, and agrees with the live gap everywhere', () => {
    bestSplits.forEach((s, k) => expect(bestFracAt(rec, s)).toBeCloseTo(k / SPLITS, 4));
    for (let t = 0.3; t < rec.bestSec; t += 0.7) expect(gapToBest(rec, bestFracAt(rec, t)!, t)).toBeCloseTo(0, 3);
  });

  it('moves smoothly: always forward, with no jump in speed at a split', () => {
    const dt = 0.05;
    const speeds: number[] = [];
    for (let t = dt; t < rec.bestSec - dt; t += dt) speeds.push((bestFracAt(rec, t + dt)! - bestFracAt(rec, t)!) / dt);
    speeds.forEach((v) => expect(v).toBeGreaterThan(0));
    for (let i = 1; i < speeds.length; i++) expect(Math.abs(speeds[i] / speeds[i - 1] - 1)).toBeLessThan(0.05);
  });

  it('stays within the segment, assumes an even pace without splits, and is nothing without a best', () => {
    expect(bestFracAt(rec, -1)).toBe(0);
    expect(bestFracAt(rec, 999)).toBe(1);
    expect(bestFracAt({ count: 1, bestSec: 100 }, 25)).toBeCloseTo(0.25, 4);
    expect(bestFracAt({ count: 1 }, 25)).toBeNull();
    expect(bestFracAt(undefined, 25)).toBeNull();
  });
});

describe('your fastest times', () => {
  /** sprint at each speed in turn, on one record */
  const sprints = (...mps: number[]) => mps.reduce((recs, v) => ride(dash.startM - 30, dash.finishM + 30, v, emptyQuests(), recs, '2026-12-17', valley).recs, none()).sprints[dash.id];

  it('keeps the three fastest, best first, whatever order they came in', () => {
    const rec = sprints(10, 12, 9, 11, 8);
    expect(rec.count).toBe(5);
    expect(segmentTimes(rec).map((t) => t.sec)).toEqual([25, 27.3, 30]);
    for (const t of segmentTimes(rec)) expect(t.splits).toHaveLength(SPLITS + 1);
    expect(rec.bestSec).toBe(25);
  });

  it('deleting the best brings back the one before, splits and all', () => {
    const rec = deleteTime(sprints(10, 12), 0);
    expect(rec).toMatchObject({ bestSec: 30, count: 2, lastDoneOn: '2026-12-17' });
    expect(rec).toEqual({ ...sprints(10), count: 2, bestAt: rec.bestAt });
  });

  it('deleting a slower one leaves the best alone', () => {
    const rec = deleteTime(sprints(10, 12, 11), 1);
    expect(segmentTimes(rec).map((t) => t.sec)).toEqual([25, 30]);
  });

  it("deleting them all leaves no best, but today's XP can't be earned again", () => {
    const rec = deleteTime(sprints(12), 0);
    expect(rec).toEqual({ count: 1, lastDoneOn: '2026-12-17' });
    const again = ride(dash.startM - 30, dash.finishM + 30, 10, emptyQuests(), { climbs: {}, sprints: { [dash.id]: rec } }, '2026-12-17', valley);
    expect(again.q.sprints[0]).toMatchObject({ xp: 0, best: false });
    expect(again.recs.sprints[dash.id].bestSec).toBe(30);
  });
});
