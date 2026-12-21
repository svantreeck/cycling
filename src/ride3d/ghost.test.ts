import { describe, expect, it } from 'vitest';
import type { Attempt, SegmentRecords } from '../game/quests';
import { getRoute } from '../game/routes';
import { Ghost, type GhostState } from './ghost';

const route = getRoute('valley');
const dash = route.sprints[0];
const len = dash.finishM - dash.startM;
const DT = 1 / 60;

/** Ride at `mps` from 100 m before the sprint to `untilM` past its line, against a best of `bestSec`. */
function chase(mps: number, bestSec: number | undefined, { on = true, untilM = 60, pauseAtM = Infinity } = {}) {
  const records: SegmentRecords = { climbs: {}, sprints: { [dash.id]: { count: 1, bestSec } } };
  const ghost = new Ghost();
  const startSec = 100 / mps;
  const frames: { d: number; sec: number; g: GhostState | null }[] = [];
  let paused = false;
  for (let sec = 0, d = dash.startM - 100; d < dash.finishM + untilM; sec += DT, d += mps * DT) {
    if (d > dash.startM + pauseAtM) paused = true;
    const attempt: Attempt | null =
      !paused && d >= dash.startM && d < dash.finishM ? { kind: 'sprint', id: dash.id, startSec, startD: dash.startM, splits: [0], peakW: 0 } : null;
    frames.push({ d, sec: sec - startSec, g: ghost.step({ dt: DT, route, d, v: mps, sec, attempt, records, on }) });
  }
  return frames;
}

describe('the ghost', () => {
  it('fades in beside you before the start', () => {
    const f = chase(10, 25);
    expect(f.find((x) => x.sec > -5)!.g).toBeNull();
    const before = f.filter((x) => x.sec > -2 && x.sec < 0);
    for (const x of before) {
      expect(x.g!.d).toBeCloseTo(x.d, 5);
      expect(x.g!.opacity).toBe(1);
    }
  });

  it('then rides your best: ahead when you are slower, behind when you are faster', () => {
    const slow = chase(10, 25).find((x) => x.sec > 10)!;
    expect(slow.g!.d - dash.startM).toBeCloseTo((len * slow.sec) / 25, 1);
    expect(slow.g!.d).toBeGreaterThan(slow.d);
    const fast = chase(14, 25).find((x) => x.sec > 10)!;
    expect(fast.g!.d).toBeLessThan(fast.d);
  });

  it('never goes backwards or jumps', () => {
    for (const mps of [8, 10, 14]) {
      const g = chase(mps, 25, { untilM: 200 }).flatMap((x) => (x.g ? [x.g] : []));
      for (let i = 1; i < g.length; i++) {
        const step = g[i].d - g[i - 1].d;
        expect(step).toBeGreaterThan(0);
        expect(step).toBeLessThan(20 * DT);
      }
    }
  });

  it('rolls on past the line as it fades, whoever wins', () => {
    const won = chase(10, 25, { untilM: 100 });
    const past = won.find((x) => x.sec > 26)!;
    expect(past.g!.d).toBeGreaterThan(dash.finishM);
    expect(past.g!.opacity).toBeLessThan(1);
    expect(won.find((x) => x.sec > 27.1)!.g).toBeNull();
    const lost = chase(14, 25, { untilM: 60 });
    expect(lost.find((x) => x.d > dash.finishM + 10)!.g!.opacity).toBeLessThan(1);
    expect(lost.at(-1)!.g).toBeNull();
  });

  it('fades when the attempt is cancelled', () => {
    const f = chase(10, 25, { pauseAtM: 100 });
    expect(f.find((x) => x.d > dash.startM + 90)!.g!.opacity).toBe(1);
    expect(f.find((x) => x.d > dash.startM + 130)!.g).toBeNull();
  });

  it("doesn't show without a best, or when turned off", () => {
    expect(chase(10, undefined).every((x) => x.g === null)).toBe(true);
    expect(chase(10, 25, { on: false }).every((x) => x.g === null)).toBe(true);
  });

  it("isn't conjured up by a frame of negative length", () => {
    const g = new Ghost().step({ dt: -0.001, route, d: 0, v: 0, sec: 0, attempt: null, records: { climbs: {}, sprints: {} }, on: true });
    expect(g).toBeNull();
  });
});
