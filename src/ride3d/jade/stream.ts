/**
 * Jadewater's river before it gets to the road: down the side of the mountain, out of sight at first behind its brow, in
 * pools with a cascade below each. land.ts digs its valley, torrent.ts draws it, and it's on the world's map.
 *
 * No three.js here, so the ground can be tested.
 */
import { smooth } from '../../game/ease';
import type { RoutePoint } from '../../game/routes';
import type { Water } from '../river';

/** Where it goes, from its source: along the road from the bridge and right of it, half its width there, and how far above the pond (m). */
const COURSE: [along: number, out: number, half: number, up: number][] = [
  [211, -754, 2.5, 101],
  [209, -669, 3.5, 97],
  [206, -594, 4, 92],
  [183, -522, 4.5, 77],
  [147, -452, 5, 58],
  [99, -377, 5.5, 46],
  [41, -314, 6, 36],
  [-5, -240, 6.5, 23],
  [-36, -172, 7.5, 7],
  [-46, -112, 9, 0],
];
/** it's made of points this far apart (m) */
const STEP_M = 6;
/** about so far from one cascade to the next (m), and the share of its fall that's left for the pools between them */
const CASCADE_M = 46;
const POOLED = 0.12;
/** a cascade begins this far along from one to the next, and is this long, as shares of that */
const [FALLS_FROM, FALLS_LONG] = [0.55, 0.3];

const BED_M = 1.3;
const BANK_TOP_M = 0.6;
const BANK_SLOPE = 0.4;
/** its valley's sides run out into the slope over this far, and this much further for each meter that's cut (m) */
const EASE_M = 12;
/** its cascades show in the banks up to so far from the water, and less and less over so much further (m) */
const SIDES_M = [5, 15];
const EASE_PER_M = 2.6;
/** there's no water further off than this, nor is the ground any different (m) */
const FAR_M = 60;

/** the water at a spot, and how high it would be there if it fell evenly */
export interface StreamWater extends Water {
  even: number;
}

export interface StreamPoint {
  x: number;
  y: number;
  z: number;
  /** how high it would be there if it fell evenly */
  even: number;
  /** half its width */
  half: number;
  /** how far from the source */
  s: number;
  /** which way it runs, and how steeply it falls (m per m) */
  dx: number;
  dz: number;
  steep: number;
}

/** a smooth line through four values, at t of the way from the second to the third */
const through = (a: number, b: number, c: number, d: number, t: number) => b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));

export class Stream {
  readonly points: StreamPoint[] = [];
  readonly lengthM: number;
  readonly box: { x0: number; x1: number; z0: number; z1: number };
  /** how far it is from one point to the next at the most, and how far the water of a piece between two may be from the first of them (m), with a hair to spare */
  private apart: number;
  private reach: number;

  /** `bridge` is where the road goes over the river, and `level` the height of the pond */
  constructor(bridge: RoutePoint, level: number) {
    const at = (i: number, k: number) => COURSE[Math.min(COURSE.length - 1, Math.max(0, i))][k];
    const laid: [number, number, number, number][] = [];
    for (let i = 0; i < COURSE.length - 1; i++) {
      const n = Math.round(Math.hypot(at(i + 1, 0) - at(i, 0), at(i + 1, 1) - at(i, 1)) / STEP_M);
      for (let k = i ? 1 : 0; k <= n; k++) {
        const t = k / n;
        const [along, out] = [0, 1].map((of) => through(at(i - 1, of), at(i, of), at(i + 1, of), at(i + 2, of), t));
        const [half, up] = [2, 3].map((of) => at(i, of) + (at(i + 1, of) - at(i, of)) * t);
        laid.push([bridge.x + bridge.dx * along - bridge.dz * out, bridge.z + bridge.dz * along + bridge.dx * out, half, level + up]);
      }
    }
    const far = laid.reduce<number[]>((all, [x, z], i) => [...all, i ? all[i - 1] + Math.hypot(x - laid[i - 1][0], z - laid[i - 1][1]) : 0], []);
    this.lengthM = far[far.length - 1];
    /** how high it would be at s if it fell evenly */
    const even = (s: number) => {
      let i = 0;
      while (i < laid.length - 2 && far[i + 1] < s) i++;
      return laid[i][3] + (laid[i + 1][3] - laid[i][3]) * Math.min(1, (s - far[i]) / (far[i + 1] - far[i]));
    };
    const falls = Math.round(this.lengthM / CASCADE_M);
    const each = this.lengthM / falls;
    const height = (s: number) => {
      const n = Math.min(falls - 1, Math.floor(s / each));
      const t = s / each - n;
      const top = even(n * each);
      return top + (even((n + 1) * each) - top) * (POOLED * t + (1 - POOLED) * smooth((t - FALLS_FROM) / FALLS_LONG));
    };
    laid.forEach(([x, z, half], i) => {
      const [a, b] = [laid[Math.max(0, i - 1)], laid[Math.min(laid.length - 1, i + 1)]];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const s = far[i];
      this.points.push({ x, z, y: height(s), even: even(s), half, s, dx: (b[0] - a[0]) / long, dz: (b[1] - a[1]) / long, steep: (height(Math.max(0, s - 2)) - height(Math.min(this.lengthM, s + 2))) / 4 });
    });
    this.apart = Math.max(...far.map((s, i) => (i ? s - far[i - 1] : 0))) + 0.001;
    this.reach = this.apart + Math.max(...laid.map(([, , half]) => half));
    const [xs, zs] = [laid.map((p) => p[0]), laid.map((p) => p[1])];
    this.box = { x0: Math.min(...xs) - FAR_M, x1: Math.max(...xs) + FAR_M, z0: Math.min(...zs) - FAR_M, z1: Math.max(...zs) + FAR_M };
  }

  /** The nearest of it: null far from any. */
  water(x: number, z: number): StreamWater | null {
    const { x0, x1, z0, z1 } = this.box;
    if (x < x0 || x > x1 || z < z0 || z > z1) return null;
    let [edge, level, even] = [FAR_M, 0, 0];
    for (let i = 1; i < this.points.length; i++) {
      const [a, b] = [this.points[i - 1], this.points[i]];
      // so much too far off to be any nearer: nor are the next pieces, before they've covered that
      const over = Math.hypot(x - a.x, z - a.z) - this.reach - edge;
      if (over > 0) {
        i += Math.floor(over / this.apart);
        continue;
      }
      const [ex, ez] = [b.x - a.x, b.z - a.z];
      const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez)));
      const off = Math.hypot(x - a.x - ex * t, z - a.z - ez * t) - a.half - (b.half - a.half) * t;
      if (off < edge) [edge, level, even] = [off, a.y + (b.y - a.y) * t, a.even + (b.even - a.even) * t];
    }
    return edge < FAR_M ? { edge, level, even, steep: true } : null;
  }

  /** The height of the ground near it, where without it that would be `h`: its bed, and the valley it has cut. */
  ground({ edge, level, even }: StreamWater, h: number) {
    // the cascades are steps in its bed, not in the valley's sides
    const bank = level + (even - level) * smooth((edge - SIDES_M[0]) / SIDES_M[1]) + Math.min(BANK_TOP_M, Math.max(-BED_M, edge * BANK_SLOPE));
    if (edge <= 0) return bank;
    const ease = h > bank ? EASE_M + (h - bank) * EASE_PER_M : EASE_M;
    return bank + (h - bank) * smooth((edge - 2) / Math.min(ease, FAR_M - 3));
  }
}
