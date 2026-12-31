/**
 * A coarse grid over the whole map: how far each spot of it is from the nearest road, how high the roads round it lie, all of
 * them, the nearest counting most, and how much of it is each land's. Whatever is far from the roads goes by it, so that the
 * middle of a loop doesn't jump between a summit on one side and a valley on the other.
 */
import type { LandId, Route } from '../game/routes';
import type { Steps } from './steps';

/** from one spot to the next (m) */
export const COARSE = 40;
/** it looks at the roads this often for distances, and this often for the blend of their heights (m) */
const ROAD_M = 10;
const BLEND_M = 50;
/** the distance is right to within a cell's diagonal and the gap between the points it looks at (m) */
export const SLACK_M = COARSE * Math.SQRT2 + ROAD_M;
/** so many of those points in a row count as one from this many times as far as they reach */
const STRETCH = 6;
const STRETCH_FAR = 8;
/** how far past the loop the ground is modeled, before it flattens into the plain */
export const MARGIN_M = 1300;

/** the lands in the order their shares of the ground are kept in */
export const LANDS: LandId[] = ['lake', 'emberwood', 'valley', 'rolling', 'jade'];
/** a picture has room for this many of their shares: the last land has what's left */
const IN_PICTURE = 4;

export class Coarse {
  /** the points of all the roads, one road after another, and where each road's begin */
  readonly xs: Float32Array;
  readonly ys: Float32Array;
  readonly zs: Float32Array;
  readonly starts: number[] = [];
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  private wide: number;
  private tall: number;
  private dists: Float32Array;
  private heights: Float32Array;
  /** where there are several lands */
  private shares: Float32Array | null = null;

