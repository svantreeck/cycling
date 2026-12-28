import { describe, expect, it } from 'vitest';
import { facingInto, landSlope, slopeOn, slopesOf, type Slope } from './slopes';
import { FINE, gridHeightAt, type TerrainGrid } from './terrain';

const STEP = 16;
const [cols, rows] = [4, 3];
/** three cells round the first corner are finer */
const land = (high: (x: number, z: number) => number): TerrainGrid => {
  const N = FINE + 1;
  const fine = (i: number, j: number) => Float32Array.from({ length: N * N }, (_, k) => high((i + (k % N) / FINE) * STEP, (j + Math.floor(k / N) / FINE) * STEP));
  const heights = Float32Array.from({ length: cols * rows }, (_, i) => high((i % cols) * STEP, Math.floor(i / cols) * STEP));
  return { minX: 0, minZ: 0, step: STEP, cols, rows, heights, fine: new Map([[0, fine(0, 0)], [1, fine(1, 0)], [cols, fine(0, 1)]]) };
};
const even = land((x, z) => x * 0.5 - z * 0.25);
const bumpy = land((x, z) => Math.sin(x * 0.3) * 5 + Math.cos(z * 0.2 + x * 0.1) * 4);
const round = (...ks: number[]) => ks.map((k) => +k.toFixed(4));

describe('how the finer ground slopes', () => {
  it('is said at each corner as its neighbors do where they meet', () => {
    for (const c of [0, 1, cols])
      for (const [a, b] of [[2, 2], [1, FINE], [FINE, 1]]) {
        const { x, z, level } = slopesOf(even, c)(a, b);
        expect(round(x, z, level)).toEqual(round(0.5, -0.25, 1 / Math.hypot(0.5, 1, 0.25)));
      }
    const [first, beside, below] = [0, 1, cols].map((c) => slopesOf(bumpy, c));
    for (let k = 1; k < FINE; k++) {
      expect(first(FINE, k)).toEqual(beside(0, k));
      expect(first(k, FINE)).toEqual(below(k, 0));
    }
  });

  it('is what the land says where the two meet', () => {
    // the right side of the second cell, and the bottom of the third
    const [right, bottom] = [1, cols].map((c) => slopesOf(bumpy, c));
    const slope = ({ x, z }: { x: number; z: number }) => round(x, z);
    expect(slope(right(FINE, 0))).toEqual(slope(landSlope(bumpy, 2, 0)));
    expect(slope(bottom(0, FINE))).toEqual(slope(landSlope(bumpy, 0, 2)));
    const [from, to] = [landSlope(bumpy, 2, 0), landSlope(bumpy, 2, 1)];
    expect(slope(right(FINE, FINE / 2))).toEqual(round((from.x + to.x) / 2, (from.z + to.z) / 2));
  });

  it('knows how level it is round the edge of a cliff: half of it is', () => {
    const cliff = land((x) => (x < 10 ? 0 : 40));
    expect(slopesOf(cliff, 0)(1, 2).level).toBe(1);
    expect(slopesOf(cliff, 0)(2, 2).level).toBeCloseTo(0.55, 1);
  });
});

describe('how the ground slopes anywhere', () => {
  it('is the same all over an even hill', () => {
    const slope = slopeOn(even);
    for (const [x, z] of [[3, 5], [20, 2], [9, 30], [33, 9], [40, 28], [47.9, 31.9], [0, 0]]) {
      expect(round(slope(x, z).x, slope(x, z).z)).toEqual([0.5, -0.25]);
      const { x: up } = slope(x, z);
      expect(gridHeightAt(even, x, z) + up * 0.1).toBeCloseTo((x + 0.1) * 0.5 - z * 0.25);
    }
  });

  it('runs on smoothly, from the finer ground into the ordinary too', () => {
    const slope = slopeOn(bumpy);
    /** the most it changes from one place to the next along a line */
    const jump = (at: (k: number) => Slope, to: number) => {
      const all = Array.from({ length: to * 20 }, (_, i) => at(i / 20));
      return Math.max(...all.slice(1).map((s, i) => Math.max(Math.abs(s.x - all[i].x), Math.abs(s.z - all[i].z))));
    };
    for (const k of [1, 7.3, 18, 29.9]) {
      expect(jump((x) => slope(x, k), 47)).toBeLessThan(0.05);
      expect(jump((z) => slope(k * 1.5, z), 31)).toBeLessThan(0.05);
    }
  });

  it('is written down as the way the ground faces', () => {
    const out = new Int8Array(8);
    facingInto(out, 1, { x: 0.5, z: -0.25 }, 0.5);
    const [x, y, z, more] = Array.from(out.slice(4), (k) => k / 127);
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 1);
    expect(-x / y).toBeCloseTo(0.5, 1);
    expect(-z / y).toBeCloseTo(-0.25, 1);
    expect(more).toBeCloseTo(0.5, 1);
    expect(Array.from(out.slice(0, 4))).toEqual([0, 0, 0, 0]);
  });
});
