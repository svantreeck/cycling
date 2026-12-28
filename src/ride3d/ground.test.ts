import { levelFor } from './farParts';
import { banksOf, squaresOf } from './ground';
import { FINE } from './terrain';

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
  const [level, crag] = [cell(() => 2), cell((a, b) => (a === 2 && b === 1 ? 9 : 0))];
  const EACH = FINE * FINE * 6;
  /** where each corner of a cell is, as buildBanks puts them */
  const spots = Array.from({ length: FINE * FINE }, (_, q) => [q % FINE, Math.floor(q / FINE)]).flatMap(([a, b]) => [[a, b], [a, b + 1], [a + 1, b], [a + 1, b], [a, b + 1], [a + 1, b + 1]]);
  const all = Array.from({ length: 3 * EACH }, (_, i) => i);
  const { idx, levels } = banksOf([level, crag, level], all, 16);

  it('covers every cell at each level, all of it facing up', () => {
    for (const l of levels) {
      const area = [0, 0, 0];
      for (let k = l.start; k < l.start + l.count; k += 3) {
        const [a, b, c] = [0, 1, 2].map((n) => spots[idx[k + n] % EACH]);
        area[Math.floor(idx[k] / EACH)] += ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])) / 2;
      }
      expect(area).toEqual([FINE * FINE, FINE * FINE, FINE * FINE]);
    }
  });

  it('leaves out what lies level, from further off, but nothing that would show', () => {
    expect(levels.at(-1)).toMatchObject({ count: 3 * EACH, error: 0, from: 0 });
    // two level cells of two triangles each, and all of the crag
    expect(levels[0].count).toBe(2 * 6 + EACH);
    expect(levels[0].from).toBeGreaterThan(200);
    for (const l of levels) expect(l.error).toBeLessThan(0.6);
  });
});
