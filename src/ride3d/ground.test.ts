import { levelFor } from './farParts';
import { squaresOf } from './ground';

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
