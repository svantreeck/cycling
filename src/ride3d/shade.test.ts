import { describe, expect, it } from 'vitest';
import { ROUND, TURNS } from './shade';

describe('evening out the soft shade', () => {
  it('looks a different way from each of five by five pixels, all evenly far apart', () => {
    expect([...TURNS].sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
  });

  it('goes over each of the five by five pixels round one once', () => {
    const seen = new Map([['0,0', 1]]);
    for (const [x, y, pixels] of ROUND) {
      // halfway between two pixels, the graphics card mixes them evenly
      const [xs, ys] = [x, y].map((v) => [...new Set([Math.floor(v), Math.ceil(v)])]);
      const mixed = xs.flatMap((a) => ys.map((b) => `${a},${b}`));
      expect(mixed.length).toBe(pixels);
      for (const p of mixed) seen.set(p, (seen.get(p) ?? 0) + 1);
    }
    expect([...seen.values()]).toEqual(Array(25).fill(1));
    const all = [-2, -1, 0, 1, 2];
    expect([...seen.keys()].sort()).toEqual(all.flatMap((a) => all.map((b) => `${a},${b}`)).sort());
  });
});
