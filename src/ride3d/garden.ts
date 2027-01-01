/**
 * What people plant, each for a plant 1 m tall (the woods are in crowns.ts): fruit trees and cherries, hedges, bushes in flower,
 * palms, and what grows by the water.
 */
import { draw, evergreen, leafy, leaves, stem, type Habit, type Leafy, type Level, type Look, type Pine, type Shade, type Wood } from './crowns';
import { apart, BARK, blots, bough, dot, fromTip, Goes, hearts, length, noise, Of, patch, plus, rosette, round, SINK, sprigs, TURN, unit, UP, type Leafage, type Mass, type Sprig, type Trunk, type V3 } from './leafage';
import { along, clippedTo, domed, fivePetals, head, moundOf, rose, shrub, type Clipped, type Shrub } from './shrubs';
import { IN_BLOOM, LEAFY, UPRIGHT } from './upClose';

/** `n` masses in a ring, none quite like the next: how high up and how far out, and how far each reaches, sideways and up */
const ring = (n: number, y: number, out: number, [a, b]: [number, number], seed: number): Mass[] =>
  Array.from({ length: n }, (_, i) => {
    const k = seed + i * 3.1;
    const turn = seed + ((i + (noise(k) - 0.5) * 0.5) / n) * TURN;
    const [far, size] = [out * (0.85 + noise(k + 1) * 0.3), 0.85 + noise(k + 2) * 0.3];
    return { at: [Math.cos(turn) * far, y + (noise(k + 3) - 0.5) * 0.08, Math.sin(turn) * far], r: [a * size, b * size, a * size] };
  });
const mass = (x: number, y: number, z: number, a: number, b: number, c = a): Mass => ({ at: [x, y, z], r: [a, b, c] });

// ------------------------------------------------------------------ trees

const ORCHARD = [mass(0, 0.82, 0, 0.2, 0.13), ...ring(5, 0.62, 0.25, [0.19, 0.14], 4)];
const APPLE: Trunk = { top: 0.5, thick: 0.042, flare: 0.5, color: [0.13, 0.07, 0.042] };

/** wide and flat, like an umbrella */
const SPREADING = [mass(0.02, 0.87, 0, 0.21, 0.1), ...ring(5, 0.73, 0.29, [0.2, 0.11], 2), ...ring(5, 0.57, 0.42, [0.15, 0.085], 7)];
const CHERRY: Trunk = { top: 0.42, thick: 0.045, flare: 0.8, color: [0.075, 0.035, 0.032] };

/** a slim column of leaves, nearly from the ground up to a point: each part of it goes well into the next, or it would look like balls on top of each other */
const COLUMN = [0.046, 0.068, 0.08, 0.085, 0.085, 0.082, 0.076, 0.067, 0.055, 0.04, 0.022].map((r, i): Mass => {
  const a = i * 2.4;
  return mass(Math.cos(a) * r * 0.17, 0.13 + i * 0.081, Math.sin(a) * r * 0.17, r * 0.94, i ? 0.105 : 0.075);
});
const POPLAR: Trunk = { top: 0.55, thick: 0.02, flare: 0.5, color: BARK };

