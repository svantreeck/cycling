/**
 * Leaves and flowers of their own, for the trees you ride right past. They grow out of the tufts a crown is made of (leafage.ts), which
 * are painted with more of them. They don't turn to face you as those do from further off: there are enough of them to hide what's behind.
 */
import { cross, dot, Goes, LEAVES, LEFT_TO_SOFTEN, noise, Of, onRim, plus, RAISED, rim, skinBy, smooth, soften, SOFTLY_ROUND, tint, TURN, unit, type Leafage, type Tuft, type V2, type V3 } from './leafage';

/** how long a leaf is for how big its tuft is, how wide for how long it is, and how far from the middle of the tuft it begins */
type Leaf = [long: number, wide: number, from: number];

/** What grows out of a plant's tufts. */
export interface Growth {
  /** the six leaves at the edge of a tuft, up close and from a little further off: plainer by then, and larger */
  near: Leaf;
  plain: Leaf;
  /** how many more there are all over it up close, and how many of those are still there a little further off */
  more: number;
  stay: number;
  /** how much they hang down the outside of the crown */
  hangs: number;
  /** how much they all sweep up along it, 0…1, instead of out from the middle of their tuft */
  sweeps: number;
  /** how much each bends toward its tip */
  bends: number;
  /** how big the dome is they grow out of, and how far its rim goes in under those next to it. Does it come to a point? A small one may, which takes a third of the triangles */
  dome: number;
  under: number;
  pointed?: boolean;
  /** how much further out the whole crown is up close, for how big its tufts are: leaves of their own don't reach as far as a tuft that faces you, and it would shrink as you come near */
  out: number;
  /** how many flowers there are all over it, up close */
  flowers: number;
}
export const LEAFY: Growth = { near: [0.42, 1, 0.52], plain: [0.5, 1, 0.47], more: 15, stay: 4, hangs: 0.5, sweeps: 0, bends: 0.4, dome: 1.1, under: 0.75, out: 0.5, flowers: 0 };
/** up along the trunk, as a poplar's: its tufts are smaller, so there are fewer on each */
export const UPRIGHT: Growth = { ...LEAFY, near: [0.5, 0.85, 0.5], plain: [0.6, 0.85, 0.45], more: 8, stay: 3, hangs: 0, sweeps: 0.5, under: 0.35, pointed: true, out: 0.45 };
/** nothing but flowers */
export const IN_BLOOM: Growth = { ...LEAFY, near: [0.3, 0.95, 0.62], plain: [0.42, 1, 0.55], more: 0, stay: 0, hangs: 0.45, bends: 0.1, dome: 1, under: 0.9, out: 0.5, flowers: 9 };

/** the outline of a leaf up one side, between its stalk and its tip: how far along it is, and how far out for how wide it is. A plain one has a single corner there */
const SIDE: V2[] = [[0.25, 0.82], [0.7, 0.95]];
const PLAIN: V2 = [0.55, 1.1];
/** how light it is at its stalk and at its tip, and how much one half differs from the other. It's folded along its middle, by this much for how wide it is: a flat one would be as thin as a hair from the side */
const [STALK, TIP, HALF, FOLD] = [0.7, 1.13, 0.06, 0.15];
/** how light the leaves are, and the dome under them */
const [LIGHT, UNDER] = [1.06, 0.89];
/** A dome lies on the skin of its bough, level with those next to it: each round for itself, they'd make the crown a heap of lumps. By this much it's still as far in or out as it is from further off. */
const UNEVEN = 0.35;
/** Nor is a bough as smooth as a balloon: it goes in and out by this much, in waves that go these ways, so close together. They're the same for all that's on it. */
const WAVES = 0.45;
const GO: V3[] = [[24, 9, -16], [-13, 31, 10], [8, -15, 27]];
/** where the ring of corners in between is */
const BETWEEN = 0.6;
/** Leaves begin this far inside the dome, so that only their ends show. They stand out from it this steeply in its middle, and by so much less at its rim (radians) */
const SUNK = 0.1;
const [STEEP, FLATTER] = [0.85, 0.3];
/** on the very top of a slim crown they all stand up instead, as at the end of a shoot */
const [SHOOT, SHOOTS] = [0.9, 0.8];
/** the ones in between begin from the first of these to both together, as they're further from the middle of it: a little nearer to that from further off */
const AMONG: V2 = [0.04, 0.66];
const NEARER = 0.1;
/** how big a flower is for how big its tuft is, how far over the dome, and how much it leans any way */
const [BLOOM, OVER, LEANS] = [0.26, 0.05, 0.5];
/** nothing can stand out of a tuft further than this */
const FURTHEST = 127 * RAISED;
const held = (z: number) => Math.max(-FURTHEST, Math.min(FURTHEST, z));
/** which way a spot in a tuft is lit from: a little rounder than the tuft */
const softly = ([x, y]: V3): V3 => {
  const k = SOFTLY_ROUND[0] / Math.max(Math.hypot(x, y), SOFTLY_ROUND[1]);
  return [x * k, y * k, 1];
};
const rounded = (v: V3) => v.map((x) => Math.round(x * 127) / 127) as V3;

