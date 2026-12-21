/**
 * Hollowbrook's railway: where the line runs. It keeps beside the road for most of the lap, crossing over it on a
 * bridge in three of the dips, and goes through Thornback Hill in a tunnel, coming out again just before the start line.
 *
 * No three.js here: the map on the ride screen draws the line too, and the placement can be tested. railway.ts builds
 * it, trainRun.ts runs the train.
 */
import { lapPos, routeAt, type Route, type RouteId } from '../game/routes';

interface RailDef {
  /** the tunnel mouths, by distance along the loop; the first is before the start line */
  fromD: number;
  toD: number;
  /** where it crosses over the road */
  crossings: number[];
  /** the side it starts on: +1 right of the road, -1 left */
  side: 1 | -1;
}

const RAILS: Partial<Record<RouteId, RailDef>> = {
  rolling: { fromD: -380, toD: 11_080, crossings: [3340, 6690, 10_060], side: 1 },
};

/** how far the line keeps from the road (m): behind the small landmarks and in front of the big ones */
export const RAIL_OFF_M = 55;
/** it swings across the road over this distance (m) */
const SWING_M = 240;
/** how far out the tunnels are, up on the hillside, and how long the line takes to get there (m) */
const TUNNEL_OFF_M = 88;
const TUNNEL_SWING_M = 330;
/** the rails' height over the road where they cross it (m) */
export const BRIDGE_M = 7.4;
/** the line irons out the road's ups and downs over this distance either way (m) */
const LEVEL_M = 280;
/** and rides a little higher, so the train shows over the ground beside the road (m) */
const LIFT_M = 1.6;
/** it climbs to each bridge, and comes back down, over this distance (m) */
const RAMP_M = 340;
/** the line carries on this far into each tunnel (m) */
export const TUNNEL_M = 70;
/** a point of the line every this many metres */
const STEP_M = 4;
/** spatial hash cell (m): the nearest point is looked for this far away */
const CELL = 280;

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export interface RailPoint {
  x: number;
  y: number;
  z: number;
  /** unit direction of the line on the ground, in the direction riders go */
  dx: number;
  dz: number;
}

export class Rail {
  readonly lengthM: number;
  /** the tunnel mouths, by distance along the line: the open line is between them */
  readonly mouths: [number, number];
  /** where it crosses the road, by distance along the road (d) and the line (s) */
  readonly crossings: { d: number; s: number }[];
  private xs: number[] = [];
  private ys: number[] = [];
  private zs: number[] = [];
  /** the distance along the road beside each point; before the start line it's negative */
  private ds: number[] = [];
  private hash = new Map<string, number[]>();

  constructor(
    private route: Route,
    private def: RailDef,
  ) {
    // trace it finely by distance along the road, then lay the points out evenly
    const fine: { x: number; y: number; z: number; d: number; s: number }[] = [];
    let s = 0;
    for (let d = def.fromD - TUNNEL_M; d <= def.toD + TUNNEL_M; d += 1) {
      const p = routeAt(route, d);
      const l = this.lateral(d);
      const q = { x: p.x - p.dz * l, z: p.z + p.dx * l, y: this.height(d), d, s: 0 };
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
      this.ys.push(a.y + (b.y - a.y) * t);
      this.ds.push(a.d + (b.d - a.d) * t);
      const key = this.key(Math.floor(x / CELL), Math.floor(z / CELL));
      const list = this.hash.get(key);
      if (list) list.push(i);
      else this.hash.set(key, [i]);
    }
    this.mouths = [this.sAt(def.fromD), this.sAt(def.toD)];
    this.crossings = def.crossings.map((d) => ({ d, s: this.sAt(d) }));
  }

  private key(i: number, j: number) {
    return `${i},${j}`;
  }

  /** which side of the road it's on beside distance d: 1 right, -1 left, in between while it swings across */
  sideAt(d: number, swingM = SWING_M) {
    let l: number = this.def.side;
    for (const c of this.def.crossings) l *= 1 - 2 * smooth((d - c) / swingM + 0.5);
    return l;
  }

  /** how far right of the road it is, beside distance d (m) */
  lateral(d: number) {
    const { fromD, toD } = this.def;
    const out = Math.max(smooth((fromD + TUNNEL_SWING_M - d) / TUNNEL_SWING_M), smooth((d - toD + TUNNEL_SWING_M) / TUNNEL_SWING_M));
    return this.sideAt(d) * (RAIL_OFF_M + (TUNNEL_OFF_M - RAIL_OFF_M) * out);
  }

  private height(d: number) {
    const level = (at: number) => {
      let sum = 0;
      for (let i = -15; i <= 15; i++) sum += routeAt(this.route, at + (i / 15) * LEVEL_M).y;
      return sum / 31 + LIFT_M;
    };
    let y = level(d);
    for (const c of this.def.crossings) {
      const near = 1 - Math.abs(d - c) / RAMP_M;
      if (near > 0) y += (routeAt(this.route, c).y + BRIDGE_M - level(c)) * smooth(near);
    }
    return y;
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

  /** The same as sAt for a rider anywhere on the loop, any lap: null where the line is in its tunnel. */
  beside(d: number): number | null {
    const at = lapPos(this.route, d);
    const s = this.sAt(at > this.def.toD + TUNNEL_M ? at - this.route.lengthM : at);
    return s > 0 && s < this.lengthM ? s : null;
  }

  /** The point `s` metres along the line. */
  at(s: number): RailPoint {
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

  /** The nearest point of the line, if it's within CELL metres. */
  nearest(x: number, z: number): { dist: number; s: number; y: number } | null {
    const [cx, cz] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    let best = CELL * CELL;
    let bi = -1;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++)
        for (const k of this.hash.get(this.key(cx + i, cz + j)) ?? []) {
          const d2 = (this.xs[k] - x) ** 2 + (this.zs[k] - z) ** 2;
          if (d2 < best) {
            best = d2;
            bi = k;
          }
        }
    return bi < 0 ? null : { dist: Math.sqrt(best), s: bi * STEP_M, y: this.ys[bi] };
  }
}

const cache = new Map<RouteId, Rail | null>();
/** The route's railway, if it has one. Cached: it never changes. */
export function railFor(route: Route): Rail | null {
  let r = cache.get(route.id);
  if (r === undefined) {
    const def = RAILS[route.id];
    cache.set(route.id, (r = def ? new Rail(route, def) : null));
  }
  return r;
}

/** Where the train's engine is along the line now, for the map; the 3D scene keeps it up to date. */
export const trainNow: { s: number | null } = { s: null };