const WILLOW: Trunk = { top: 0.66, thick: 0.05, flare: 0.7, color: [0.13, 0.08, 0.05] };
/** where its boughs go, and what's dark inside */
const RIBS = ring(6, 0.82, 0.17, [0.13, 0.06], 3);
/** A willow is a fountain: soft clumps of leaves on strands that rise from its top, swing out and hang, smaller and smaller, nearly to the ground. The first ones are the innermost, before they're spread out by where they hang. */
const STRANDS = apart(
  Array.from({ length: 92 }, (_, i) => {
    const s = 17 + i * 5.3;
    const [u, a] = [Math.sqrt((i + 0.5) / 92), i * 2.39996 + (noise(s + 4) - 0.5) * 0.12];
    const top = 0.93 - 0.1 * u * u + (noise(s + 1) - 0.5) * 0.03;
    const long = Math.min(top - 0.1, (0.3 + 0.42 * u) * (0.66 + noise(s + 2) * 0.6));
    const [from, to] = [0.015 + 0.17 * u, 0.14 + 0.25 * u + (noise(s) - 0.5) * 0.05];
    /** `t` of the way down it, 0…1 */
    const at = (t: number): V3 => {
      const out = from + (to - from) * Math.sin(Math.min(1, t / 0.55) * (Math.PI / 2));
      return [Math.cos(a) * out, top + 0.05 * u * Math.sin(Math.min(1, t / 0.4) * Math.PI) - long * t ** 1.45, Math.sin(a) * out];
    };
    return { at, long, out: [Math.cos(a), 0, Math.sin(a)] as V3, wide: 0.054 * (0.85 + noise(s + 3) * 0.3), light: 0.8 + 0.12 * u, seed: s, p: at(0.7) };
  }),
);
/** how many of them there are in each shape */
const HANG = [STRANDS.length, STRANDS.length, STRANDS.length, 46, 24];
/** how far down a strand each of its clumps is: closer and closer */
const CLUMPS = Array.from({ length: 6 }, (_, j) => 1 - (1 - (j + 0.4) / 6) ** 1.25);
/** how wide one is, so far down it */
const tapers = (t: number) => 1.36 - 0.84 * t ** 0.85;
/** what's left of a strand from further off: the clump it has grown from, and the first and the last of those whose room it takes up */
type Grown = [on: number, first: number, last: number];
/** Only those that hang straight down have grown into one or two. That's not in the same places on each strand, or you'd see a band all round it. */
const GROWN: Grown[][] = [
  [[0, 0, 0], [1, 1, 1], [2, 2, 3], [4, 4, 5]],
  [[0, 0, 0], [1, 1, 1], [2, 2, 2], [4, 3, 5]],
  [[0, 0, 0], [1, 1, 1], [4, 2, 5]],
];
/** the clumps that grow long */
const GROWS = CLUMPS.map((_, j) => GROWN.some((all) => all.some(([on, first, last]) => on === j && last > first)));
/** what each strand is made of in one of those shapes: in the last ones they're all alike */
const grownIn = (level: Level, i: number) => GROWN[level > 2 ? 2 : i % GROWN.length];
/** the first one lies flat on top: from further off it leans up to you, and would stick out if it didn't sink in by so many steps */
const SUNK = 3;
/** how light a clump is at its end, and how dark where it begins */
const ENDS = 0.12;

function hang(g: Leafage, level: 0 | 1 | 2 | 3 | 4, next: Level) {
  // the last shape has none
  const [n, then] = [HANG[level], next > 4 ? 0 : HANG[next]];
  STRANDS.slice(0, n).forEach(({ at, out, long, wide, light, seed }, i) => {
    const goes = (t: number) => unit(plus(at(t + 0.08), at(Math.max(0, t - 0.08)), -1));
    const clumps = CLUMPS.map((t, j) => {
      const big = tapers(t) * (0.9 + noise(seed + j * 1.7) * 0.2);
      const tall = (((CLUMPS[j + 1] ?? 1.05) - t) * long * 1.25) / (wide * big);
      const axis = goes(t);
      const steep = Math.max(0, -axis[1]);
      // it faces up near the top, and out where it hangs. Its end sticks out a little, but not that of one that grows long
      const faces = unit([out[0] * (0.25 + steep), 1.15 - 0.9 * steep, out[2] * (0.25 + steep)]);
      return {
        at: at(t),
        axis,
        n: GROWS[j] ? unit(plus(faces, axis, -dot(faces, axis))) : faces,
        size: wide * big,
        // the first would stick up at the very top
        tall: j ? Math.max(1.2, Math.min(1.1 + t * 4, tall)) : 1,
        shade: light * (0.84 + 0.32 * t) * (0.94 + noise(seed + j * 3) * 0.12),
        seed: seed + j,
      };
    });
    if (level < 1) return clumps.forEach((c) => rosette(g, { ...c, next: c.size }, 2, 1, ENDS));
    /** its corners, for a clump that lies so far on from where it's drawn, and is so many times as wide */
    const edge = (j: number, from = j, wider = 1) => {
      const { at, size, tall, seed, shade } = clumps[j];
      const on = Math.sign(j - from) * length(plus(at, clumps[from].at, -1));
      return fromTip(seed).map(({ x, y, k }) => ({ x: x * size * wider, y: on + y * size * tall, k: shade * k * (1 + ENDS * y) }));
    };
    /** the lower half of the last of them, and the upper half of the first: so its tip stays where it was */
    const grown = ([on, first, last]: Grown, strands: number) => {
      const [low, high] = [last, first].map((j) => edge(j, on, Math.sqrt(STRANDS.length / strands)));
      return low.map((c, k) => (k > 1 && k < 5 ? high[k] : c));
    };
    const later = (j: number) => {
      const piece = i < then && grownIn(next, i).find(([on]) => on === j);
      return piece ? grown(piece, then) : undefined;
    };
    if (level < 2) return clumps.forEach((c, j) => patch(g, { ...c, sinks: j || next < 2 ? 0 : SUNK }, edge(j), next < 2 ? edge(j) : later(j)));
    for (const piece of grownIn(level, i)) {
      const [on] = piece;
      const c = clumps[on];
      patch(g, on ? c : { ...c, at: plus(c.at, c.n, -SUNK * SINK) }, grown(piece, n), later(on));
    }
  });
}
/** what's left of it from far off: it grows from inside, out of sight behind the strands, before they go */
const WILLOW_CROWN = [mass(0, 0.82, 0, 0.3, 0.13), mass(0.18, 0.5, 0.1, 0.2, 0.28), mass(-0.18, 0.52, -0.08, 0.2, 0.28)];
const INSIDE = [0, 0, 0, 0, 0.85, 1.25, 1.25, 1.25];
const willow = draw((g, level, next) => {
  if (typeof level !== 'number') blots(g, [mass(0, 0.86, 0, 0.33, 0.13), ...ring(level === 'shade' ? 7 : 3, 0.55, 0.3, [0.12, 0.28], 5)], 4, 2, 1.1);
  else {
    if (next > 3) blots(g, WILLOW_CROWN, 21, 1, INSIDE[level], 0.82, Of.Leaves, INSIDE[next]);
    if (level > 4) return;
    hang(g, level as 0, next);
    hearts(g, [mass(0, 0.81, 0, 0.25, 0.075)], 0, 1, 1, 0.5);
  }
  stem(WILLOW, RIBS)(g, level as Shade, next);
});

