/**
 * What trees and bushes are made of. Leaves grow in tufts: rings of round leaves that the graphics card leans toward you
 * (greens.ts), so that a crown is leafy from whichever side you see it. Trunks from afar are strips that turn to face you.
 * The rest stays as it is: wood up close, the boughs of pines, and what's dark inside a crown. All of it is for a plant 1 m tall,
 * from the ground up. From one distance on another shape takes over, and by then every corner has moved to where that has it.
 */
import * as THREE from 'three/webgpu';
import { packed } from './slim';
import type { Steps } from './steps';

export type V3 = [number, number, number];
export type V2 = [number, number];

/** a steady 0…1 for a number, so that a shape comes out the same each time, and alike from near and from far */
export const noise = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};
export const TURN = Math.PI * 2;
export const UP: V3 = [0, 1, 0];
/** (A function that takes a list apart, as in `([x, y, z])`, is several times as slow in Safari: those that are asked for every corner don't.) */
export const length = (v: V3) => Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
export const unit = (v: V3): V3 => {
  const l = length(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const plus = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const times = (v: V3, k: number): V3 => [v[0] * k, v[1] * k, v[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const between = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** what a corner is part of, which says what color it takes: leaves and needles that of their plant, wood its own, and the rest the plant's second: flowers, fruit, the stems of bamboo */
export const enum Of {
  Leaves,
  Needles,
  Wood,
  Second,
}
/**
 * Where it goes: it stays where it is; it's in a tuft, which leans toward you but keeps its place in the crown; in a sheet, which
 * turns about its axis; in a strand, a long tuft that turns the same way and is only round across; or in a ball, which always faces
 * you. Near by, leaves of their own grow out of a tuft (upClose.ts). Then it's a dome that keeps still, and so do the leaves. A
 * little further off it flattens on the way to the next shape, and the leaves fold down into it, until it's a tuft like any other.
 * And what's inside such a crown stays where it is, in the same light as the leaves. So does a whole hedge or bush (shrubs.ts).
 * From further off the tufts of a tree like that are lit more evenly than others, or it would grow calmer as you come near.
 */
export const enum Goes {
  Nowhere,
  Tuft,
  Sheet,
  Strand,
  Ball,
  Dome,
  Leaf,
  Flattens,
  Folds,
  Inside,
  Even,
}

/** a number for a corner says both of these, and this much more if the wind doesn't bend the plant */
export const STIFF = 64;

/** the numbers are kept as shares of these: how far a corner can be from the foot, and how far along a picture (in pictures) */
export const REACH = 2;
export const PICTURES = 8;
/** a tuft sinks into its crown by up to 15 steps of this while it turns into its next shape, and has one of so many looks */
export const SINK = 0.015;
export const ROLLS = 16;
/** see `sheet` */
export const DEEP = 2;
/** What stands out of a tuft does so by so many steps of the first of these. And it's as many times as light as it will be once it lies flat in there as its tone is of FULL. Both are in one number, which counts the steps in TONES. */
export const RAISED = 0.0015;
export const FULL = 64;
export const TONES = 256;
/** how round a tuft is lit, and how far from its middle it's as round as that */
export const ROUND = 1.1;
export const ROUND_FROM = 0.02;
/** the same for a tuft that had leaves of its own up close */
export const EVENLY_ROUND = 0.7;
/** and up there, where those are what you see, and the bough they're all on */
export const SOFTLY_ROUND = [0.5, 0.06] as const;

/** a shade as a color: what's in the light turns warmer, what's in the shade cooler */
export const tint = (k: number): V3 => {
  const w = Math.max(-1, Math.min(1, (k - 0.8) * 1.6));
  return [k * (1 + 0.16 * w), k * (1 + 0.03 * w), k * (1 - 0.16 * w)];
};

interface Stays {
  uv: V2;
  of: Of;
  /** 0…1, how easily snow lies there */
  snow: number;
  /** where it is once the next shape takes over, and how easily snow lies there by then */
  to: V3;
  snowTo: number;
  goes: Goes.Nowhere | Goes.Inside;
}

/** a number from -1 to 1, in so many steps each way */
const inSteps = (v: number, most: number) => Math.round(Math.max(-1, Math.min(1, v)) * most);
const [BY_16, BY_8] = [32_767, 127];
/** there's room for so many corners at first: most shapes have fewer */
const ROOM = 512;

/** Puts a shape together, corner by corner and triangle by triangle. There are some 550,000 corners in all, so each goes straight into the lists for the graphics card. */
export class Leafage {
  /** how many corners there are, and what's known of each: four numbers in each list, and three for its color */
  private n = 0;
  private at = new Int16Array(ROOM * 4);
  private off = new Int16Array(ROOM * 4);
  private facing = new Int8Array(ROOM * 4);
  private axes = new Int8Array(ROOM * 4);
  private colors = new Float64Array(ROOM * 3);
  private index: number[] = [];
  /** it stands still in the wind */
  stiff = false;

  private corner(p: V3, n: V3, code: number, axis: V3, more: number, a: number, b: number, c: number, d: number, color: number | V3, raised = 0) {
    const i = this.n * 4;
    if (i === this.at.length) this.widen();
    const { at, off, facing, axes, colors } = this;
    for (let k = 0; k < 3; k++) {
      at[i + k] = inSteps(p[k] / REACH, BY_16);
      facing[i + k] = inSteps(n[k], BY_8);
      axes[i + k] = inSteps(axis[k], BY_8);
    }
    at[i + 3] = raised;
    facing[i + 3] = code + (this.stiff ? STIFF : 0);
    axes[i + 3] = inSteps(more, BY_8);
    off[i] = inSteps(a, BY_16);
    off[i + 1] = inSteps(b, BY_16);
    off[i + 2] = inSteps(c, BY_16);
    off[i + 3] = inSteps(d, BY_16);
    const c3 = this.n * 3;
    const own = typeof color === 'number' ? tint(color) : color;
    for (let k = 0; k < 3; k++) colors[c3 + k] = own[k];
    return this.n++;
  }
  private widen() {
    const wider = <T extends Int8Array | Int16Array | Float64Array>(list: T) => {
      const all = new (list.constructor as new (n: number) => T)(list.length * 2);
      all.set(list);
      return all;
    };
    this.at = wider(this.at);
    this.off = wider(this.off);
    this.facing = wider(this.facing);
    this.axes = wider(this.axes);
    this.colors = wider(this.colors);
  }

  /** a corner that stays where it is */
  put(p: V3, n: V3, color: number | V3, { uv = [0, 0], of = Of.Leaves, snow = 0, to = p, snowTo = snow, goes = Goes.Nowhere }: Partial<Stays> = {}) {
    const way = plus(to, p, -1);
    const far = length(way);
    return this.corner(p, n, of + 4 * goes, far > 1e-5 ? unit(way) : UP, snow, uv[0] / PICTURES, uv[1] / PICTURES, far, snowTo - snow, color);
  }

  /** A corner of a leaf of its own, so far from its stalk: the further, the more it flutters. `to` and `outTo` say the same for once the next shape takes over. */
  leaf(p: V3, n: V3, out: number, color: V3, of: Of, snow: number, to: V3, outTo: number) {
    const way = plus(to, p, -1);
    const far = length(way);
    return this.corner(p, n, of + 4 * Goes.Leaf, far > 1e-5 ? unit(way) : UP, snow, out, outTo, far, 0, color);
  }

  /** The corners of a tuft, as you see them: x across, y the way it grows. The other two are where it is once the next shape takes over: nowhere, if the tuft isn't in there. By then it has sunk in by so many steps. */
  tuft(at: V3, n: V3, axis: V3, seed: number, of = Of.Leaves, sinks = 0, goes = Goes.Tuft) {
    const more = Math.floor(noise(seed) * ROLLS) + ROLLS * sinks;
    return (x: number, y: number, color: number | V3, x2 = x, y2 = y) => this.corner(at, n, of + 4 * goes, axis, more / 127 - 1, x, y, x2, y2, color);
  }

  /** The same for what stands out of a tuft by `z` and is `k` times as light, until it lies flat in there, at `x2` and `y2`. */
  raised(at: V3, n: V3, axis: V3, seed: number, of: Of, goes: Goes, sinks: number) {
    const more = Math.floor(noise(seed) * ROLLS) + ROLLS * sinks;
    return (x: number, y: number, z: number, k: number, color: V3, x2: number, y2: number) =>
      this.corner(at, n, of + 4 * goes, axis, more / 127 - 1, x, y, x2, y2, color, Math.max(-127, Math.min(127, Math.round(z / RAISED))) * TONES + Math.max(0, Math.min(TONES - 1, Math.round(k * FULL))));
  }

  /** The same for a sheet, which turns about its axis: across, along the axis, and `z` toward you. By the time the next shape takes over it's `x2` across. Its snow can go up to `DEEP`: more than there ever is, at a corner that's out of sight. */
  sheet(axis: V3, of: Of) {
    return (p: V3, x: number, y: number, color: number | V3, { snow = 0, z = 0, x2 = x }: { snow?: number; z?: number; x2?: number } = {}) => this.corner(p, axis, of + 4 * Goes.Sheet, axis, snow / DEEP, x, y, z, x2 - x, color);
  }

  tri(a: number, b: number, c: number) {
    this.index.push(a, b, c);
  }
  /** triangles that all meet in one corner, with the others in a ring round it */
  fan(mid: number, ring: number[], closed = true) {
    for (let i = closed ? 0 : 1; i < ring.length; i++) this.tri(mid, ring[(i || ring.length) - 1], ring[i]);
  }

  get tris() {
    return this.index.length / 3;
  }

  shape() {
    const g = new THREE.BufferGeometry();
    const { n, at, off, facing, axes } = this;
    for (const [name, list] of Object.entries({ position: at, off, facing, axis: axes })) g.setAttribute(name, new THREE.BufferAttribute(list.slice(0, n * 4), 4, true));
    g.setAttribute('shade', new THREE.BufferAttribute(packed(this.colors.subarray(0, n * 3)), 4, true));
    g.setIndex(this.index);
    // what's in view is looked at elsewhere
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), REACH);
    return g;
  }
}

// ------------------------------------------------------------------ crowns

/** a mass of leaves: its middle, and how far it reaches each way */
export interface Mass {
  at: V3;
  r: V3;
}

/** how far out of a mass a spot is, 1 on its skin */
const outOf = ({ at, r }: Mass, p: V3) => length([(p[0] - at[0]) / r[0], (p[1] - at[1]) / r[1], (p[2] - at[2]) / r[2]]);

/** The spot on a mass's skin this way from its middle, or `size` times as far, and which way it faces there. */
const skin = ({ at, r }: Mass, d: V3, size = 1): { p: V3; n: V3 } => ({
  p: [at[0] + d[0] * r[0] * size, at[1] + d[1] * r[1] * size, at[2] + d[2] * r[2] * size],
  n: unit([d[0] / r[0], d[1] / r[1], d[2] / r[2]]),
});

/** how far round a mass something may lie that goes along with its skin: a little short of where that faces aside */
const ROUND_IT = 0.8;
/** The skin of a round mass that reaches `more` further each way, as seen from a spot near it: so far aside from there and up it's `far` out along `n`, and this much of that way is still `within` it. */
export function skinBy({ at, r }: Mass, p: V3, [aside, up, n]: [V3, V3, V3], more = 0) {
  // as if it were a ball that reaches 1 m
  const inBall = (v: V3): V3 => [v[0] / (r[0] + more), v[1] / (r[1] + more), v[2] / (r[2] + more)];
  const [from, a, b, d] = [inBall(plus(p, at, -1)), inBall(aside), inBall(up), inBall(n)];
  const k = dot(d, d);
  const [fd, ad, bd] = [dot(from, d), dot(a, d), dot(b, d)];
  const [ff, fa, fb, aa, ab, bb] = [dot(from, from), dot(from, a), dot(from, b), dot(a, a), dot(a, b), dot(b, b)];
  // the same without what goes along `n`
  const [ff2, fa2, fb2, aa2, ab2, bb2] = [ff - (fd * fd) / k, fa - (fd * ad) / k, fb - (fd * bd) / k, aa - (ad * ad) / k, ab - (ad * bd) / k, bb - (bd * bd) / k];
  return {
    far(x: number, y: number) {
      const out = fd + ad * x + bd * y;
      const off = ff + 2 * (fa * x + fb * y + ab * x * y) + aa * x * x + bb * y * y;
      return (Math.sqrt(Math.max(0, out * out - k * (off - 1))) - out) / k;
    },
    within(x: number, y: number) {
      const long = aa2 * x * x + 2 * ab2 * x * y + bb2 * y * y;
      const gone = fa2 * x + fb2 * y;
      return long < 1e-9 ? 1 : clamp01((Math.sqrt(Math.max(0, gone * gone - long * (ff2 - ROUND_IT ** 2))) - gone) / long);
    },
  };
}

interface Spot {
  p: V3;
  n: V3;
  /** which of the masses it's on */
  m: number;
  /** how open it lies, 0 deep between two masses, 1 out in the light */
  open: number;
}

/** So many spots that come one after the other: the box they're in, and which of them is the furthest off */
interface Block {
  from: number;
  to: number;
  low: V3;
  high: V3;
  most: number;
}
const BLOCK = 32;
/** Some spots, and how far each is from the nearest of some others (squared). For all plants that's some 30 million pairs, so they're in plain lists, and blocks of them in which nothing changes are passed over. */
class Away {
  private at: Float64Array;
  private far: Float64Array;
  private blocks: Block[] = [];

  constructor(spots: { p: V3 }[]) {
    this.at = new Float64Array(spots.length * 3);
    this.far = new Float64Array(spots.length).fill(Infinity);
    spots.forEach(({ p }, i) => {
      if (i % BLOCK === 0) this.blocks.push({ from: i, to: Math.min(i + BLOCK, spots.length), low: [...p], high: [...p], most: i });
      const { low, high } = this.blocks[this.blocks.length - 1];
      for (let k = 0; k < 3; k++) {
        this.at[i * 3 + k] = p[k];
        low[k] = Math.min(low[k], p[k]);
        high[k] = Math.max(high[k], p[k]);
      }
    });
  }

  /** the spot that's the furthest from all of them, the first if there are several, and how far that is */
  get most() {
    const { far, blocks } = this;
    let most = 0;
    for (const b of blocks) if (far[b.most] > far[most]) most = b.most;
    return { spot: most, far: far[most] };
  }

  /** One more of the others is here, and so large: what's further from it than that is more than 1 away. */
  add(p: V3, size = 1) {
    const by = size ** 2;
    for (const b of this.blocks) {
      let gap = 0;
      for (let k = 0; k < 3; k++) gap += Math.max(0, b.low[k] - p[k], p[k] - b.high[k]) ** 2;
      if (gap / by < this.far[b.most]) b.most = this.nearer(b, p[0], p[1], p[2], by);
    }
  }
  /** (Here `const [a, b, c] = …` would take Safari three times as long.) */
  private nearer({ from, to }: Block, x: number, y: number, z: number, by: number) {
    const { at, far } = this;
    let most = from;
    let best = -1;
    for (let i = from; i < to; i++) {
      const a = at[i * 3] - x;
      const b = at[i * 3 + 1] - y;
      const c = at[i * 3 + 2] - z;
      const d = Math.min(far[i], (a * a + b * b + c * c) / by);
      far[i] = d;
      if (d > best) {
        best = d;
        most = i;
      }
    }
    return most;
  }
}

/** The first `n` of these, each as far as can be from those before it: so however few of them are used, they're all over the place. */
export function apart<T extends { p: V3 }>(all: T[], n = all.length): T[] {
  const some: T[] = [];
  const away = new Away(all);
  while (some.length < Math.min(n, all.length)) {
    const next = all[away.most.spot];
    some.push(next);
    away.add(next.p);
  }
  return some;
}

/** `n` spots all over the outside of these masses. Each is as far as can be from those before it, so the first few of them are spread over all of it too. */
export function spread(masses: Mass[], n: number, seed: number) {
  const all: Spot[] = [];
  const area = masses.map(({ r: [a, b, c] }) => ((a * b) ** 1.6 + (a * c) ** 1.6 + (b * c) ** 1.6) ** (1 / 1.6));
  const sum = area.reduce((a, b) => a + b);
  masses.forEach((mass, m) => {
    const k = Math.ceil((n * 7 * area[m]) / sum);
    for (let i = 0; i < k; i++) {
      const y = 1 - (2 * (i + 0.5)) / k;
      const a = i * 2.39996 + noise(seed + m) * 7;
      const s = Math.sqrt(1 - y * y);
      const { p, n: way } = skin(mass, [Math.cos(a) * s, y, Math.sin(a) * s]);
      // nor under the ground
      if (p[1] < 0.02) continue;
      let near = 9;
      for (let j = 0; j < masses.length; j++) if (j !== m) near = Math.min(near, outOf(masses[j], p));
      if (near < 0.93) continue;
      all.push({ p, n: way, m, open: smooth(0.9, 1.5, near) });
    }
  });
  const spots = apart(all, n);
  return { spots, /** and many more, of which they're some */ all, /** how big one has to be for `k` of them to cover it all once */ reach: (k: number) => Math.sqrt((sum * 4) / k) };
}
/** how big a tuft has to be for `n` of them to cover these masses once */
export const reachOf = (masses: Mass[], n: number, seed: number) => spotsFor(masses, n, seed).reach(n);

/** how light a crown is at a spot that faces up by `up`: darker below, and deep between two masses */
function lightIn(masses: Mass[]) {
  const ys = masses.flatMap(({ at, r }) => [at[1] - r[1], at[1] + r[1]]);
  const [low, high] = [Math.min(...ys), Math.max(...ys)];
  const at = (p: V3, up: number, open: number) => (0.66 + 0.3 * clamp01((p[1] - low) / (high - low)) ** 0.8) * (0.86 + 0.16 * up) * (0.6 + 0.44 * open);
  return { at, low, high };
}

/** one tuft: where its middle is, which way it faces and grows, how big it is, now and in the next shape, and how light */
export interface Tuft {
  at: V3;
  n: V3;
  axis: V3;
  size: number;
  next: number;
  shade: number;
  seed: number;
  of?: Of;
  /** by how many steps it sinks on the way */
  sinks?: number;
  /** how much taller than wide */
  tall?: number;
  /** the mass it's on, how big the tufts on it are on the whole, and how much it's on the very top of a slim crown, 0…1 */
  mass?: Mass;
  usual?: number;
  top?: number;
  goes?: Goes;
}

/** the corners along the rim of a leaf from one side to the other, when it has 4, 2 or 1: how far round, how far out, and how light. It's as large with any of them, and so are three corners for all six leaves: half of one each */
const LEAF: Record<number, [number, number, number][]> = {
  4: [[0, 0.7, 0.9], [0.27, 0.95, 1.03], [0.6, 1.02, 1.05], [0.86, 0.88, 1]],
  2: [[0, 0.8, 0.93], [0.52, 1.02, 1.05]],
  1: [[0.52, 0.99, 1.05]],
  0.5: [[0.52, 1.4, 1]],
};
export const LEAVES = 6;

/** the points round a ring of leaves, by how many each has */
export function rim(seed: number, points: number) {
  const roll = noise(seed + 0.7) * TURN;
  // each leaf is as wide as it likes
  const cuts = Array.from({ length: LEAVES }, (_, i) => ((i + (noise(seed + i * 1.7) - 0.5) * 0.5) / LEAVES) * TURN + roll);
  return cuts.flatMap((a, i) => {
    const b = i + 1 < LEAVES ? cuts[i + 1] : cuts[0] + TURN;
    const far = 0.9 + noise(seed + i * 2.1) * 0.22;
    const own = 0.97 + noise(seed + i * 3.3) * 0.09;
    return (i % 2 && points < 1 ? [] : LEAF[points]).map(([t, r, light]) => {
      const turn = a + (b - a) * t;
      return { u: i + t, x: Math.cos(turn) * far * r, y: Math.sin(turn) * far * r, k: light * own };
    });
  });
}
/** where the point `u` of the way round a ring would be if there were only these: once round it is `whole` */
export function onRim(some: { u: number; x: number; y: number }[], u: number, whole = LEAVES): V2 {
  const i = some.findIndex((p) => p.u >= u - 1e-6);
  const [b, a] = [some[i < 0 ? 0 : i], some[(i < 0 ? 0 : i) - 1] ?? some[some.length - 1]];
  const wide = (b.u - a.u + whole) % whole || whole;
  const t = ((u - a.u + whole) % whole) / wide;
  return [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t];
}

/**
 * Rounded leaves close together round a middle: a ring that bulges out at each of them. `points` says how many corners each leaf
 * has, 4, 2, 1 or half of one, and `next` how many it has in the next shape. `light`: how much lighter it is at its end.
 */
export function rosette(g: Leafage, { at, n, axis, size, next, shade, seed, of, sinks, tall = 1, goes }: Tuft, points: number, nextPoints = points, light = 0.16) {
  const put = g.tuft(at, n, axis, seed, of, sinks, goes);
  const then = points === nextPoints ? undefined : rim(seed, nextPoints);
  const ring = rim(seed, points).map(({ u, x, y, k }) => {
    const [x2, y2] = then ? onRim(then, u) : [x, y];
    return put(x * size, y * size * tall, shade * k * (1 + light * y), x2 * next, y2 * next * tall);
  });
  if (points > 1) g.fan(put(0, 0, shade * 0.97), ring);
  // so small that nobody sees its middle
  else for (let i = 2; i < ring.length; i++) g.tri(ring[0], ring[i - 1], ring[i]);
}

export interface Corner {
  x: number;
  y: number;
  /** how light it is there */
  k: number;
}
/** The corners of a ring of leaves that have one each, if it reached 1 m far: from its tip, which is the one that's furthest the way it grows, on round it. */
export function fromTip(seed: number): Corner[] {
  const all = rim(seed, 1);
  const tip = all.reduce((best, { y }, i) => (y > all[best].y ? i : best), 0);
  return all.map((_, i) => all[(tip + i) % all.length]);
}
/** A tuft with these corners. `next` is where they are in the next shape, if it's still there. */
export function patch(g: Leafage, { at, n, axis, seed, sinks }: Pick<Tuft, 'at' | 'n' | 'axis' | 'seed' | 'sinks'>, corners: Corner[], next?: Corner[]) {
  const put = g.tuft(at, n, axis, seed, Of.Leaves, sinks);
  const all = corners.map(({ x, y, k }, i) => put(x, y, k, next?.[i].x ?? 0, next?.[i].y ?? 0));
  for (let i = 2; i < all.length; i++) g.tri(all[0], all[i - 1], all[i]);
}

/** the corners of something round: as large with a few of them as with many */
const roundWith = (corners: number, seed: number) =>
  Array.from({ length: corners }, (_, i) => {
    const u = i / corners;
    const out = (0.94 + noise(seed + u * 19) * 0.14) * Math.sqrt(Math.PI / ((corners / 2) * Math.sin(TURN / corners)));
    return { u, x: Math.cos(u * TURN + seed) * out, y: Math.sin(u * TURN + seed) * out };
  });
/** Something round, such as a fruit or a big head of flowers: not quite even, and darker below. It has so many corners, and in the next shape as many, or half. */
export function round(g: Leafage, { at, n, axis, size, next, shade, seed, of, sinks }: Tuft, corners: number, nextCorners = corners) {
  const put = g.tuft(at, n, axis, seed, of, sinks, Goes.Ball);
  const then = roundWith(nextCorners, seed);
  const ring = roundWith(corners, seed).map(({ u, x, y }) => {
    const [x2, y2] = onRim(then, u, 1);
    return put(x * size, y * size, shade * (1 + 0.22 * Math.sin(u * TURN + seed)), x2 * next, y2 * next);
  });
  for (let i = 2; i < corners; i++) g.tri(ring[0], ring[i - 1], ring[i]);
}

/** Pointed leaves up either side of a twig, and one at its end. */
export function spray(g: Leafage, { at, n, axis, size, next, shade, seed, of, sinks }: Tuft, pairs: number, { wide = 0.32, long = 0.75, light = 0.14 } = {}) {
  const put = g.tuft(at, n, axis, seed, of, sinks);
  const grow = next / size;
  const leaf = (x: number, y: number, a: number, l: number, k: number) => {
    const [c, s] = [Math.sin(a), Math.cos(a)];
    const on = (along: number, across: number, more: number) => {
      const [px, py] = [(x + c * along * l + s * across * l * wide) * size, (y + s * along * l - c * across * l * wide) * size];
      return put(px, py, shade * k * more * (1 + (light * py) / size), px * grow, py * grow);
    };
    const [root, tip, left, right] = [on(0, 0, 0.8), on(1, 0, 1.08), on(0.5, -1, 0.98), on(0.5, 1, 0.9)];
    g.tri(root, tip, left);
    g.tri(root, right, tip);
  };
  for (let i = 0; i < pairs * 2; i++) {
    const side = i % 2 ? 1 : -1;
    const u = Math.floor(i / 2) / pairs;
    const a = side * (1.75 - u * 1.05 + (noise(seed + i * 1.3) - 0.5) * 0.5);
    leaf(side * 0.05, -0.5 + u * 0.75 + (noise(seed + i * 4.4) - 0.5) * 0.12, a, long * (0.92 + noise(seed + i * 2.1) * 0.3) * (1 - u * 0.12), 0.88 + noise(seed + i * 5.9) * 0.24);
  }
  leaf(0, 0.12, (noise(seed + 78) - 0.5) * 0.6, long * (0.95 + noise(seed + 77) * 0.25), 1 + noise(seed + 79) * 0.12);
}

/** which way each leaf of a fan points: the first few of them are a fan too */
const FAN = [0.08, -0.5, 0.62, -0.95, 0.3];
/** A fan of long pointed leaves, as bamboo has: so many of them now and in the next shape, and how wide each is for its length. */
export function blades(g: Leafage, { at, n: faces, axis, size, next, shade, seed, of, sinks }: Tuft, [n, then]: V2, [wide, wider]: V2) {
  const put = g.tuft(at, faces, axis, seed, of, sinks);
  for (let i = 0; i < n; i++) {
    const a = FAN[i] + (noise(seed + i * 1.3) - 0.5) * 0.5;
    const long = 1.05 - Math.abs(FAN[i]) * 0.2 + (noise(seed + i * 2.1) - 0.5) * 0.5;
    const k = shade * (0.86 + noise(seed + i * 5.9) * 0.26);
    const [c, s] = [Math.sin(a), Math.cos(a)];
    const spot = (along: number, across: number, l: number, w: number): V2 => [(c * along + s * across * w) * l, (s * along - c * across * w) * l];
    const on = (along: number, across: number, more: number) => {
      const [x, y] = spot(along, across, long * size, wide);
      const [x2, y2] = i < then ? spot(along, across, long * next, wider) : [0, 0];
      return put(x, y, k * more, x2, y2);
    };
    const [root, tip, left, right] = [on(0, 0, 0.86), on(1, 0, 1.1), on(0.36, -1, 1), on(0.36, 1, 0.92)];
    g.tri(root, tip, left);
    g.tri(root, right, tip);
  }
}

export interface Tufts {
  /** out of how many, and how many of them there are in this shape and the next */
  of: number;
  n: number;
  next: number;
  /** how big each is, for one that would cover its share of the crown once */
  size: number;
  /** how unevenly they face: 0 is as smooth as a ball */
  wander?: number;
  /** how far in and out they are, and how much further out than the skin */
  deep?: number;
  out?: number;
  /** how light, on the whole */
  tone?: number;
  /** they hang, instead of growing up */
  hang?: boolean;
  /** how much they face up or down, 1 as the crown does there: with less they wrap round a slim one */
  steep?: number;
  /** it has leaves of its own up close, and is as evenly painted from further off */
  even?: boolean;
  /** how wide one may be for how slim the crown is there: wider ones would swing out of it as they turn to you */
  within?: number;
  /** is there one more wherever you'd see in between them, in this shape and in the next? */
  filled?: [boolean, boolean];
  make(g: Leafage, t: Tuft): void;
}

/** Puts one more tuft in each of these spots that lies further from every one of them than that one is large, the barest first: you'd see in there. */
function fill(tufts: Tuft[], spots: Spot[], tuft: (spot: Spot, i: number) => Tuft) {
  const away = new Away(spots);
  for (const { at, size } of tufts) away.add(at, size);
  for (let most = away.most; most.far > 1; most = away.most) {
    const spot = spots[most.spot];
    const t = tuft(spot, tufts.length);
    tufts.push(t);
    away.add(t.at, t.size);
    // it may have sunk in so far that the spot is still bare: one is enough there
    away.add(spot.p, 1e-9);
  }
}

/** the spots on some masses are looked for once for all the shapes a crown has, which are made one after the other */
const lately = { on: null as Mass[] | null, spots: new Map<string, ReturnType<typeof spread>>() };
function spotsFor(masses: Mass[], n: number, seed: number) {
  if (lately.on !== masses) Object.assign(lately, { on: masses, spots: new Map() });
  const key = `${n} ${seed}`;
  const spots = lately.spots.get(key) ?? spread(masses, n, seed);
  lately.spots.set(key, spots);
  return spots;
}

/** with this share of its tufts a crown is lit as evenly as can be, and from this one on each as it lies: as if it lay so open */
const CALM = [0.1, 0.9];
const EVEN = 0.7;
/** how far they sink as they grow, or the whole crown would */
const SINKS = 0.95;
/** and how much wider than its slim crown one may be from further off, where there are too few of them to fill it */
const GIVES = 0.3;
/** the least of that at the very tip, squared */
const TIP = 0.15;

/** so many tufts are made at a time: up close there are hundreds, each with leaves of its own */
const TOGETHER = 24;

/** Tufts all over some masses. Every shape of a crown has the same ones in the same places, but fewer from further off, larger, and further in. */
export function* tufted(g: Leafage, masses: Mass[], seed: number, { of, n, next, size, wander = 0.5, deep = 0.55, out = 0, tone = 1, hang, steep = 1, even, filled, within = Infinity, make }: Tufts): Steps {
  const light = lightIn(masses);
  const { spots, all, reach } = spotsFor(masses, of, seed);
  yield;
  const mid: V3 = [0, light.low + (light.high - light.low) * 0.42, 0];
  const depth = size * reach(of) * deep;
  /** how wide one may be at a spot: the crown gets slimmer toward its ends */
  const slim = ({ p, m }: Spot) => {
    const { at, r: [a, b, c] } = masses[m];
    return within * Math.min(a, c) * Math.sqrt(Math.max(TIP, 1 - ((p[1] - at[1]) / b) ** 2));
  };
  // nor so far in that it comes out on the other side
  const sunk = (k: number, spot: Spot) => Math.round(Math.min(SINKS * size * (reach(k) - reach(of)), slim(spot) * 0.6) / SINK);
  // the fewer there are, the larger each is, and the more it would stand out if it were darker than the next
  const calm = 1 - smooth(CALM[0], CALM[1], n / of);
  /** how big they may be there if there are so many; those near by are cut to fit as they are (upClose.ts) */
  const most = (k: number, spot: Spot) => (k < of ? slim(spot) + GIVES * size * (reach(k) - reach(of)) : Infinity);
  /** is it one of so many? Where they're kept small there are more of them */
  const among = (k: number, i: number, spot: Spot) => k > 0 && i < k * Math.max(1, (size * reach(k)) / most(k, spot)) ** 2;
  const tuft = (spot: Spot, i: number, stays = among(next, i, spot)): Tuft => {
    const { p, n: way, m, open } = spot;
    const [here, then] = [sunk(n, spot), sunk(Math.max(1, next || n), spot)];
    const s = seed * 31 + i * 7.13;
    const away = unit([p[0] - mid[0], (p[1] - mid[1]) * 0.8, p[2] - mid[2]]);
    const w = (k: number) => (noise(s + k) - 0.5) * wander;
    const big = size * (0.72 + noise(s + 5) * 0.56);
    const faces = unit([way[0] * 0.6 + away[0] * 0.4 + w(1), (way[1] * 0.6 + away[1] * 0.4 + w(2) + 0.12) * steep, way[2] * 0.6 + away[2] * 0.4 + w(3)]);
    const sized = (k: number) => Math.min(reach(k) * big, most(k, spot));
    return {
      at: plus(plus(p, way, (0.35 - noise(s + 4)) * depth + out), faces, -here * SINK),
      n: faces,
      // it grows up and away from the middle
      axis: unit(hang ? [way[0] * 0.7 + w(7), -0.75, way[2] * 0.7 + w(8)] : [way[0] * 0.75 + w(7), 0.62 + Math.min(0, way[1]) * 0.5, way[2] * 0.75 + w(8)]),
      size: sized(n),
      next: stays ? sized(next) : 0,
      shade: tone * soften(light.at(p, way[1], open + (EVEN - open) * calm) * (1.01 + (noise(s + 6) - 0.5) * 0.22 * (1 - calm)), even ? FAR_SOFTLY : 0),
      seed: s + m,
      sinks: Math.min(15, then - here),
      mass: masses[m],
      usual: reach(n) * size,
      top: smooth(0.6, 0.95, faces[1]) * clamp01(1.6 - Math.min(masses[m].r[0], masses[m].r[2]) / (2 * reach(n) * size)),
    };
  };
  const tufts = spots.flatMap((spot, i) => (among(n, i, spot) ? [tuft(spot, i)] : []));
  if (filled?.[0]) fill(tufts, all, (spot, i) => tuft(spot, i, filled[1]));
  for (const [i, t] of tufts.entries()) {
    if (i % TOGETHER === 0) yield;
    make(g, t);
  }
}

/** a tuft in a place of its own, such as along a stem */
export interface Sprig {
  p: V3;
  n: V3;
  axis: V3;
  size: number;
  shade: number;
}
/** The first `n` of these, which have to be in the order of `apart`: larger the fewer there are, by `grow`. */
export function sprigs(g: Leafage, all: Sprig[], seed: number, { n, next, grow = 0.4, tone = 1, make }: { n: number; next: number; grow?: number; tone?: number; make: Tufts['make'] }) {
  const by = (k: number) => (all.length / Math.max(1, k)) ** grow;
  for (let i = 0; i < Math.min(n, all.length); i++) {
    const { p, n: faces, axis, size, shade } = all[i];
    make(g, { at: p, n: faces, axis, size: size * by(n), next: i < next ? size * by(next) : 0, shade: shade * tone, seed: seed * 31 + i * 7.13 });
  }
}

const BALLS = [0, 1].map((detail) => {
  const p = new THREE.IcosahedronGeometry(1, detail).getAttribute('position');
  return Array.from({ length: p.count }, (_, i): V3 => [p.getX(i), p.getY(i), p.getZ(i)]);
});

/** Up close it's the light itself that makes a crown dark in places, and far less what it's painted with: by this much it's as light everywhere. */
const SOFTLY = 0.6;
const EVENLY = 0.84;
export const soften = (k: number, by = SOFTLY) => k + (EVENLY - k) * by;
/** From further off nearly as much so, or a tree's dark and light parts would stand out more the further off it is. And what's left to do up close to what's painted like that. */
export const FAR_SOFTLY = 0.55;
export const LEFT_TO_SOFTEN = (SOFTLY - FAR_SOFTLY) / (1 - FAR_SOFTLY);

/** What's dark inside, so that you don't see through between the tufts: each mass again, `size` times as big, and `then` in the next shape, where the tufts are further in. Among leaves of their own it shows, and is as light as they are. */
export function hearts(g: Leafage, masses: Mass[], detail: 0 | 1, size: number, then = size, dark = 0.5, of = Of.Leaves, among = false, even = among) {
  const light = lightIn(masses);
  const ball = BALLS[detail];
  masses.forEach((mass, m) => {
    for (let i = 0; i < ball.length; i += 3) {
      const three = [ball[i], ball[i + 1], ball[i + 2]];
      const [here, to] = [size, then].map((k) => three.map((d) => skin(mass, d, k)));
      if (here.every(({ p }) => masses.some((o, j) => j !== m && outOf(o, p) < size * 0.98))) continue;
      // its picture lies flat on each of its sides
      const n = unit(plus(plus(three[0], three[1]), three[2]));
      const u = unit(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [n[2], 0, -n[0]]);
      const v = cross(n, u);
      const [a, b, c] = here.map(({ p, n }, j) => {
        const k = light.at(p, three[j][1], 0.6);
        return g.put(p, n, (among ? soften(k) : soften(k, even ? FAR_SOFTLY : 0)) * dark, { uv: [dot(p, u) * 3, dot(p, v) * 3], to: to[j].p, of, goes: among ? Goes.Inside : Goes.Nowhere });
      });
      g.tri(a, b, c);
    }
  });
}

/** Of a few seeds near this one, that of the ring which comes most nearly to a point in the middle of its top: a flat one would look like a lid. */
function pointed(seed: number) {
  const off = (s: number) => {
    const { x, y } = rim(s, 1).reduce((a, b) => (b.y > a.y ? b : a));
    return Math.abs(x) / y;
  };
  return Array.from({ length: 9 }, (_, i) => seed + i * 0.41).reduce((a, b) => (off(b) < off(a) ? b : a));
}

/** From far off each mass is one tuft, `size` times as big as it is, and `then` in the next shape. `points`: how many corners each of its leaves has. */
export function blots(g: Leafage, masses: Mass[], seed: number, points: number, size: number, tone = 1, of = Of.Leaves, then = size, even = false) {
  const light = lightIn(masses);
  masses.forEach((mass, m) => {
    const { at, r } = mass;
    const s = pointed(seed * 17 + m * 3.7);
    const wide = (r[0] + r[2]) / 2;
    const up = clamp01((at[1] - light.low) / (light.high - light.low));
    rosette(g, { at, n: unit([at[0] * 1.6, 0.35 + up * 0.5, at[2] * 1.6]), axis: UP, size: size * wide, next: then * wide, tall: r[1] / wide, shade: tone * soften(light.at([at[0], at[1] + r[1] * 0.4, at[2]], 0.35, 0.72), even ? FAR_SOFTLY : 0), seed: s, of, goes: Goes.Ball }, points, points, 0.3);
  });
}

// ------------------------------------------------------------------ wood

export const BARK: V3 = [0.105, 0.05, 0.028];

interface Bough {
  from: V3;
  to: V3;
  /** how thick it is at either end */
  thick: V2;
  /** and by the time the next shape takes over, if it's a strip */
  next?: V2;
  /** it's bent up by this much on the way */
  bent?: number;
  color?: V3;
  of?: Of;
  /** it lies this much before the rest, as you see it */
  before?: number;
}
const along = ({ from, to, bent = 0 }: Bough, t: number): V3 => plus(between(from, to, t), UP, bent * Math.sin(t * Math.PI));
/** a strip is this wide for what's round: that has few sides itself where the strip takes over */
const FLAT = 0.95;
/** The two corners across a strip, `r` from its middle: the right one first, as its triangles have to face you. */
const across = (put: ReturnType<Leafage['sheet']>, p: V3, r: number, color: V3, next = r, z = 0) => [1, -1].map((s) => put(p, s * r * FLAT, 0, color, { x2: s * next * FLAT, z }));

/** A round bough, in `steps` pieces with so many sides; with 2 it's a strip that always shows its broad side. */
export function bough(g: Leafage, b: Bough, sides: number, steps: number) {
  const { from, to, thick, next = thick, color = BARK, of = Of.Wood, before } = b;
  const way = unit(plus(to, from, -1));
  if (sides < 3) {
    const rows = Array.from({ length: steps + 1 }, (_, s) => {
      const t = s / steps;
      const [r, then] = [thick, next].map(([a, z]) => a + (z - a) * t);
      return across(g.sheet(unit(plus(along(b, Math.min(1, t + 0.1)), along(b, Math.max(0, t - 0.1)), -1)), of), along(b, t), r, color, then, before);
    });
    for (let s = 0; s < steps; s++) quad(g, rows[s], rows[s + 1], 0);
    return;
  }
  const side = unit(Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [way[2], 0, -way[0]]);
  const other: V3 = [side[1] * way[2] - side[2] * way[1], side[2] * way[0] - side[0] * way[2], side[0] * way[1] - side[1] * way[0]];
  const rings = Array.from({ length: steps + 1 }, (_, s) => {
    const t = s / steps;
    const [p, r] = [along(b, t), thick[0] + (thick[1] - thick[0]) * t];
    return Array.from({ length: sides + 1 }, (_, i) => {
      const [c, d] = [Math.cos((i / sides) * TURN), Math.sin((i / sides) * TURN)];
      const n: V3 = [side[0] * c + other[0] * d, side[1] * c + other[1] * d, side[2] * c + other[2] * d];
      return g.put(plus(p, n, r), n, color, { uv: [i / sides, t * 3], of });
    });
  });
  for (let s = 0; s < steps; s++) for (let i = 0; i < sides; i++) quad(g, rings[s], rings[s + 1], i);
}
/** the two triangles between the corners `i` and `i + 1` of a row and the row above it */
function quad(g: Leafage, a: number[], b: number[], i: number) {
  g.tri(a[i], b[i], a[i + 1]);
  g.tri(a[i + 1], b[i], b[i + 1]);
}

export interface Trunk {
  /** how high up it goes, and how thick it is above its foot */
  top: number;
  thick: number;
  /** how much wider the foot is, where the roots go in */
  flare: number;
  color: V3;
  /** dark rings round it, as on a birch */
  bands?: { n: number; color: V3 };
}
const SUNK = 0.04;
/** how a trunk is drawn: with 2 sides it's a strip */
export type Turned = [sides: number, steps: number];
/** A trunk, from a little below the ground, for sloping land, up into the crown. In one step it has no wider foot. `then` is what it's like in the next shape, if it's still there. */
export function trunk(g: Leafage, { top, thick, flare, color, bands }: Trunk, [sides, steps]: Turned, then: Turned | null = [sides, steps]) {
  const roots = noise(3) * 6;
  const bare = (y: number) => thick * (1 - clamp01(y / top) * 0.55);
  const wide = (y: number, a?: number) => {
    const foot = Math.exp(-Math.max(0, y + 0.01) * (bands ? 50 : 32)) * flare;
    return { r: bare(y) * (1 + foot * (1 + (a === undefined ? 0.2 : 0.4 * Math.cos(a * 3 + roots)))), foot };
  };
  const leans = (y: number) => Math.sin(clamp01(y / top) * 3 + 1) * 0.006;
  const round = (y: number, a: number): V3 => [Math.cos(a) * wide(y, a).r + leans(y), y, Math.sin(a) * wide(y, a).r];
  const strip = g.sheet(UP, Of.Wood);
  const halfWide = (y: number, n = steps) => (n > 1 ? wide(y).r : bare(y));
  const heights = (n: number) => [-SUNK, ...(n > 1 ? [0.012, 0.05] : []), ...Array.from({ length: n }, (_, i) => 0.05 + ((i + 1) / n) * (top - 0.05))];
  /** where a spot on it will be, if it's round then too: flat between two of its corners, and between two of its rows */
  const later = (y: number, a: number): V3 => {
    if (!then || then[0] < 3) return round(y, a);
    const [i, each] = [Math.floor((a / TURN) * then[0] + 1e-6), TURN / then[0]];
    const ring = (h: number) => between(round(h, i * each), round(h, (i + 1) * each), a / each - i);
    if (bands) return ring(y);
    const ys = heights(then[1]);
    const j = Math.max(1, ys.findIndex((h) => h >= y - 1e-6));
    return between(ring(ys[j - 1]), ring(ys[j]), (y - ys[j - 1]) / (ys[j] - ys[j - 1]));
  };
  const row = (y: number, c: V3) => {
    if (sides < 3) return across(strip, [leans(y), y, 0], halfWide(y), c, then ? halfWide(y, then[1]) : 0);
    return Array.from({ length: sides + 1 }, (_, i) => {
      const a = ((i % sides) / sides) * TURN;
      return g.put(round(y, a), unit([Math.cos(a), wide(y, a).foot * 0.5, Math.sin(a)]), c, { uv: [(i / sides) * (bands ? 0.6 : 1), y * 2.4], of: Of.Wood, to: later(y, a) });
    });
  };
  const lay = (from: number, to: number, c: V3, end = c) => {
    const [a, b] = [row(from, c), row(to, end)];
    for (let i = 0; i < a.length - 1; i++) quad(g, a, b, i);
  };
  if (bands) {
    const each = top / bands.n;
    for (let i = 0; i < bands.n; i++) {
      const mark = (i + 1) * each - 0.016 - noise(i) * 0.02;
      lay(i ? i * each : -SUNK, mark, color);
      lay(mark, (i + 1) * each, bands.color);
    }
    return;
  }
  const dark: V3 = [color[0] * 0.55, color[1] * 0.55, color[2] * 0.55];
  const ys = heights(steps);
  for (let i = 1; i < ys.length; i++) lay(ys[i - 1], ys[i], i === 1 && steps > 1 ? dark : color, color);
}
