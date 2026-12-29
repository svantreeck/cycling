/**
 * Cuts shapes out of the ground for what lies on it. They're made of the very triangles the ground is drawn with, so that
 * nothing of it comes through, however coarsely that is from afar (ground.ts).
 */
import { quarterOf } from './ground';
import { FINE, type TerrainGrid } from './terrain';

export interface Spot {
  x: number;
  z: number;
}
/** A corner of what was cut out: `y` is how high the ground is there, and `on` which sides of the shape it's on, as bits: the first goes from its first corner to its second. */
export interface Cut extends Spot {
  y: number;
  on: number;
}
/** a side of a shape: a spot on it, and which way is in */
export interface Side extends Spot {
  ix: number;
  iz: number;
}

/** a corner this near a side is on it (m) */
const ON_M = 1e-4;

/** The sides of a convex shape, whichever way round its corners go. */
export function sidesOf(corners: Spot[]): Side[] {
  const next = (k: number) => corners[(k + 1) % corners.length];
  const turn = Math.sign(corners.reduce((sum, a, k) => sum + a.x * next(k).z - next(k).x * a.z, 0));
  return corners.map(({ x, z }, k) => {
    const [dx, dz] = [next(k).x - x, next(k).z - z];
    const long = (Math.hypot(dx, dz) || 1) * turn;
    return { x, z, ix: -dz / long, iz: dx / long };
  });
}

/** How far in from a side a spot is: less than 0 is outside (m). */
export const inFrom = (s: Side, x: number, z: number) => (x - s.x) * s.ix + (z - s.z) * s.iz;

const far: number[] = [];
/** What's left of a convex piece within the sides, the same way round. */
function within(piece: Cut[], sides: Side[]): Cut[] {
  let left = piece;
  for (let k = 0; k < sides.length; k++) {
    let out = 0;
    for (let c = 0; c < left.length; c++) {
      far[c] = inFrom(sides[k], left[c].x, left[c].z);
      if (Math.abs(far[c]) < ON_M) [far[c], left[c].on] = [0, left[c].on | (1 << k)];
      else if (far[c] < 0) out++;
    }
    if (!out) continue;
    if (out === left.length) return [];
    const kept: Cut[] = [];
    for (let c = 0; c < left.length; c++) {
      const [a, b, d] = [left[c], left[(c + 1) % left.length], (c + 1) % left.length];
      if (far[c] >= 0) kept.push(a);
      if (far[c] * far[d] >= 0) continue;
      const t = far[c] / (far[c] - far[d]);
      kept.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, on: (a.on & b.on) | (1 << k) });
    }
    left = kept;
  }
  return left;
}

/**
 * Cut a convex shape out of the ground as it's drawn in squares `n` times as wide as they are up close (squaresOf). `each`
 * gets the pieces, all of them facing up as the ground's own triangles do, and the square each is in.
 */
export function cutOut(g: TerrainGrid, corners: Spot[], n: number, each: (piece: Cut[], i: number, j: number) => void) {
  const sides = sidesOf(corners);
  const cut = (i: number, j: number, ...three: Cut[]) => {
    const left = within(three, sides);
    if (left.length > 2) each(left, i, j);
  };
  const square = (i: number, j: number, n: number) => {
    const corner = (a: number, b: number): Cut => {
      const [ci, cj] = [Math.min(g.cols - 1, a), Math.min(g.rows - 1, b)];
      return { x: g.minX + ci * g.step, y: g.heights[cj * g.cols + ci], z: g.minZ + cj * g.step, on: 0 };
    };
    const [here, up, along, over] = [corner(i, j), corner(i, j + n), corner(i + n, j), corner(i + n, j + n)];
    cut(i, j, here, up, along);
    cut(i, j, { ...along }, { ...up }, over);
  };
  const finer = (i: number, j: number, hs: Float32Array) => {
    for (let b = 0; b < FINE; b++)
      for (let a = 0; a < FINE; a++) {
        const six = quarterOf(hs, a, b).map(([p, q]): Cut => ({ x: g.minX + (i + p / FINE) * g.step, y: hs[q * (FINE + 1) + p], z: g.minZ + (j + q / FINE) * g.step, on: 0 }));
        cut(i, j, six[0], six[1], six[2]);
        cut(i, j, six[3], six[4], six[5]);
      }
  };
  const range = (of: number[], min: number, count: number) => [Math.min(...of), Math.max(...of)].map((v) => Math.max(0, Math.min(count - 2, Math.floor((v - min) / g.step))));
  const [i0, i1] = range(corners.map((c) => c.x), g.minX, g.cols);
  const [j0, j1] = range(corners.map((c) => c.z), g.minZ, g.rows);
  const from = (k: number) => Math.floor(k / n) * n;
  for (let j = from(j0); j <= j1; j += n)
    for (let i = from(i0); i <= i1; i += n) {
      const cells: [number, number, Float32Array | undefined][] = [];
      let some = false;
      if (g.fine.size)
        for (let b = j; b < Math.min(g.rows - 1, j + n); b++)
          for (let a = i; a < Math.min(g.cols - 1, i + n); a++) {
            const hs = g.fine.get(b * g.cols + a);
            some ||= !!hs;
            cells.push([a, b, hs]);
          }
      if (!some) square(i, j, n);
      // round finer ground the squares stay small
      else for (const [a, b, hs] of cells) hs ? finer(a, b, hs) : square(a, b, 1);
    }
}