/** a palm's trunk leans, more so further up */
const PALM_TOP: V3 = [0.13, 0.85, 0];
const onPalm = (u: number): V3 => [PALM_TOP[0] * u * u, PALM_TOP[1] * u, 0];
const FRONDS = Array.from({ length: 17 }, (_, i) => {
  // younger ones stand up in the middle
  const young = i > 10;
  const s = i * 4.7;
  return {
    turn: young ? ((i - 11 + 0.3) / 6) * TURN : ((i + (noise(s) - 0.5) * 0.4) / 11) * TURN,
    long: (young ? 0.36 : 0.47) * (0.9 + noise(s + 1) * 0.2),
    rise: young ? 0.35 : 0.2 + (i % 2) * 0.09,
    fall: young ? 0.24 : 0.36 + noise(s + 2) * 0.1,
    light: young ? 1.08 : 0.84 + noise(s + 3) * 0.2,
  };
});
/** how many leaflets there are to each side of a frond: as many in the next shape, or half, when two of them have grown together */
const LEAFLETS = [16, 8, 8, 4, 2];
/** what's left of its fronds in the last shape */
const PALM_CROWN = [mass(PALM_TOP[0], 0.83, 0, 0.4, 0.15)];
function fronds(g: Leafage, level: 0 | 1 | 2 | 3 | 4, next: Level) {
  const [n, then] = [LEAFLETS[level], LEAFLETS[next] ?? 0];
  for (const { turn, long, rise, fall, light } of FRONDS) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const rib = (t: number): V3 => {
      const out = long * (t - 0.18 * t * t);
      return [PALM_TOP[0] + c * out, PALM_TOP[1] + rise * t - fall * t * t, PALM_TOP[2] + s * out];
    };
    /** one of `of` leaflets: where it begins and ends on its rib, and its tip. It points on along the frond, and hangs */
    const leaflet = (i: number, of: number, side: number): V3[] => {
      const [a, b, end] = [(i + 0.1) / of, (i + 1.12) / of, Math.min(1.06, (i + 1.9) / of + 0.02)];
      const w = (of < 8 ? 0.115 : 0.095) * Math.sin(Math.min(1, 0.16 + ((i + 0.7) / of) * 0.94) * Math.PI) ** 0.7;
      const p = rib(Math.min(1, end));
      return [rib(a), rib(Math.min(1, b)), [p[0] - s * side * w, p[1] - w * 0.55, p[2] + c * side * w]];
    };
    const put = (p: V3, side: number, k: number, to: V3) => g.put(p, unit([c * 0.35 - s * side * 0.55, 0.85, s * 0.35 + c * side * 0.55]), light * k, { uv: [side, p[1] * 4], snow: 0.8, to });
    for (const side of [-1, 1])
      for (let i = 0; i < n; i++) {
        const [a, b, tip] = leaflet(i, n, side);
        const by = then ? leaflet(Math.floor((i * then) / n), then, side) : [PALM_TOP, PALM_TOP, PALM_TOP];
        // each of two is half of the one they grow into
        const half = plus(by[0], plus(by[1], by[0], -1), 0.5);
        const [toA, toB] = n > then ? (i % 2 ? [half, by[1]] : [by[0], half]) : by;
        const [x, y, z] = [put(a, side * 0.3, 0.8, toA), put(b, side * 0.3, 0.88, toB), put(tip, side, 1.12, by[2])];
        if (side > 0) g.tri(x, z, y);
        else g.tri(x, y, z);
      }
  }
}
const PALM_BARK: V3 = [0.27, 0.17, 0.095];
const palm = draw((g, level, next) => {
  if (typeof level === 'number' && next > 4) blots(g, PALM_CROWN, 3, 1, level > 4 ? 1.1 : 0, 0.95, Of.Leaves, 1.1);
  if (level === 6) return;
  const rings = level === 0 ? 11 : level === 1 ? 6 : level === 2 ? 4 : 2;
  const sides = level === 0 ? 7 : level === 1 ? 5 : 2;
  for (let i = 0; i < rings; i++) {
    const [a, b] = [i / rings, (i + 1) / rings];
    const thick = (u: number) => 0.026 - 0.009 * u + 0.012 * Math.exp(-u * 14);
    // each ring sticks out a little over the next
    const from = plus(onPalm(a), UP, i ? 0 : -0.04);
    bough(g, { from, to: onPalm(b), thick: [thick(a) * (sides > 2 ? 0.88 : 1), thick(b)], next: next > 5 ? [0, 0] : undefined, color: i % 2 && level !== 0 ? [0.22, 0.135, 0.075] : PALM_BARK }, sides, 1);
  }
  if (typeof level !== 'number') return fronds(g, level === 'shade' ? 3 : 4, level === 'shade' ? 3 : 4);
  fronds(g, level as 0, next);
  if (level < 3) for (let i = 0; i < 4; i++) round(g, { at: [PALM_TOP[0] + Math.cos(i * 1.6) * 0.036, PALM_TOP[1] - 0.026, Math.sin(i * 1.6) * 0.036], n: unit([Math.cos(i * 1.6), 0.2, Math.sin(i * 1.6)]), axis: UP, size: 0.024, next: level < 2 ? 0.024 : 0, shade: 0.9, seed: i, of: Of.Second }, level ? 6 : 12, 6);
});