/**
 * A tuft from near by: a dome, and leaves all over it that grow out of it. Each of the six at its edge has its own part of the tuft in
 * the next shape but one, with so many `points` to a leaf. Up close they're small, with a round outline, and there are more of them, or
 * flowers, which shrink into the dome on the way. Without `near` they're plainer, and those at the edge fold down into their parts.
 */
export function bunch(g: Leafage, { at, n: faces, axis: grows, size, next, shade, seed, of = Of.Leaves, sinks = 0, tall = 1, top = 0, mass, usual = size }: Tuft, points: number, near: boolean, { near: small, plain: large, more, stay, hangs, sweeps, bends, dome: wide, under, pointed, out, flowers }: Growth) {
  // as the graphics card has them, or some leaves would jump where the next shape takes over
  const [facing, axis] = [rounded(faces), rounded(grows)];
  // from here on it's all so far aside, up and out from the middle of the tuft
  const n = unit(facing);
  const aside = unit(cross(axis, n));
  const up = cross(n, aside);
  const inTuft = (v: V3): V3 => [dot(v, aside), dot(v, up), dot(v, n)];
  const inCrown = ([x, y, z]: V3, from: V3 = [0, 0, 0]): V3 => [from[0] + aside[0] * x + up[0] * y + n[0] * z, from[1] + aside[1] * x + up[1] * y + n[1] * z, from[2] + aside[2] * x + up[2] * y + n[2] * z];
  const UPWARD = inTuft([0, 1, 0]);
  const falls = inTuft(unit([n[0], -0.35, n[2]]));
  const hung = hangs * (1 - top);
  const sweep = Math.max(sweeps, SHOOTS * top);

  const deep = UNEVEN * skinBy(mass!, at, [aside, up, n]).far(0, 0);
  const skin = skinBy(mass!, at, [aside, up, n], out * usual);
  /** a spot of the tuft, so far aside from its middle: nearer if the bough isn't that wide */
  const spot = (x: number, y: number): V2 => {
    const k = skin.within(x, y);
    return [x * k, y * k];
  };
  const waves = GO.map((way) => [dot(way, at), ...inTuft(way)]);
  /** how far out the dome is there */
  const high = (x: number, y: number, r = Math.hypot(x, y / tall) / (size * wide)) => {
    const z = skin.far(x, y);
    const wave = waves.reduce((sum, [from, a, b, c], i) => sum + Math.sin(from + a * x + b * y + c * z + i * 2), 0) / GO.length;
    return held(z + WAVES * usual * wave - deep - under * size * (pointed ? (r * (r + 1)) / 2 : r ** 4));
  };
  /** and which way it faces */
  const slopes = (x: number, y: number) => {
    const [d, z] = [size * 0.1, high(x, y)];
    return unit([(z - high(x + d, y)) / d, (z - high(x, y + d)) / d, 1]);
  };

  const light = soften(shade, LEFT_TO_SOFTEN) / shade;
  /** what's in the tuft once it's flat: its color so far up, and as light as the rim is there */
  const flat = (y: number, k = 1.05) => tint(shade * k * (1 + 0.16 * y));
  const ring = rim(seed, points);
  const dome = g.raised(at, facing, axis, seed, of, near ? Goes.Dome : Goes.Flattens, sinks);
  const round = (out: number) =>
    ring.map(({ x, y, k }) => {
      const [a, b] = spot(x * wide * out * size, y * wide * out * size * tall);
      return dome(a, b, high(a, b, out), UNDER * light, flat(y * out, k), x * out * next, y * out * next * tall);
    });
  const [mid, edge] = [dome(0, 0, high(0, 0), UNDER * light, flat(0), 0, 0), round(1)];
  if (pointed) g.fan(mid, edge);
  else {
    const between = round(BETWEEN);
    g.fan(mid, between);
    for (let i = 0; i < edge.length; i++) {
      const j = (i + 1) % edge.length;
      g.tri(between[i], edge[i], edge[j]);
      g.tri(between[i], edge[j], between[j]);
    }
  }

  const folds = g.raised(at, facing, axis, seed, of, Goes.Folds, sinks);
  const snow = smooth(0.05, 0.75, n[1]);
  /** a corner that stays where it is, and where it is by the time the next shape takes over. It's lit as if the tuft were round */
  const still = (p: V3, out: number, color: V3, to: V3, outTo: number, lies = to) => g.leaf(inCrown(p, at), unit(inCrown(softly(lies))), out, color, of, snow, inCrown(to, at), outTo);

  for (let i = 0; i < LEAVES + more; i++) {
    const luck = (k: number) => noise(seed + i * 1.7 + k * 3.1) - 0.5;
    const isEdge = i < LEAVES;
    const nth = (k: number) => Math.floor(((i - LEAVES + k) * stay) / more);
    /** there's one in the next shape too */
    const stays = isEdge || nth(1) > nth(0);
    if (!near && !stays) continue;
    /** how far out it is, and where it begins, now and then; and the middle of its part of the rim */
    const u = isEdge ? 1 : Math.sqrt((i - LEAVES + 0.5) / more);
    const from = isEdge ? small[2] : AMONG[0] + AMONG[1] * u;
    const fromThen = isEdge ? large[2] : Math.max(AMONG[0], from - NEARER);
    const tip: V2 = isEdge ? onRim(ring, i + 0.52) : [0, 0];
    const a = isEdge ? Math.atan2(tip[1], tip[0]) + luck(1) * 0.42 : seed + i * 2.39996 + luck(1) * 0.8;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const rise = STEEP - FLATTER * u + SHOOT * top * u + luck(2) * 0.35;
    // out of the dome, as that faces where it begins
    const upright = slopes(...spot(c * from * size, s * from * size * tall));
    const away = unit(plus([c, s, 0], falls, 0.3 * hung));
    const lying = unit(plus(away, upright, -dot(away, upright)));
    const goes = unit(plus(plus(lying.map((v) => v * Math.cos(rise)) as V3, upright, Math.sin(rise)), UPWARD, -0.25 * hung * u));
    const way = unit(plus(UPWARD.map((v) => v * sweep) as V3, goes, 1 - sweep));
    // it may be turned a little about its middle
    const turn = luck(3) * 0.6;
    const level = unit([-way[1], way[0], 0]);
    const over = plus([level[0] * Math.sin(turn), level[1] * Math.sin(turn), 0], cross(way, level), Math.cos(turn));
    const side = cross(over, way);
    /** a spot on it, so far along it and out to a side */
    const leaf = ([long, wide]: Leaf, from: number) => {
      const r = from * (1 + luck(8) * 0.5);
      const l = size * long * (1 + luck(4) * 0.5);
      const w = l * wide * (0.5 + luck(5) * 0.14);
      const [x, y] = spot(c * r * size, s * r * size * tall);
      const stalk: V3 = [x, y, high(x, y) - SUNK * size];
      return (along: number, across: number): V3 => plus(plus(plus(stalk, way, along * l), side, across * w), over, FOLD * Math.abs(across) * w - bends * l * along * along);
    };
    const own = LIGHT * light * (1 + luck(6) * 0.32);
    // those in between don't get as large as the ones at the edge
    const later = leaf(isEdge ? large : [(large[0] + small[0]) / 2, large[1], 0], fromThen);
    const here = near ? leaf(small, from) : later;
    /** how light it is there, where that is on the plain one, and in the tuft */
    const corner = (along: number, across: number, k: number, [x, y]: V2, [along2, across2]: V2 = [along, across]) => {
      const p = here(along, across);
      const color = flat(y);
      if (!near) return folds(...p, own * k, color, x * next, y * next * tall);
      const then = stays ? later(along2, across2) : here(0, 0);
      const to: V3 = stays ? [then[0], then[1], held(then[2])] : then;
      const outTo = isEdge ? next * Math.hypot(x, y * tall) : 0;
      return still(p, along * size * small[0], [color[0] * own * k, color[1] * own * k, color[2] * own * k], to, outTo, stays ? to : p);
    };
    const stalk = corner(0, 0, STALK, [0, 0]);
    const end = corner(1, 0, TIP, tip);
    for (const s of [1, -1]) {
      const cut: V2 = isEdge ? onRim(ring, i + (s > 0 ? 1 : 0)) : [0, 0];
      const spot: V2 = [PLAIN[0], s * PLAIN[1]];
      const row = near ? SIDE.map(([along, across]) => corner(along, s * across, 1 + s * HALF, cut, spot)) : [corner(...spot, 1 + s * HALF, cut)];
      const all = [stalk, ...row, end];
      for (let j = 2; j < all.length; j++) g.tri(all[0], all[s > 0 ? j : j - 1], all[s > 0 ? j - 1 : j]);
    }
  }

  const color = tint(shade);
  for (let i = 0; near && i < flowers; i++) {
    const luck = (k: number) => noise(seed + i * 2.3 + k * 3.7) - 0.5;
    const r = Math.sqrt((i + 0.4) / flowers) * wide;
    const a = seed * 1.3 + i * 2.39996 + luck(1) * 0.7;
    const foot = spot(Math.cos(a) * r * size, Math.sin(a) * r * size * tall);
    const mid: V3 = [...foot, high(...foot) + OVER * size];
    const over = slopes(...foot);
    const own = LIGHT * light * (1 + luck(5) * 0.24);
    flower(unit([over[0] + luck(4) * LEANS, over[1] + luck(3) * LEANS, over[2]]), BLOOM * size * (1 + luck(6) * 0.4), luck(7) * 6, (p, out, tone) => still(plus(mid, p), out, [color[0] * own * tone[0], color[1] * own * tone[1], color[2] * own * tone[2]], [mid[0] * 0.9, mid[1] * 0.9, mid[2] * 0.9], 0, mid)).forEach((ring) => g.fan(ring[0], ring.slice(1), false));
  }
}

const PETALS = 5;
/** the corners round a petal: how far round from its middle, how far out, and how much further up */
const PETAL: V3[] = [[-0.46, 0.6, 0.16], [-0.26, 1, 0.3], [0.26, 1, 0.3], [0.46, 0.6, 0.16]];
/** a flower is darker and redder in its middle */
const EYE: V3 = [0.84, 0.56, 0.62];
const BRIGHT: V3 = [1.1, 1.1, 1.1];
/** A flower that looks this way, `size` big: the corners of each of its petals, from the middle on round it. `put` lays one so far from there. */
function flower(faces: V3, size: number, turn: number, put: (p: V3, out: number, tone: V3) => number) {
  const one = unit(cross(faces, [0, 1, 0]));
  const two = cross(faces, one);
  const mid = put([0, 0, 0], 0, EYE);
  return Array.from({ length: PETALS }, (_, i) => [
    mid,
    ...PETAL.map(([round, out, higher]) => {
      const a = turn + (i / PETALS) * TURN + round;
      return put(plus(plus([faces[0] * higher * size, faces[1] * higher * size, faces[2] * higher * size], one, Math.cos(a) * out * size), two, Math.sin(a) * out * size), out * size, BRIGHT);
    }),
  ]);
}
