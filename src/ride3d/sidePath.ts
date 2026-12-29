/**
 * A line that runs beside the road, now on one side and now on the other: Hollowbrook's railway (rail.ts) and Willow
 * Valley's river (river.ts). It's laid out by distance along the road, then measured along itself.
 *
 * No three.js here: the map on the ride screen draws these too, and the placement can be tested.
 */
import { routeAt, type Route } from '../game/routes';

/** a point of the line every this many meters */
const STEP_M = 4;
/** spatial hash cell (m): the nearest point is looked for this far away */
const CELL = 280;
/** look at every Nth point first, then all of those round the best */
const COARSE = 6;

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export interface PathPoint {
  x: number;
  y: number;
  z: number;
  /** unit direction of the line on the ground, in the direction riders go */
  dx: number;
  dz: number;
}

/** Which side of the road a line is on at distance d (1 right, -1 left), swinging over `swingM` at each crossing. */
export function sideOf(def: { side: 1 | -1; crossings: number[] }, d: number, swingM: number) {
  let l: number = def.side;
  for (const c of def.crossings) l *= 1 - 2 * smooth((d - c) / swingM + 0.5);
  return l;
}

export interface PathShape {
  /** where it starts and ends, by distance along the road; the start may be before the start line (negative) */
  fromD: number;
  toD: number;
  /** how far right of the road it is beside distance d (m) */
  lateral: (d: number) => number;
  height: (d: number) => number;
}

export class SidePath {
  readonly lengthM: number;
  private xs: number[] = [];
  private ys: number[] = [];
  private zs: number[] = [];
  /** the distance along the road beside each point */
  private ds: number[] = [];
  private hash = new Map<number, number[]>();
  /** the points in a cell and the ones around it, worked out when first asked for */
  private around = new Map<number, number[]>();
  /** the last answer of nearest(): the ground asks about the same spot several times over */
  private last: { x: number; z: number; near: ReturnType<SidePath['nearest']> } = { x: NaN, z: NaN, near: null };

  constructor(
    /** the road it's laid out beside */
    readonly route: Route,
    shape: PathShape,
  ) {
    // trace it finely by distance along the road, then lay the points out evenly
    const fine: { x: number; z: number; d: number; s: number }[] = [];
    let s = 0;
    for (let d = shape.fromD; d <= shape.toD; d += 1) {
      const p = routeAt(route, d);
      const l = shape.lateral(d);
      const q = { x: p.x - p.dz * l, z: p.z + p.dx * l, d, s: 0 };
      const last = fine[fine.length - 1];
      if (last) s += Math.hypot(q.x - last.x, q.z - last.z);
      q.s = s;
      fine.push(q);
    }
    const n = Math.floor(s / STEP_M);
    this.lengthM = n * STEP_M;
    let j = 0;
    for (let i = 0; i <= n; i++) {
      while (j < fine.length - 2 && fine[j + 1].s < i * STEP_M) j++;
      const [a, b] = [fine[j], fine[j + 1]];
      const t = (i * STEP_M - a.s) / (b.s - a.s);
      const [x, z] = [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t];
      this.xs.push(x);
      this.zs.push(z);
      const d = a.d + (b.d - a.d) * t;
      this.ys.push(shape.height(d));
      this.ds.push(d);
      if (i % COARSE && i !== n) continue;
      const key = this.key(Math.floor(x / CELL), Math.floor(z / CELL));
      const list = this.hash.get(key);
      if (list) list.push(i);
      else this.hash.set(key, [i]);
    }
  }

  private key(i: number, j: number) {
    return (i + 5000) * 10007 + j + 5000;
  }