/** a garden pine leans this way and that, and its needles are clipped into clouds: where they are along its trunk, and how far out */
const onPine = (u: number): V3 => [Math.sin(u * 4) * 0.13, u * 0.84, Math.sin(u * 2.6 + 0.4) * 0.05 - 0.02];
const CLOUDS = Array.from({ length: 7 }, (_, i) => {
  const [u, a] = [0.4 + i * 0.1, i * 2.3];
  const out = i === 6 ? 0 : 0.31 - u * 0.13;
  const s = 0.205 - u * 0.075;
  const p = plus(onPine(Math.min(1, u)), [Math.cos(a) * out, 0.045, Math.sin(a) * out]);
  return { u, cloud: mass(p[0], p[1], p[2], s, s * 0.34) };
});
const PINE_BARK: V3 = [0.14, 0.066, 0.04];
const pineWood: Wood = (g, level, next) => {
  const near = level === 0 || level === 1;
  const steps = near ? 7 : 3;
  const thick = (u: number) => 0.042 - 0.03 * u + 0.02 * Math.exp(-u * 12);
  for (let i = 0; i < steps; i++) bough(g, { from: i ? onPine(i / steps) : [onPine(0)[0], -0.04, onPine(0)[2]], to: onPine((i + 1) / steps), thick: [thick(i / steps), thick((i + 1) / steps)], next: next > 5 ? [0, 0] : undefined, color: PINE_BARK }, level === 0 ? 7 : level === 1 ? 5 : 2, 1);
  if (level === 4 || level === 'far shade') return;
  for (const { u, cloud } of CLOUDS.slice(0, 6)) bough(g, { from: onPine(u - 0.1), to: plus(cloud.at, UP, -0.02), thick: [0.014, 0.008], next: level === 3 ? [0, 0] : undefined, bent: -0.01, color: PINE_BARK }, level === 0 ? 4 : 2, 1);
};

