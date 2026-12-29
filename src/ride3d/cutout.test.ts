import { describe, expect, it } from 'vitest';
import { cutOut, inFrom, sidesOf, type Cut } from './cutout';
import { FINE, gridHeightAt, type TerrainGrid } from './terrain';

const [COLS, ROWS, STEP] = [17, 17, 10];
const bump = (x: number, z: number) => Math.sin(x * 0.07) * 5 + Math.cos(z * 0.05) * 4;
const grid = (fine: number[] = []): TerrainGrid => ({
  minX: -20,
  minZ: 30,
  step: STEP,
  cols: COLS,
  rows: ROWS,
  heights: Float32Array.from({ length: COLS * ROWS }, (_, k) => bump((k % COLS) * STEP, Math.floor(k / COLS) * STEP)),
  fine: new Map(fine.map((cell) => [cell, Float32Array.from({ length: (FINE + 1) ** 2 }, (_, k) => 20 + (((k % (FINE + 1)) * 3 + Math.floor(k / (FINE + 1)) * 5) % 4))])),
});
const shape = [{ x: 3.3, z: 47.1 }, { x: 96.4, z: 41.9 }, { x: 101.7, z: 122.6 }, { x: -7.2, z: 131.4 }];
const areaOf = (of: { x: number; z: number }[]) => of.reduce((sum, a, k) => sum + a.x * of[(k + 1) % of.length].z - of[(k + 1) % of.length].x * a.z, 0) / 2;
const cutAll = (g: TerrainGrid, corners: { x: number; z: number }[], n: number) => {
  const pieces: { piece: Cut[]; i: number; j: number }[] = [];
  cutOut(g, corners, n, (piece, i, j) => pieces.push({ piece, i, j }));
  return pieces;
};

it('knows which way is in, whichever way round a shape goes', () => {
  for (const corners of [shape, [...shape].reverse()]) for (const s of sidesOf(corners)) expect(inFrom(s, 50, 85)).toBeGreaterThan(30);
});

describe.each([1, 2, 4, 8])('cut out of the ground in squares %i times as wide', (n) => {
  it.each([['one way round', shape], ['the other way', [...shape].reverse()]])('a shape is all there, once, and faces up (%s)', (_, corners) => {
    const pieces = cutAll(grid(), corners, n);
    // the ground's own triangles go this way round
    for (const { piece } of pieces) expect(areaOf(piece)).toBeLessThanOrEqual(1e-9);
    expect(-pieces.reduce((sum, { piece }) => sum + areaOf(piece), 0)).toBeCloseTo(Math.abs(areaOf(shape)), 4);
  });

  it('is as high as the ground everywhere, not only at its corners', () => {
    const g = grid();
    /** the ground in those squares */
    const rough: TerrainGrid = { ...g, step: STEP * n, cols: (COLS - 1) / n + 1, rows: (ROWS - 1) / n + 1, heights: Float32Array.from({ length: ((COLS - 1) / n + 1) ** 2 }, (_, k) => g.heights[Math.floor(k / ((COLS - 1) / n + 1)) * n * COLS + (k % ((COLS - 1) / n + 1)) * n]) };
    for (const { piece } of cutAll(g, shape, n)) {
      const mid = { x: 0, y: 0, z: 0 };
      for (const c of piece) for (const k of ['x', 'y', 'z'] as const) mid[k] += c[k] / piece.length;
      for (const c of [...piece, mid]) expect(c.y).toBeCloseTo(gridHeightAt(rough, c.x, c.z), 3);
    }
  });

  it('says which of its sides each corner is on', () => {
    const along = [0, 0, 0, 0];
    for (const { piece } of cutAll(grid(), shape, n))
      piece.forEach((a, k) => {
        const b = piece[(k + 1) % piece.length];
        for (let s = 0; s < 4; s++) if (a.on & b.on & (1 << s)) along[s] += Math.hypot(b.x - a.x, b.z - a.z);
      });
    shape.forEach((a, s) => expect(along[s]).toBeCloseTo(Math.hypot(shape[(s + 1) % 4].x - a.x, shape[(s + 1) % 4].z - a.z), 3));
  });
});

it('goes by the finer ground where there is some, and round that by the small squares', () => {
  const cell = 5 * COLS + 6;
  const g = grid([cell]);
  for (const n of [1, 2, 4]) {
    const pieces = cutAll(g, shape, n);
    expect(-pieces.reduce((sum, { piece }) => sum + areaOf(piece), 0)).toBeCloseTo(Math.abs(areaOf(shape)), 4);
    const fine = pieces.filter(({ i, j }) => i === 6 && j === 5);
    expect(fine).toHaveLength(FINE * FINE * 2);
    for (const { piece } of fine) for (const c of piece) expect(c.y).toBeCloseTo(gridHeightAt(g, c.x, c.z, cell), 3);
    // each of those round it is a square of its own
    const round = pieces.filter(({ i, j }) => Math.floor(i / n) === Math.floor(6 / n) && Math.floor(j / n) === Math.floor(5 / n) && !fine.some((f) => f.i === i && f.j === j));
    for (const { piece } of round) for (const c of piece) expect(c.y).toBeCloseTo(gridHeightAt({ ...g, fine: new Map() }, c.x, c.z), 3);
  }
});

it('leaves what is past the edge of the ground', () => {
  const out = [{ x: -60, z: 60 }, { x: 10, z: 60 }, { x: 10, z: 90 }, { x: -60, z: 90 }];
  expect(-cutAll(grid(), out, 1).reduce((sum, { piece }) => sum + areaOf(piece), 0)).toBeCloseTo(30 * 30, 4);
});