  /** The line's own point beside distance d along the road. */
  sAt(d: number) {
    let [lo, hi] = [0, this.ds.length - 1];
    if (d <= this.ds[0]) return 0;
    if (d >= this.ds[hi]) return this.lengthM;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.ds[mid] <= d) lo = mid;
      else hi = mid;
    }
    return (lo + (d - this.ds[lo]) / (this.ds[hi] - this.ds[lo])) * STEP_M;
  }

  /** The distance along the road beside a point of the line; before the start line it's negative. */
  dAt(s: number) {
    const f = Math.min(this.ds.length - 1.001, Math.max(0, s / STEP_M));
    const i = Math.floor(f);
    return this.ds[i] + (this.ds[i + 1] - this.ds[i]) * (f - i);
  }

  /** The point `s` meters along the line. */
  at(s: number): PathPoint {
    const last = this.xs.length - 1;
    const f = Math.min(last - 1e-6, Math.max(0, s / STEP_M));
    const i = Math.floor(f);
    const t = f - i;
    // the direction eases from one piece to the next, so nothing jerks round the bends
    const dir = (a: number[], k: number) => a[Math.min(last, k + 1)] - a[Math.max(0, k - 1)];
    const dx = dir(this.xs, i) * (1 - t) + dir(this.xs, i + 1) * t;
    const dz = dir(this.zs, i) * (1 - t) + dir(this.zs, i + 1) * t;
    const len = Math.hypot(dx, dz);
    const lerp = (a: number[]) => a[i] + (a[i + 1] - a[i]) * t;
    return { x: lerp(this.xs), y: lerp(this.ys), z: lerp(this.zs), dx: dx / len, dz: dz / len };
  }

  /** The nearest point of the line, if it's within CELL meters. */
  nearest(x: number, z: number): { dist: number; s: number; y: number } | null {
    const { last } = this;
    if (last.x !== x || last.z !== z) {
      last.near = this.findNearest(x, z);
      last.x = x;
      last.z = z;
    }
    return last.near;
  }

  private pointsAround(x: number, z: number) {
    const [cx, cz] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    const key = this.key(cx, cz);
    let list = this.around.get(key);
    if (!list) {
      list = [];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) list.push(...(this.hash.get(this.key(cx + i, cz + j)) ?? []));
      this.around.set(key, list);
    }
    return list;
  }

  private findNearest(x: number, z: number) {
    let best = Infinity;
    let bi = -1;
    const look = (k: number) => {
      const d2 = (this.xs[k] - x) ** 2 + (this.zs[k] - z) ** 2;
      if (d2 < best) {
        best = d2;
        bi = k;
      }
    };
    for (const k of this.pointsAround(x, z)) look(k);
    if (bi < 0) return null;
    for (let k = Math.max(0, bi - COARSE), to = Math.min(this.xs.length - 1, bi + COARSE); k <= to; k++) look(k);
    if (best > CELL * CELL) return null;
    // refine between the nearest point and its neighbors
    let [dist, f] = [Math.sqrt(best), bi];
    for (const nb of [bi - 1, bi + 1]) {
      if (nb < 0 || nb >= this.xs.length) continue;
      const [bx, bz] = [this.xs[nb] - this.xs[bi], this.zs[nb] - this.zs[bi]];
      const t = Math.min(1, Math.max(0, ((x - this.xs[bi]) * bx + (z - this.zs[bi]) * bz) / (bx * bx + bz * bz || 1)));
      const d = Math.hypot(x - this.xs[bi] - bx * t, z - this.zs[bi] - bz * t);
      if (d < dist) [dist, f] = [d, bi + (nb - bi) * t];
    }
    const i = Math.min(this.ys.length - 2, Math.floor(f));
    return { dist, s: f * STEP_M, y: this.ys[i] + (this.ys[i + 1] - this.ys[i]) * (f - i) };
  }
}

/** Beside a line at s, `out` meters from its middle on the `side` given, and the turn (`ry`) that looks straight back across it. */
export function across(line: { at: (s: number) => { x: number; y: number; z: number; dx: number; dz: number } }, s: number, side: 1 | -1, out: number) {
  const p = line.at(s);
  return { x: p.x - p.dz * side * out, y: p.y, z: p.z + p.dx * side * out, ry: Math.atan2(p.dz * side, -p.dx * side) };
}