/** the tall one in the middle of a village, which stands still, as there are lights on it (ember/village.ts) */
export const FIR: Pine = { seed: 6, r: 0.27, h: 0.95, base: 0.08, tiers: 8, boughs: 14 };

// ------------------------------------------------------------------ hedges and bushes

/** a length of hedge along z, 1.6 m long and 0.9 wide: they go on into each other */
const LENGTH: Clipped = { ...mass(0, 0.45, 0, 0.44, 0.55, 0.8), box: 7, ends: 16, slim: 0.12 };

/** a length of tea along z, clipped low and round, 3.6 m long and 2.4 wide */
const TEA: Clipped = { ...mass(0, 0.42, 0, 1.18, 0.56, 1.8), box: 3.4, ends: 8 };

const MOUND = [mass(0, 0.64, 0, 0.33, 0.34), ...ring(5, 0.36, 0.33, [0.3, 0.41], 5)];
const LOW_MOUND = [mass(0, 0.6, 0, 0.42, 0.36), ...ring(6, 0.38, 0.42, [0.33, 0.35], 9)];

/** leaves on a wall that faces +z: thick at its foot, with arms further up */
const ON_WALL = [mass(-0.18, 0.12, 0, 0.3, 0.18, 0.08), mass(0.22, 0.16, 0, 0.26, 0.2, 0.08), mass(-0.04, 0.36, 0, 0.24, 0.2, 0.075), mass(0.2, 0.52, 0, 0.13, 0.19, 0.06), mass(-0.22, 0.58, 0, 0.15, 0.2, 0.065), mass(-0.12, 0.82, 0, 0.1, 0.17, 0.05), mass(0.12, 0.78, 0, 0.07, 0.12, 0.045)];

/** a length of vines along z, trained on wires, 1.1 m long, and the bunches of grapes that hang below them */
const TRAINED = [mass(0.02, 0.76, -0.4, 0.15, 0.17, 0.2), mass(-0.03, 0.8, -0.13, 0.14, 0.18, 0.2), mass(0.03, 0.75, 0.14, 0.15, 0.17, 0.2), mass(-0.02, 0.79, 0.41, 0.14, 0.17, 0.2)];
const BUNCHES = apart(
  Array.from({ length: 10 }, (_, i): Sprig => {
    const [side, z] = [i % 2 ? 1 : -1, -0.48 + (i / 9) * 0.96];
    return { p: [side * (0.1 + noise(i) * 0.05), 0.55 + noise(i + 4) * 0.07, z], n: unit([side, 0.1, 0]), axis: [0, -1, 0], size: 0.05 * (0.85 + noise(i + 8) * 0.3), shade: 0.9 + noise(i + 2) * 0.2 };
  }),
);
const vine = draw(function* (g, level, next) {
  yield* leaves(g, level, next, {
    masses: TRAINED,
    seed: 41,
    tufts: 110,
    coarse: true,
    twigs: 40,
    wood: (to, l, then) => {
      for (const z of [-0.27, 0.27]) bough(to, { from: [0, -0.04, z], to: [0.02, 0.66, z + 0.05], thick: [0.03, 0.018], next: then > 5 ? [0, 0] : undefined, bent: 0.02 }, l === 0 || l === 1 ? 4 : 2, l === 0 || l === 1 || l === 2 ? 2 : 1);
    },
    last: { 6: [[mass(0, 0.78, -0.27, 0.17, 0.19, 0.3), mass(0, 0.78, 0.27, 0.17, 0.19, 0.3)], 1.5] },
    shade: 1.5,
  });
  if (typeof level !== 'number' || level > 4) return;
  const n = [10, 10, 8, 5, 3];
  sprigs(g, BUNCHES, 5, { n: n[level], next: next > 4 ? 0 : n[next], make: (to, t) => rosette(to, { ...t, of: Of.Second, tall: 1.7 }, level < 2 ? 2 : 1, next < 2 ? 2 : 1, -0.2) });
});

