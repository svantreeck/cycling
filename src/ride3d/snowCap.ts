/**
 * Snow that lies on things: on a roof, a wall or a rock, wherever that faces up and nothing is over it. It takes the place of
 * the faces it covers, so all it costs is its edges, which slope down all round.
 *
 * No three.js here, so it can be tested.
 */

/** blue enough to look white in the warm light */
export const SNOW = '#dde9ff';

/** it stays on faces whose normal points up by at least this: slopes of up to 56 degrees */
const STAYS = 0.56;
/** how deep it is at most (m), and on something narrow by this share of how wide that is */
const DEEP_M = 0.28;
const OF_WIDTH = 0.25;
/** on anything narrower than this there's none (m) */
const LEAST_M = 0.12;
/** it isn't as deep everywhere, by this share either way */
const UNEVEN = 0.16;
/** by its depth: its top ends so far short of the edge of what it lies on, and its foot so far past that, and so far down */
const TOP_IN = 0.75;
const FOOT_OUT = 0.22;
const FOOT_DOWN = 0.25;
/** corners this close are the same (m) */
const SAME_M = 0.002;
/** what's this far over a face keeps the snow off (m); that's looked up by squares so wide (m) */
const OVER_M = 0.06;
const SQUARE_M = 2;

/** A shape, three corners to each triangle, with x, y and z side by side. Does snow lie there? */
export interface Lying {
  at: ArrayLike<number>;
  snowy: boolean;
}
export interface Snowed {
  /** which of its triangles are left as they are */
  bare: number[];
  /** the snow on it, three corners to each triangle, or nothing */
  snow: Float32Array | null;
}

/** The snow on each of these shapes, which stand together: one may be a roof over the next. */
export function snowOn(shapes: Lying[]): Snowed[] {
  const over = roofOver(shapes);
  return shapes.map(({ at, snowy }) => {
    const all = Array.from({ length: at.length / 9 }, (_, i) => i);
    if (!snowy) return { bare: all, snow: null };
    const [bare, up] = [[] as number[], [] as number[]];
    for (const i of all) (upOf(at, i) >= STAYS && !over(at, i) ? up : bare).push(i);
    const out: number[] = [];
    if (up.length) for (const patch of patchesOf(at, up)) if (!lay(patch, out)) bare.push(...patch.which);
    return { bare: bare.sort((a, b) => a - b), snow: out.length ? Float32Array.from(out) : null };
  });
}