  private constructor(private roads: Route[]) {
    const joined = (of: 'xs' | 'ys' | 'zs') => {
      if (roads.length === 1) return roads[0][of];
      const all = new Float32Array(roads.reduce((n, r) => n + r[of].length, 0));
      let at = 0;
      for (const r of roads) {
        all.set(r[of], at);
        at += r[of].length;
      }
      return all;
    };
    const [xs, ys, zs] = [joined('xs'), joined('ys'), joined('zs')];
    [this.xs, this.ys, this.zs] = [xs, ys, zs];
    let from = 0;
    for (const r of roads) {
      this.starts.push(from);
      from += r.xs.length;
    }
    this.starts.push(from);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < xs.length; i++) {
      minX = Math.min(minX, xs[i]);
      maxX = Math.max(maxX, xs[i]);
      minZ = Math.min(minZ, zs[i]);
      maxZ = Math.max(maxZ, zs[i]);
    }
    this.minX = minX - MARGIN_M;
    this.maxX = maxX + MARGIN_M;
    this.minZ = minZ - MARGIN_M;
    this.maxZ = maxZ + MARGIN_M;
    this.wide = Math.ceil((this.maxX - this.minX) / COARSE) + 1;
    this.tall = Math.ceil((this.maxZ - this.minZ) / COARSE) + 1;
    this.dists = new Float32Array(this.wide * this.tall);
    this.heights = new Float32Array(this.wide * this.tall);
    if (roads.length > 1) this.shares = new Float32Array(this.wide * this.tall * LANDS.length);
  }

  /** The one for these roads, a row at a time. */
  static *of(roads: Route[]): Steps<Coarse> {
    const all = new Coarse(roads);
    const { xs, ys, zs, starts } = all;
    const [{ stepM }] = roads;
    const every = Math.round(ROAD_M / stepM);
    const blendEvery = Math.round(BLEND_M / stepM);
    // where each road is every so often, x, z and height, side by side: every spot asks about all of them
    const blend = roads.map((_, r) => {
      const at: number[] = [];
      for (let k = starts[r]; k < starts[r + 1]; k += blendEvery) at.push(xs[k], zs[k], ys[k]);
      return Float64Array.from(at);
    });
    // and in stretches, each with its middle, from how far off it may as well be all in one place (squared), and how many points it has
    const stretches = blend.map((at) => {
      const all: number[] = [];
      for (let k = 0; k < at.length; k += STRETCH * 3) {
        const n = Math.min(STRETCH, (at.length - k) / 3);
        const mid = [0, 1, 2].map((c) => Array.from({ length: n }, (_, i) => at[k + i * 3 + c]).reduce((a, b) => a + b, 0) / n);
        const reach = Math.max(...Array.from({ length: n }, (_, i) => Math.hypot(at[k + i * 3] - mid[0], at[k + i * 3 + 1] - mid[1])));
        all.push(...mid, (reach * STRETCH_FAR) ** 2, n);
      }
      return Float64Array.from(all);
    });
    const lands = roads.map((r) => LANDS.indexOf(r.land));
    const boxes = roads.map((r) => [Math.min(...r.xs), Math.max(...r.xs), Math.min(...r.zs), Math.max(...r.zs)]);
    for (let j = 0; j < all.tall; j++) {
      all.row(j, { every, blend, stretches, lands, boxes });
      yield;
    }
    return all;
  }

  /** (Safari's JavaScript engine compiles a loop well only once the function it's in has run a few times.) */
  private row(j: number, { every, blend, stretches, lands, boxes }: { every: number; blend: Float64Array[]; stretches: Float64Array[]; lands: number[]; boxes: number[][] }) {
    const { xs, zs, starts, roads, wide, dists, heights, shares } = this;
    const [{ stepM }] = roads;
    for (let i = 0; i < wide; i++) {
      const x = this.minX + i * COARSE;
      const z = this.minZ + j * COARSE;
      // a step along the grid can't change it by more than the step's length
      let best = i ? dists[j * wide + i - 1] + COARSE + 0.01 : Infinity;
      let wSum = 0;
      let ySum = 0;
      for (let r = 0; r < roads.length; r++) {
        const k1 = starts[r + 1];
        const [x0, x1, z0, z1] = boxes[r];
        const [ox, oz] = [Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)];
        // none of it may be any nearer
        for (let k = ox * ox + oz * oz < best * best ? starts[r] : k1; k < k1; ) {
          const d = Math.sqrt((xs[k] - x) ** 2 + (zs[k] - z) ** 2);
          if (d < best) best = d;
          // the road can't come nearer than `best` before it has covered the difference: skip that far along it
          k += every * Math.max(1, Math.floor((d - best) / (every * stepM * 1.02)));
        }
        const before = wSum;
        const at = blend[r];
        const parts = stretches[r];
        for (let p = 0; p < parts.length; p += 5) {
          const ex = parts[p] - x;
          const ez = parts[p + 1] - z;
          const e2 = ex * ex + ez * ez;
          if (e2 > parts[p + 3]) {
            const w = parts[p + 4] / ((e2 + 2500) * Math.sqrt(e2 + 2500));
            wSum += w;
            ySum += w * parts[p + 2];
            continue;
          }
          const from = (p / 5) * STRETCH * 3;
          for (let k = from; k < Math.min(at.length, from + STRETCH * 3); k += 3) {
            const dx = at[k] - x;
            const dz = at[k + 1] - z;
            const d2 = dx * dx + dz * dz + 2500;
            const w = 1 / (d2 * Math.sqrt(d2));
            wSum += w;
            ySum += w * at[k + 2];
          }
        }
        if (shares) shares[(j * wide + i) * LANDS.length + lands[r]] += wSum - before;
      }
      if (shares) for (let l = 0; l < LANDS.length; l++) shares[(j * wide + i) * LANDS.length + l] /= wSum;
      dists[j * wide + i] = best;
      heights[j * wide + i] = ySum / wSum;
    }
  }

  private between(field: Float32Array, x: number, z: number) {
    const { wide, tall } = this;
    const fx = Math.min(wide - 1.001, Math.max(0, (x - this.minX) / COARSE));
    const fz = Math.min(tall - 1.001, Math.max(0, (z - this.minZ) / COARSE));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const a = field[j * wide + i];
    const b = field[j * wide + i + 1];
    const c = field[(j + 1) * wide + i];
    const d = field[(j + 1) * wide + i + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  }
  /** how far off the nearest road is (m) */
  dist(x: number, z: number) {
    return this.between(this.dists, x, z);
  }
  /** how high the roads round there are (m) */
  height(x: number, z: number) {
    return this.between(this.heights, x, z);
  }

  /** How much of the ground is each of the LANDS', 1 in all, or null if there's only one. */
  sharesAt(x: number, z: number): number[] | null {
    const { shares: f, wide, tall } = this;
    if (!f) return null;
    const n = LANDS.length;
    const fx = Math.min(wide - 1.001, Math.max(0, (x - this.minX) / COARSE));
    const fz = Math.min(tall - 1.001, Math.max(0, (z - this.minZ) / COARSE));
    const [i, j] = [Math.floor(fx), Math.floor(fz)];
    const [tx, tz] = [fx - i, fz - j];
    const k = (j * wide + i) * n;
    const below = k + wide * n;
    return LANDS.map((_, l) => (f[k + l] * (1 - tx) + f[k + n + l] * tx) * (1 - tz) + (f[below + l] * (1 - tx) + f[below + n + l] * tx) * tz);
  }

  /** The same everywhere, as a picture with a byte for each land's share, but for the last one's, and the ground it lies over: where it begins, and how far it goes (m). */
  sharesPicture() {
    const { shares, wide, tall } = this;
    const spots = wide * tall;
    const data = new Uint8Array(spots * IN_PICTURE);
    for (let k = 0; k < spots; k++) for (let l = 0; l < IN_PICTURE; l++) data[k * IN_PICTURE + l] = Math.round(shares![k * LANDS.length + l] * 255);
    return { data, wide, tall, from: [this.minX - COARSE / 2, this.minZ - COARSE / 2] as [number, number], size: [wide * COARSE, tall * COARSE] as [number, number] };
  }
}