/** Reeds, some with a brown head: `n` blades, each a kite that turns toward you. */
const REEDS = apart(
  Array.from({ length: 44 }, (_, i) => {
    const [a, out] = [i * 2.4, Math.sqrt(i / 44) * 0.42];
    return { p: [Math.cos(a) * out, 0, Math.sin(a) * out] as V3, tall: 0.62 + noise(i * 1.9) * 0.36, lean: (noise(i * 3.1) - 0.5) * 0.42, seed: i * 2.7 };
  }),
);
const reeds = draw((g, level, next) => {
  const count = { 0: 44, 1: 44, 2: 44, 3: 34, 4: 18, 5: 8, 6: 8, 7: 4, shade: 10, 'far shade': 5 };
  const [n, then] = [count[level], count[next]];
  const wide = (k: number) => 0.02 * Math.sqrt(44 / k);
  REEDS.slice(0, n).forEach(({ p, tall, lean, seed }, i) => {
    const stays = i < then || typeof level !== 'number';
    const put = g.tuft(plus(p, UP, tall / 2), unit([p[0], 0.4, p[2]]), unit([Math.cos(seed) * lean, 1, Math.sin(seed) * lean]), seed, Of.Leaves, 0, Goes.Strand);
    const [w, to] = [wide(n), stays ? wide(then) : 0];
    const k = 0.82 + noise(seed + 1) * 0.3;
    const at = (x: number, y: number, light: number) => put(x * w, y * tall, k * light, x * to, stays ? y * tall : -tall / 2);
    const [foot, tip, left, right] = [at(0, -0.55, 0.66), at(0, 0.5, 1.12), at(-1, -0.12, 0.95), at(1, -0.12, 0.88)];
    g.tri(foot, right, tip);
    g.tri(foot, tip, left);
  });
  if (typeof level !== 'number') return;
  const heads = [6, 6, 6, 6, 6, 3, 3, 3];
  for (let i = 0; i < heads[level]; i++) {
    const { p, tall, seed } = REEDS[i * 2 + 1];
    const up = tall + 0.1;
    if (level < 3) bough(g, { from: plus(p, UP, 0.1), to: plus(p, UP, up), thick: [0.007, 0.005], next: next > 2 ? [0, 0] : undefined, color: [0.16, 0.19, 0.05] }, 2, 1);
    const put = g.tuft(plus(p, UP, up), unit([p[0], 0.2, p[2]]), UP, seed, Of.Second, 0, Goes.Strand);
    const [w, h] = [0.02, 0.075];
    const there = i < heads[next] ? 1 : 0;
    const [a, b, c, d] = [[-w, -h], [w, -h], [w * 0.8, h], [-w * 0.8, h]].map(([x, y]) => put(x, y, 1 + y * 2, x * there, y * there));
    g.tri(a, b, c);
    g.tri(a, c, d);
  }
});

