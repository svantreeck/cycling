/**
 * How birds get about (birds.ts): ways through the air that end where they begin, how each kind beats its wings, and how
 * those that sit by the road fly up from it. Where a bird is follows from the time alone, so which way it goes, and how much
 * it leans into a bend, does too.
 */
import * as THREE from 'three/webgpu';
import type { BirdKind } from './birdShapes';
import { smooth } from './terrain';

type XZ = readonly [x: number, z: number];

/** A smooth way through the air, round and round: a curve by points about as far apart as each other. */
export class Loop {
  readonly lengthM: number;
  readonly n: number;
  readonly xs: Float64Array;
  readonly ys: Float64Array;
  readonly zs: Float64Array;
  /** its middle, and how far it gets from there (m) */
  readonly middle: XZ;
  readonly reach: number;

  /** `shape` goes round once while u goes from 0 to 1. */
  constructor(shape: (u: number) => XZ, everyM: number) {
    const FINE = 240;
    const fine = Array.from({ length: FINE + 1 }, (_, i) => shape((i % FINE) / FINE));
    const far = [0];
    for (let i = 1; i <= FINE; i++) far.push(far[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
    this.lengthM = far[FINE];
    const n = (this.n = Math.max(8, Math.round(this.lengthM / everyM)));
    [this.xs, this.ys, this.zs] = [0, 0, 0].map(() => new Float64Array(n)) as [Float64Array, Float64Array, Float64Array];
    let j = 0;
    for (let i = 0; i < n; i++) {
      const at = (i / n) * this.lengthM;
      while (far[j + 1] < at) j++;
      const u = (at - far[j]) / (far[j + 1] - far[j] || 1);
      this.xs[i] = fine[j][0] + (fine[j + 1][0] - fine[j][0]) * u;
      this.zs[i] = fine[j][1] + (fine[j + 1][1] - fine[j][1]) * u;
    }
    const mean = (a: Float64Array) => a.reduce((sum, v) => sum + v, 0) / n;
    this.middle = [mean(this.xs), mean(this.zs)];
    this.reach = Math.max(...Array.from(this.xs, (x, i) => Math.hypot(x - this.middle[0], this.zs[i] - this.middle[1])));
  }

  /**
   * Have it go so far `up` over the highest ground within `wide` of it (m). `level`: 0 it goes up and down with that as well
   * as a bird can, 1 it stays as high over the highest there is.
   */
  over(ground: (x: number, z: number) => number, up: number, { wide = 14, level = 0.5 } = {}) {
    const { n, xs, ys, zs } = this;
    const own = Array.from({ length: n }, (_, i) => {
      const j = (i + 1) % n;
      const between: XZ = [(xs[i] + xs[j]) / 2, (zs[i] + zs[j]) / 2];
      const l = Math.hypot(xs[j] - xs[i], zs[j] - zs[i]) || 1;
      const [ax, az] = [((zs[i] - zs[j]) / l) * wide, ((xs[j] - xs[i]) / l) * wide];
      return Math.max(ground(xs[i], zs[i]), ground(...between), ground(xs[i] + ax, zs[i] + az), ground(xs[i] - ax, zs[i] - az));
    });
    const most = Math.max(...own);
    // the curve goes by three points at a time: with the highest of them at each it's never lower than any
    for (let i = 0; i < n; i++) ys[i] = Math.max(own[(i + n - 1) % n], own[i], own[(i + 1) % n]) * (1 - level) + most * level + up;
    return this;
  }

  /** All of it so much higher (m). */
  raise(by: number) {
    for (let i = 0; i < this.n; i++) this.ys[i] += by;
    return this;
  }

  /** Where it is after `s` meters, and which way it goes there (not of length 1). */
  at(s: number, out: THREE.Vector3, way?: THREE.Vector3) {
    const { n, xs, ys, zs } = this;
    const f = (((s / this.lengthM) % 1) + 1) * n;
    const i = Math.floor(f);
    const t = f - i;
    const a = (i + n - 1) % n;
    const b = i % n;
    const c = (i + 1) % n;
    const d = (i + 2) % n;
    // a B-spline: however it bends, it does so evenly
    const o = 1 - t;
    const wa = (o * o * o) / 6;
    const wb = (3 * t * t * t - 6 * t * t + 4) / 6;
    const wc = (3 * o * o * o - 6 * o * o + 4) / 6;
    const wd = (t * t * t) / 6;
    out.set(xs[a] * wa + xs[b] * wb + xs[c] * wc + xs[d] * wd, ys[a] * wa + ys[b] * wb + ys[c] * wc + ys[d] * wd, zs[a] * wa + zs[b] * wb + zs[c] * wc + zs[d] * wd);
    if (way) {
      const ua = -o * o;
      const ub = 3 * t * t - 4 * t;
      const uc = 4 * o - 3 * o * o;
      const ud = t * t;
      way.set(xs[a] * ua + xs[b] * ub + xs[c] * uc + xs[d] * ud, ys[a] * ua + ys[b] * ub + ys[c] * uc + ys[d] * ud, zs[a] * ua + zs[b] * ub + zs[c] * uc + zs[d] * ud);
    }
    return out;
  }
}

/** Round and round (x, z), wandering in and out by a share of `r`: `seed` says how. */
export const round = (x: number, z: number, r: number, wavers = 0, seed = 0) => (u: number): XZ => {
  const a = u * 2 * Math.PI;
  const by = r * (1 + wavers * (0.6 * Math.sin(2 * a + seed) + 0.4 * Math.sin(3 * a + 2.3 * seed)));
  return [x + by * Math.cos(a), z + by * Math.sin(a)];
};

/** There and back: two straight stretches along (dx, dz), each this far to both sides of (x, z), with half a circle at either end. */
export const thereAndBack = (x: number, z: number, [dx, dz]: XZ, half: number, r: number) => {
  const bend = Math.PI * r;
  const all = 4 * half + 2 * bend;
  return (u: number): XZ => {
    const s = u * all;
    const put = (along: number, l: number): XZ => [x + dx * along - dz * l, z + dz * along + dx * l];
    if (s < 2 * half) return put(s - half, -r);
    if (s < 2 * half + bend) {
      const a = (s - 2 * half) / r;
      return put(half + r * Math.sin(a), -r * Math.cos(a));
    }
    if (s < 4 * half + bend) return put(half - (s - 2 * half - bend), r);
    const a = (s - 4 * half - bend) / r;
    return put(-half - r * Math.sin(a), r * Math.cos(a));
  };
};

/** An eight that lies along (dx, dz): so far to both ends, and so far to the sides. */
export const eight = (x: number, z: number, [dx, dz]: XZ, long: number, wide: number) => (u: number): XZ => {
  const a = u * 2 * Math.PI;
  const [along, l] = [long * Math.sin(a), wide * Math.sin(2 * a)];
  return [x + dx * along - dz * l, z + dz * along + dx * l];
};

/** How a kind of bird flies. */
interface Manner {
  /** beats of its wings a second */
  beats: number;
  /** how far up and down the inner part of a wing goes, about this angle, and how far the hand trails behind it (rad) */
  swing: number;
  about: number;
  hand: number;
  /** what it does with them when it isn't beating them: how far up the inner part is, and how far the hand is bent from there (rad) */
  holds: readonly [number, number];
  /** it glides for this share of the time, once in so many seconds */
  glides: number;
  every: number;
}
const MANNERS: Record<BirdKind, Manner> = {
  goose: { beats: 2.6, swing: 0.5, about: 0.1, hand: 0.42, holds: [0.08, -0.06], glides: 0, every: 10 },
  hawk: { beats: 2.2, swing: 0.5, about: 0.12, hand: 0.42, holds: [0.2, -0.13], glides: 0.88, every: 13 },
  crow: { beats: 3.1, swing: 0.62, about: 0.12, hand: 0.42, holds: [0.13, -0.1], glides: 0.25, every: 6 },
  swallow: { beats: 6, swing: 0.75, about: 0.1, hand: 0.35, holds: [0.02, -0.1], glides: 0.45, every: 1.7 },
  gull: { beats: 2.2, swing: 0.5, about: 0.16, hand: 0.5, holds: [0.3, -0.5], glides: 0.55, every: 7 },
  crane: { beats: 1.6, swing: 0.52, about: 0.12, hand: 0.5, holds: [0.1, -0.12], glides: 0.15, every: 12 },
  eagle: { beats: 1.8, swing: 0.48, about: 0.1, hand: 0.4, holds: [0.07, -0.03], glides: 0.88, every: 15 },
  pigeon: { beats: 5.2, swing: 0.85, about: 0.18, hand: 0.42, holds: [0.32, 0.08], glides: 0.12, every: 5 },
};

/** how it holds its wings: how far up each part is, and how far up its body goes against them, as a share of their length */
export interface Beat {
  inner: number;
  outer: number;
  lift: number;
}

/**
 * What a bird does with its wings at a time. `own` (0…1) is what sets it apart from the rest of its flock. `hard`: it's just
 * taken off, and beats them for all it's worth, `ahead` beats more than it would have.
 */
export function beatAt(kind: BirdKind, time: number, own: number, out: Beat, hard = 0, ahead = 0) {
  const { beats, swing, about, hand, holds, glides, every } = MANNERS[kind];
  const turn = (time * beats * (0.95 + 0.1 * own) + own * 7 + ahead) * 2 * Math.PI;
  const rests = glides ? smooth((Math.sin((time / (every * (0.8 + 0.4 * own)) + own * 5) * 2 * Math.PI) - Math.cos(glides * Math.PI)) / 0.35 + 0.5) * (1 - hard) : 0;
  const by = 1 + hard * 0.35;
  const up = about + swing * by * Math.sin(turn);
  out.inner = up + (holds[0] - up) * rests;
  // on its way up the hand hangs down behind the arm
  const trails = -0.08 - hand * by * Math.cos(turn);
  out.outer = out.inner + trails + (holds[1] - trails) * rests;
  out.lift = 0.045 * by * Math.cos(turn) * (1 - rests);
  return out;
}

/** once it's up it goes this fast after so long (s), and climbs at this rate (m/s) */
const [GETS_GOING_SEC, CLIMBS] = [0.75, 4.4];
/** from here to there it leaves its own way for the flock's (s after it took off) */
const JOINS_SEC = [2, 6.5];
/** when it gets to where the flock's way begins (s) */
export const MEETS_SEC = 4.5;

/** How far a bird has got `since` it took off (s), if it goes at `pace` from then on, and how high (m). */
export const wentFrom = (since: number, pace: number) => pace * (since - GETS_GOING_SEC * (1 - Math.exp(-since / GETS_GOING_SEC)));
const roseBy = (since: number) => CLIMBS * (since - 0.4 * (1 - Math.exp(-since / 0.4)));

/** Where one is that took off from `from` toward (dx, dz), `since` seconds ago; `joined` is where it would be if it had always been with the flock. */
export function flownUp(from: readonly [number, number, number], [dx, dz]: XZ, pace: number, since: number, joined: THREE.Vector3, out: THREE.Vector3) {
  const s = wentFrom(since, pace);
  out.set(from[0] + dx * s, from[1] + roseBy(since), from[2] + dz * s);
  return out.lerp(joined, smooth((since - JOINS_SEC[0]) / (JOINS_SEC[1] - JOINS_SEC[0])));
}