/** how much a triangle's normal points up: 1 is level */
function upOf(at: ArrayLike<number>, i: number) {
  const n = normalOf(at, i);
  const long = Math.hypot(...n);
  return long > 1e-9 ? n[1] / long : 0;
}
function normalOf(at: ArrayLike<number>, i: number): [number, number, number] {
  const k = i * 9;
  const [ax, ay, az] = [at[k + 3] - at[k], at[k + 4] - at[k + 1], at[k + 5] - at[k + 2]];
  const [bx, by, bz] = [at[k + 6] - at[k], at[k + 7] - at[k + 1], at[k + 8] - at[k + 2]];
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

/** where a triangle is asked whether something is over it, by the shares of its corners */
const SPOTS = [[1 / 3, 1 / 3, 1 / 3], [0.7, 0.15, 0.15], [0.15, 0.7, 0.15], [0.15, 0.15, 0.7]];

/** Says of any of their triangles whether it's under a roof: a chimney over part of it doesn't count. */
function roofOver(shapes: Lying[]) {
  const squares = new Map<string, [at: ArrayLike<number>, k: number][]>();
  for (const { at } of shapes)
    for (let k = 0; k < at.length; k += 9) {
      const [xs, zs] = [0, 2].map((c) => [at[k + c], at[k + 3 + c], at[k + 6 + c]].map((v) => Math.floor(v / SQUARE_M)));
      for (let i = Math.min(...xs); i <= Math.max(...xs); i++)
        for (let j = Math.min(...zs); j <= Math.max(...zs); j++) {
          const key = `${i} ${j}`;
          const had = squares.get(key);
          if (had) had.push([at, k]);
          else squares.set(key, [[at, k]]);
        }
    }
  const covered = (x: number, y: number, z: number) =>
    (squares.get(`${Math.floor(x / SQUARE_M)} ${Math.floor(z / SQUARE_M)}`) ?? []).some(([at, k]) => {
      const [x0, z0, x1, z1, x2, z2] = [at[k], at[k + 2], at[k + 3], at[k + 5], at[k + 6], at[k + 8]];
      const whole = (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0);
      if (Math.abs(whole) < 1e-9) return false;
      const u = ((x - x0) * (z2 - z0) - (x2 - x0) * (z - z0)) / whole;
      const v = ((x1 - x0) * (z - z0) - (x - x0) * (z1 - z0)) / whole;
      return u >= 0 && v >= 0 && u + v <= 1 && at[k + 1] * (1 - u - v) + at[k + 4] * u + at[k + 7] * v > y + OVER_M;
    });
  return (at: ArrayLike<number>, i: number) => {
    const point = (shares: number[], c: number) => shares.reduce((sum, s, n) => sum + s * at[i * 9 + n * 3 + c], 0);
    return SPOTS.filter((s) => covered(point(s, 0), point(s, 1), point(s, 2))).length > 2;
  };
}

/** Triangles that hang together: which they are, their corners, and the edges round them, going round with the snow to the left. */
interface Patch {
  which: number[];
  /** three corners for each, by number */
  of: number[][];
  corners: number[][];
  /** the way each corner faces, all its triangles taken together */
  facing: Map<number, number[]>;
  edges: [number, number][];
}

function patchesOf(at: ArrayLike<number>, up: number[]): Patch[] {
  const known = new Map<string, number>();
  const corners: number[][] = [];
  const of = up.map((i) =>
    [0, 1, 2].map((n) => {
      const p = [0, 1, 2].map((c) => at[i * 9 + n * 3 + c]);
      const key = p.map((v) => Math.round(v / SAME_M)).join();
      let corner = known.get(key);
      if (corner === undefined) known.set(key, (corner = corners.push(p) - 1));
      return corner;
    }),
  );
  const byEdge = new Map<string, number>();
  of.forEach((t, k) => t.forEach((a, n) => byEdge.set(`${a} ${t[(n + 1) % 3]}`, k)));
  const [patches, seen] = [[] as Patch[], new Set<number>()];
  for (let k = 0; k < of.length; k++) {
    if (seen.has(k)) continue;
    seen.add(k);
    const patch: Patch = { which: [], of: [], corners, facing: new Map(), edges: [] };
    for (const next = [k]; next.length; ) {
      const j = next.pop()!;
      const t = of[j];
      patch.which.push(up[j]);
      patch.of.push(t);
      const n = normalOf(at, up[j]);
      t.forEach((a, i) => {
        const had = patch.facing.get(a) ?? [0, 0, 0];
        patch.facing.set(a, had.map((v, c) => v + n[c]));
        const b = t[(i + 1) % 3];
        const beside = byEdge.get(`${b} ${a}`);
        if (beside === undefined) patch.edges.push([a, b]);
        else if (!seen.has(beside)) {
          seen.add(beside);
          next.push(beside);
        }
      });
    }
    patches.push(patch);
  }
  return patches;
}

/** Add the snow on a patch to `out`, unless that's too narrow for any. */
function lay({ of, corners, facing, edges }: Patch, out: number[]) {
  const area = of.reduce((sum, [a, b, c]) => {
    const [p, q, r] = [corners[a], corners[b], corners[c]];
    const [u, v] = [q.map((x, i) => x - p[i]), r.map((x, i) => x - p[i])];
    return sum + Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }, 0);
  const round = edges.reduce((sum, [a, b]) => sum + Math.hypot(...corners[a].map((v, i) => v - corners[b][i])), 0);
  const wide = (2 * area) / round;
  if (wide < LEAST_M) return false;
  const deep = Math.min(DEEP_M, wide * OF_WIDTH);
  // which way is in, at each corner on the edge: square to both edges that meet there
  const ways = new Map<number, number[][]>();
  for (const [a, b] of edges) {
    const [dx, dz] = [corners[b][0] - corners[a][0], corners[b][2] - corners[a][2]];
    const long = Math.hypot(dx, dz) || 1;
    for (const c of [a, b]) ways.set(c, [...(ways.get(c) ?? []), [dz / long, -dx / long]]);
  }
  const inward = (c: number) => {
    const all = ways.get(c);
    if (!all) return [0, 0];
    const [x, z] = [0, 1].map((i) => all.reduce((sum, w) => sum + w[i], 0));
    const by = Math.max(0.5, 1 + all[0][0] * all.at(-1)![0] + all[0][1] * all.at(-1)![1]);
    return all.length === 2 ? [x / by, z / by] : [0, 0];
  };
  /** a corner's place, moved in by so much along the slope, and up */
  const moved = (c: number, by: number, up: number) => {
    const [p, n, w] = [corners[c], facing.get(c)!, inward(c)];
    return [p[0] + w[0] * by, p[1] + up - ((n[0] * w[0] + n[2] * w[1]) * by) / n[1], p[2] + w[1] * by];
  };
  const tops = new Map<number, number[]>();
  const top = (c: number) => {
    let p = tops.get(c);
    if (!p) {
      const [x, , z] = corners[c];
      const own = deep * (1 + UNEVEN * Math.sin(x * 5.1 + z * 3.7) * Math.cos(z * 4.3 - x * 2.9));
      tops.set(c, (p = moved(c, deep * TOP_IN, own)));
    }
    return p;
  };
  const foot = (c: number) => moved(c, -deep * FOOT_OUT, -deep * FOOT_DOWN);
  for (const [a, b, c] of of) out.push(...top(a), ...top(b), ...top(c));
  for (const [a, b] of edges) out.push(...foot(a), ...foot(b), ...top(b), ...foot(a), ...top(b), ...top(a));
  return true;
}