/** the same to the left as to the right, or to one end as to the other */
const both = (...all: number[]) => [...all.map((v) => -v).reverse(), ...all.filter((v) => v)];
/** rows from side to side over a hedge, closer together where it's rounded */
const hedge = { skin: clippedTo(LENGTH), net: [along(LENGTH, both(0.2, 0.6, 0.88, 0.97), both(0, 0.32, 0.66, 0.8, 0.95, 1.35, 1.85, 2.3)), along(LENGTH, both(0, 0.95), both(0.62, 0.79, 1, 2.3)), along(LENGTH, both(0.95), both(0.78, 2.3))], seed: 31, leaves: { n: 420, long: 0.09, wide: 0.6, stands: 0.6, up: 0.45 } } satisfies Shrub;
/** how many roses there are on a length of it, from full of them to nearly none, and how many looks there are for each: you'd see it if the same one came again and again */
export const ROSES = [40, 31, 22, 13, 5];
export const ROSES_VARY = 2;
/** and over a row of tea */
const ROW: Shrub['net'] = [along(TEA, both(0, 0.7, 0.86, 0.95), both(0, 0.5, 0.8, 1.1, 1.45, 1.85, 2.25, 2.6)), along(TEA, both(0.75, 0.95), both(0.5, 0.95, 1.6, 2.5)), along(TEA, both(0.85), both(0.6, 1.2, 2.5))];
/** rows round what's clipped round */
const rounded = (...paint: [fan?: number, fine?: number]): Shrub['net'] => [domed([0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.85, 2.25, 2.65, 3.05], 18, ...paint), domed([0, 0.55, 1.1, 1.7, 2.35, 3], 10, ...paint), domed([0, 0.9, 1.8, 2.8], 6, ...paint)];
const mounded = (masses: Mass[], seed: number): Pick<Shrub, 'skin' | 'net' | 'seed'> => ({ skin: moundOf(masses, [0, 0.3, 0]), net: [domed([0, 0.35, 0.7, 1.05, 1.4, 1.75, 2.15], 16), domed([0, 0.6, 1.2, 2], 9), domed([0, 0.8, 1.9], 6)], seed });

export const TREES: Habit = { steps: [0, 1, 2, 3, 4, 6], ends: [4.5, 11, 19, 29, 95, 800], byHeight: true, shaded: 2 };
/** Poplars stand close to the road, many in a row, and for how tall they are their leaves are small. */
export const ROWS: Habit = { ...TREES, ends: [2.5, 6.8, 16, 27, 95, 800] };
/** These are only in orchards and gardens that lie off the road: you never see them from so near that they'd need the first of the shapes. */
export const AWAY: Habit = { steps: [1, 2, 3, 4, 6], ends: [11, 19, 29, 95, 800], byHeight: true, shaded: 2 };
/** There are only a few willows in view at a time, and their strands show from far off, so they keep their clumps for much longer. */
export const WILLOWS: Habit = { steps: [0, 1, 2, 3, 4, 6], ends: [5, 25, 45, 75, 120, 800], byHeight: true, shaded: 1 };
/** Small things are never seen from so near that they'd need the first of the shapes. They stand along the road, a few dozen at a time, where you'd see them change: so they do so further off than trees, for how tall they are. */
export const SMALL: Habit = { steps: [1, 2, 3, 4, 6], ends: [26, 52, 95, 190, 800], byHeight: true, shaded: 3 };

/** Hedges, bushes and what's clipped, of which nothing turns (shrubs.ts). You ride right past them, so they have leaves and flowers of their own up close. */
export const LOW: Habit = { steps: [0, 1, 2, 3, 4, 6], ends: [16, 30, 52, 95, 190, 800], byHeight: true, shaded: 3 };
/** Fields of it lie off the road, and a length of it is three times as long as it's tall. */
const FIELDS: Habit = { ...LOW, steps: [1, 2, 3, 4, 6], ends: [58, 88, 130, 210, 800] };

const fruit = (masses: Mass[], trunk: Trunk, more: Partial<Leafy>): Look =>
  leafy({ masses, seed: 13, tufts: 170, grows: LEAFY, wood: stem(trunk, masses), last: { 6: [[mass(0, 0.8, 0, 0.24, 0.15), mass(0.2, 0.62, 0.08, 0.22, 0.17), mass(-0.19, 0.62, -0.09, 0.22, 0.17)], 1.5] }, shade: 1.6, ...more });

