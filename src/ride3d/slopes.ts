/**
 * How the ground slopes, running on smoothly from one corner of its triangles to the next. The light goes by that, and not
 * by the triangles, or every one of them would be a shade of its own.
 */
import { FINE, gridHeightAt, type TerrainGrid } from './terrain';

/** up per meter along x and z */
export interface Slope {
  x: number;
  z: number;
}

/** At a corner of the land's squares, on average round it. */
export function landSlope({ cols, rows, heights, step }: TerrainGrid, i: number, j: number): Slope {
  const [i0, i1] = [Math.max(0, i - 1), Math.min(cols - 1, i + 1)];
  const [j0, j1] = [Math.max(0, j - 1), Math.min(rows - 1, j + 1)];
  return { x: (heights[j * cols + i1] - heights[j * cols + i0]) / ((i1 - i0) * step), z: (heights[j1 * cols + i] - heights[j0 * cols + i]) / ((j1 - j0) * step) };
}

/** Somewhere between four corners, `u` and `w` of the way from the first to the others. */
function between(corner: (a: number, b: number) => Slope, u: number, w: number): Slope {
  const [p, q, r, s] = [corner(0, 0), corner(1, 0), corner(0, 1), corner(1, 1)];
  const of = (k: 'x' | 'z') => (p[k] * (1 - u) + q[k] * u) * (1 - w) + (r[k] * (1 - u) + s[k] * u) * w;
  return { x: of('x'), z: of('z') };
}

/**
 * At the corners of a finer cell, and how level it is there: 1 level, 0 sheer. Where it meets the land's own squares it
 * slopes as they do, so that nothing shows of where one becomes the other.
 */
export function slopesOf(g: TerrainGrid, cell: number) {
  const [ci, cj] = [cell % g.cols, Math.floor(cell / g.cols)];
  const own = g.fine.get(cell)!;
  const past = (k: number) => (k < 0 ? -1 : k > FINE ? 1 : 0);
  const high = (a: number, b: number) => {
    const [i, j] = [past(a), past(b)];
    const hs = i || j ? g.fine.get(cell + j * g.cols + i) : own;
    return hs ? hs[(b - j * FINE) * (FINE + 1) + a - i * FINE] : gridHeightAt(g, g.minX + (ci + a / FINE) * g.step, g.minZ + (cj + b / FINE) * g.step);
  };
  /** does it touch one of the land's own squares? */
  const seam = (a: number, b: number) => {
    const [is, js] = [a, b].map((k) => (k === 0 ? [-1, 0] : k === FINE ? [0, 1] : [0]));
    return is.some((i) => js.some((j) => !g.fine.has(cell + j * g.cols + i)));
  };
  const by = FINE / g.step;
  return (a: number, b: number): Slope & { level: number } => {
    const here = high(a, b);
    const [x0, x1, z0, z1] = [here - high(a - 1, b), high(a + 1, b) - here, here - high(a, b - 1), high(a, b + 1) - here].map((up) => up * by);
    const flat = (x: number, z: number) => 1 / Math.hypot(x, 1, z);
    const level = (flat(x0, z0) + flat(x0, z1) + flat(x1, z0) + flat(x1, z1)) / 4;
    const { x, z } = seam(a, b) ? between((i, j) => landSlope(g, ci + i, cj + j), a / FINE, b / FINE) : { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
    return { x, z, level };
  };
}

/** Anywhere on the ground as it's drawn. */
export function slopeOn(g: TerrainGrid) {
  // things laid on it ask about one cell many times over
  let last: { cell: number; slope: ReturnType<typeof slopesOf> } | undefined;
  return (x: number, z: number): Slope => {
    const [fx, fz] = [(x - g.minX) / g.step, (z - g.minZ) / g.step];
    const [i, j] = [Math.max(0, Math.min(g.cols - 2, Math.floor(fx))), Math.max(0, Math.min(g.rows - 2, Math.floor(fz)))];
    const cell = j * g.cols + i;
    if (!g.fine.has(cell)) return between((a, b) => landSlope(g, i + a, j + b), fx - i, fz - j);
    if (last?.cell !== cell) last = { cell, slope: slopesOf(g, cell) };
    const { slope } = last;
    const [u, w] = [(fx - i) * FINE, (fz - j) * FINE];
    const [a, b] = [u, w].map((k) => Math.max(0, Math.min(FINE - 1, Math.floor(k))));
    return between((p, q) => slope(a + p, b + q), u - a, w - b);
  };
}

const byte = (x: number) => Math.round(Math.max(-1, Math.min(1, x)) * 127);
/** Write down which way ground that slopes so faces, as corner `k` of an attribute with 4 bytes for each, the last of which is `more` (-1…1). */
export function facingInto(out: Int8Array, k: number, { x, z }: Slope, more = 0) {
  const long = Math.sqrt(x * x + 1 + z * z);
  out[k * 4] = byte(-x / long);
  out[k * 4 + 1] = byte(1 / long);
  out[k * 4 + 2] = byte(-z / long);
  out[k * 4 + 3] = byte(more);
}
