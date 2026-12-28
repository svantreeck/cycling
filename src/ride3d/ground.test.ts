import { levelFor } from './farParts';
import { banksOf, quarterOf, slopesOf, squaresOf } from './ground';
import { FINE, gridHeightAt, type TerrainGrid } from './terrain';

const [W, H, STEP] = [21, 13, 16];
const bumpy = (i: number, j: number) => Math.sin(i * 0.7) * 6 + Math.cos(j * 0.5) * 4;
const gap = (i: number, j: number) => i > 8 && i < 12 && j === 5;

/** how much ground a level covers, in squares */
function covered(idx: number[], { start, count }: { start: number; count: number }) {
  let area = 0;
  for (let k = start; k < start + count; k += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => [idx[k + n] % W, Math.floor(idx[k + n] / W)]);
    area += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
  }
  return area;
}

it('covers the same ground at every level, but for the gaps, in fewer squares the coarser it is', () => {
  const { idx, levels } = squaresOf(W, H, STEP, bumpy, gap);
  expect(levels.map((l) => covered(idx, l))).toEqual(levels.map(() => (W - 1) * (H - 1) - 3));
  const counts = levels.map((l) => l.count);
  expect(counts).toEqual([...counts].sort((a, b) => a - b));
  expect(squaresOf(W, H, STEP, bumpy, () => false).levels).toHaveLength(4);
  expect(levels.at(-1)).toMatchObject({ error: 0, from: 0 });
});

it('goes coarser only once nobody could tell', () => {
  const { levels } = squaresOf(W, H, STEP, bumpy, gap);
  expect(levelFor(levels, 0, 0.001)).toBe(levels.length);
  for (const away of [500, 1500, 3000, 6000, 20_000]) {
    const l = levels[levelFor(levels, away, 0.001) - 1];
    expect(l.error).toBeLessThanOrEqual(away * 0.001);
    expect(l.from).toBeLessThanOrEqual(away);
  }
  // level ground has nothing to lose
  expect(levelFor(squaresOf(W, H, STEP, () => 3, gap).levels, 6000, 0.001)).toBe(1);
});

describe('the finer ground', () => {
  const N = FINE + 1;
  const cell = (high: (a: number, b: number) => number) => Float32Array.from({ length: N * N }, (_, i) => high(i % N, Math.floor(i / N)));
  // the last is cut the other way, along the shore that would run through it
  const cells = [cell(() => 2), cell((a, b) => (a === 2 && b === 1 ? 9 : 0)), cell((a, b) => (a - b) * 0.1)];
  const EACH = FINE * FINE * 6;
  const quarters = Array.from({ length: FINE * FINE }, (_, q) => [q % FINE, Math.floor(q / FINE)] as const);
  /** where each corner of each cell is, as buildBanks puts them */
  const spots = cells.map((hs) => quarters.flatMap(([a, b]) => quarterOf(hs, a, b)));
  const all = Array.from({ length: cells.length * EACH }, (_, i) => i);
  const { idx, levels } = banksOf(cells, all, 16);

  it('covers every cell at each level, all of it facing up', () => {
    for (const l of levels) {
      const area = [0, 0, 0];
      for (let k = l.start; k < l.start + l.count; k += 3) {
        const [a, b, c] = [0, 1, 2].map((n) => spots[Math.floor(idx[k] / EACH)][idx[k + n] % EACH]);
        area[Math.floor(idx[k] / EACH)] += ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])) / 2;
      }
      expect(area).toEqual([FINE * FINE, FINE * FINE, FINE * FINE]);
    }
  });

  it('leaves out what lies level, from further off, but nothing that would show', () => {
    expect(levels.at(-1)).toMatchObject({ count: 3 * EACH, error: 0, from: 0 });
    // two even cells of two triangles each, and all of the crag
    expect(levels[0].count).toBe(2 * 6 + EACH);
    expect(levels[0].from).toBeGreaterThan(200);
    for (const l of levels) expect(l.error).toBeLessThan(0.6);
  });

  it('is cut along whichever way lies more level, and is as high as it says', () => {
    expect(quarterOf(cells[0], 1, 1)).toEqual([[1, 1], [1, 2], [2, 1], [2, 1], [1, 2], [2, 2]]);
    expect(quarterOf(cells[2], 1, 1)).toEqual([[1, 1], [1, 2], [2, 2], [1, 1], [2, 2], [2, 1]]);
    const rough = cell((a, b) => Math.sin(a * 2.3 + b * 1.7) * 2 + Math.cos(b * 3.1 - a) * 1.5);
    const grid = { minX: 0, minZ: 0, step: FINE, cols: 2, rows: 2, heights: new Float32Array(4), fine: new Map([[0, rough]]) };
    let across = 0;
    for (const [a, b] of quarters) {
      const corners = quarterOf(rough, a, b);
      if (corners[2][0] === a + 1 && corners[2][1] === b + 1) across++;
      for (const tri of [corners.slice(0, 3), corners.slice(3)]) {
        const mid = (f: (c: [number, number]) => number) => tri.reduce((sum, c) => sum + f(c), 0) / 3;
        expect(gridHeightAt(grid, mid((c) => c[0]), mid((c) => c[1]))).toBeCloseTo(mid(([i, j]) => rough[j * N + i]), 4);
      }
    }
    expect(across).toBeGreaterThan(2);
    expect(across).toBeLessThan(FINE * FINE - 2);
  });

  it('says how it slopes at each corner, as its neighbors do where they meet, and runs on into the ordinary ground', () => {
    const [cols, rows] = [4, 3];
    const land = (high: (x: number, z: number) => number): TerrainGrid => {
      const fine = (i: number, j: number) => cell((a, b) => high((i + a / FINE) * STEP, (j + b / FINE) * STEP));
      const heights = Float32Array.from({ length: cols * rows }, (_, i) => high((i % cols) * STEP, Math.floor(i / cols) * STEP));
      return { minX: 0, minZ: 0, step: STEP, cols, rows, heights, fine: new Map([[0, fine(0, 0)], [1, fine(1, 0)], [cols, fine(0, 1)]]) };
    };
    const even = land((x, z) => x * 0.5 - z * 0.25);
    for (const c of [0, 1, cols])
      for (const [a, b] of [[2, 2], [1, FINE], [FINE, 1]]) {
        const { x, z, level } = slopesOf(even, c)(a, b);
        expect([x, z, level].map((k) => +k.toFixed(4))).toEqual([0.5, -0.25, +(1 / Math.hypot(0.5, 1, 0.25)).toFixed(4)]);
      }
    const bumpy = land((x, z) => Math.sin(x * 0.3) * 5 + Math.cos(z * 0.2 + x * 0.1) * 4);
    const [first, beside, below] = [0, 1, cols].map((c) => slopesOf(bumpy, c));
    for (let k = 1; k < FINE; k++) {
      expect(first(FINE, k)).toEqual(beside(0, k));
      expect(first(k, FINE)).toEqual(below(k, 0));
    }
    // half of what's round the edge of a cliff is level
    const cliff = land((x) => (x < 10 ? 0 : 40));
    expect(slopesOf(cliff, 0)(1, 2).level).toBe(1);
    expect(slopesOf(cliff, 0)(2, 2).level).toBeCloseTo(0.55, 1);
  });
});