export const PLANTED = {
  /** apples and oranges, or a round tree in a town */
  fruit: { as: AWAY, looks: [fruit(ORCHARD, APPLE, { blooms: { n: 64, size: 0.24 } })] },
  /** and the same with none on it */
  round: { as: TREES, looks: [fruit(ORCHARD, APPLE, {})] },
  blossom: { as: AWAY, looks: [fruit(ORCHARD, APPLE, { seed: 14, mixed: 0.4, grows: IN_BLOOM })] },
  cherry: {
    as: TREES,
    looks: [
      fruit(SPREADING, CHERRY, {
        seed: 17,
        tufts: 200,
        mixed: 0.4,
        grows: IN_BLOOM,
        last: { 6: [[mass(0, 0.82, 0, 0.27, 0.12), mass(0.3, 0.63, 0.1, 0.24, 0.13), mass(-0.28, 0.64, -0.12, 0.24, 0.13)], 1.5] },
      }),
    ],
  },
  // its tufts are small, and many. From further off there are about as many as on any tree
  poplar: { as: ROWS, looks: [leafy({ masses: COLUMN, seed: 19, tufts: 400, share: [1, 1, 0.525, 0.2625, 0.08], tall: 1.35, grows: UPRIGHT, loose: { wander: 0.4, steep: 0.5, within: 1.1 }, wood: stem(POPLAR), last: { 6: [[mass(0, 0.34, 0, 0.08, 0.26), mass(0, 0.72, 0, 0.056, 0.28)], 1.3] }, shade: 1.5 })] },
  willow: { as: WILLOWS, looks: [willow] },
  palm: { as: TREES, looks: [palm] },
  cloudPine: { as: TREES, looks: [leafy({ masses: CLOUDS.map(({ cloud }) => cloud), seed: 23, of: Of.Needles, tufts: 180, size: 0.8, share: [1, 1, 1, 0.75, 0.4], loose: { wander: 0.4, deep: 0.35 }, wood: pineWood, last: { 6: [[mass(0.08, 0.85, 0, 0.17, 0.09), mass(-0.14, 0.64, 0.05, 0.2, 0.09), mass(0.14, 0.58, -0.04, 0.2, 0.09), mass(0, 0.42, 0, 0.16, 0.1)], 1.3] }, shade: 1.3 })] },
  fir: { as: TREES, looks: [evergreen(FIR, 0.034, true)] },
  hedge: { as: LOW, looks: [shrub(hedge)] },
  /** with dog roses in it: full of them, and then fewer and fewer (`ROSES`) */
  roseHedge: { as: LOW, looks: ROSES.flatMap((n) => Array<number>(ROSES_VARY).fill(n)).map((n, i) => shrub({ ...hedge, seed: 31 + i * 6, blooms: { n, sprays: true, make: rose, size: 0.042, varies: 0.42, up: 0.3, out: 0.55, low: 0.12, along: 0.72 } })) },
  /** its young shoots are its second color */
  tea: { as: FIELDS, looks: [shrub({ skin: clippedTo(TEA), net: ROW, seed: 37, leaves: { n: 260, long: 0.16, wide: 0.5, stands: 0.7, up: 0.4 }, shoots: { n: 300, long: 0.17 } })] },
  bush: { as: LOW, looks: [shrub({ ...mounded(MOUND, 27), leaves: { n: 460, long: 0.17, wide: 0.62, stands: 0.6, up: 0.15 }, blooms: { n: 48, make: fivePetals, size: 0.07, varies: 0.25, up: 0.5, out: 0.5, low: 0.14, together: 3 } })] },
  /** big round heads of flowers all over it */
  hydrangea: { as: LOW, looks: [shrub({ ...mounded(LOW_MOUND, 29), blooms: { n: 58, make: head, size: 0.115, varies: 0.24, up: 0.25, out: 0.5, low: 0.14, leaves: { most: 0.21, wide: 0.66 } } })] },
  ball: { as: LOW, looks: [shrub({ skin: clippedTo(mass(0, 0.5, 0, 0.47, 0.47)), net: rounded(), seed: 33, leaves: { n: 300, long: 0.1, wide: 0.6, stands: 0.6, up: 0.35 } })] },
  cone: { as: LOW, looks: [shrub({ skin: clippedTo({ ...mass(0, 0.45, 0, 0.3, 0.57), box: 2.2, slim: 0.9 }), net: rounded(0.3, 2), seed: 35, light: 0.9, leaves: { n: 420, long: 0.055, wide: 0.8, stands: 0.34, up: 0.5, top: 0.97 } })] },
  vine: { as: SMALL, looks: [vine] },
  ivy: { as: SMALL, looks: [leafy({ masses: ON_WALL, seed: 43, tufts: 150, coarse: true, twigs: 40, loose: { deep: 0.2 }, last: { 6: [[mass(0, 0.25, 0, 0.42, 0.26, 0.1), mass(-0.02, 0.62, 0, 0.26, 0.28, 0.08)], 1.2] }, shade: 1.2 })] },
  reeds: { as: SMALL, looks: [reeds] },
} satisfies Record<string, { as: Habit; looks: Look[] }>;
export type Planted = keyof typeof PLANTED;
