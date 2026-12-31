import { describe, expect, it } from 'vitest';
import { addTime, bestFracAt, deleteTime, gapToBest, LAP_SPLITS, lineMoved, segmentTimes, SPLITS, type SegmentRecord } from './segments';

const TODAY = '2026-12-17';
const NOW = new Date(2026, 11, 17, 18).getTime();

/** A 300 m segment ridden at each of these steady speeds (m/s) in turn, on one record. */
const timed = (...speeds: number[]) =>
  speeds.reduce<SegmentRecord | undefined>((rec, mps) => {
    const sec = 300 / mps;
    return addTime(rec, sec, Array.from({ length: SPLITS }, (_, k) => (sec * k) / SPLITS), TODAY, NOW).record;
  }, undefined)!;

describe('gap to your best', () => {
  it('compares with your best at the same point, using its splits', () => {
    // a steady best: halfway in half the time
    const best = timed(12);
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

it('a start line that has moved leaves your times alone, and turns their splits round with it', () => {
  // from a standing start, and slower again up a rise halfway
  const each = Array.from({ length: LAP_SPLITS }, (_, k) => (k < 3 ? 20 : k > 40 && k < 60 ? 14 : 10));
  const splits = each.reduce((a, sec) => [...a, a.at(-1)! + sec], [0]);
  const rec: SegmentRecord = { count: 7, bestSec: splits.at(-1), bestAt: NOW, bestSplits: splits, runnersUp: [{ sec: 1300, at: NOW }], lastDoneOn: TODAY };
  const moved = lineMoved(rec, 0.9);
  expect(moved).toEqual({ ...rec, bestSplits: expect.anything() });
  const s = moved.bestSplits!;
  expect([s[0], s.at(-1)]).toEqual([0, rec.bestSec]);
  expect(s.slice(1).map((sec, k) => sec - s[k])).toEqual([...each.slice(90), ...each.slice(0, 90)]);
});

describe('your fastest times', () => {
  it('keeps the three fastest, best first, whatever order they came in', () => {
    const rec = timed(10, 12, 9, 11, 8);
    expect(rec.count).toBe(5);
    expect(segmentTimes(rec).map((t) => t.sec)).toEqual([25, 27.3, 30]);
    for (const t of segmentTimes(rec)) expect(t.splits).toHaveLength(SPLITS + 1);
    expect(rec.bestSec).toBe(25);
  });

  it('deleting the best brings back the one before, splits and all', () => {
    const rec = deleteTime(timed(10, 12), 0);
    expect(rec).toMatchObject({ bestSec: 30, count: 2, lastDoneOn: TODAY });
    expect(rec).toEqual({ ...timed(10), count: 2 });
  });

  it('deleting a slower one leaves the best alone', () => {
    const rec = deleteTime(timed(10, 12, 11), 1);
    expect(segmentTimes(rec).map((t) => t.sec)).toEqual([25, 30]);
  });

  it("deleting them all leaves no best, but today's XP can't be earned again", () => {
    const rec = deleteTime(timed(12), 0);
    expect(rec).toEqual({ count: 1, lastDoneOn: TODAY });
    const again = addTime(rec, 30, [0], TODAY, NOW);
    expect(again).toMatchObject({ firstToday: false, best: false, record: { bestSec: 30, count: 2 } });
  });
});
