/**
 * What each kind of tree looks like, from near and from far. A leafy crown is a few masses of leaves at the ends of its boughs,
 * covered in tufts; a pine is five or six skirts of boughs, one above another. There's a shape for each distance, with fewer triangles the
 * further off it is. Up to where a tree is some 40 pixels tall each turns into the next on the way (leafage.ts), so you don't see them swap.
 */
import { apart, BARK, blades, blots, bough, clamp01, hearts, Leafage, noise, Of, plus, reachOf, rosette, round, spray, sprigs, trunk, tufted, TURN, unit, UP, type Mass, type Sprig, type Trunk, type Tufts, type V3 } from './leafage';

/** the first of the shapes has everything, and the last is a dot */
export type Level = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** and two are only there for their shadows: thin, facing the sun */
export type Shade = 'shade' | 'far shade';
/** up to here they have their pictures on them (greens.ts `SEEN_M`) */
export const PICTURED = 4;

/** Which of the shapes a kind of plant is drawn in, and from where to where. */
export interface Habit {
  steps: readonly Level[];
  /** each of them up to so far off, on a screen as sharp as an iPad's (m): beyond the last it's not drawn at all */
  ends: readonly number[];
  /** that's for each meter of a plant's height */
  byHeight?: boolean;
  /** up to this one the sun's shadows fall on it, and from there it's a soft one (inShade.ts) */
  shaded: Level;
}
/** the trees of the woods */
export const WILD: Habit = { steps: [0, 1, 2, 3, 4, 5, 6, 7], ends: [32, 70, 140, 245, 600, 1300, 2200, Infinity], shaded: 1 };

/** one plant, drawn at every distance: in the shape `level`, which has turned into `next` by the time that takes over */
export type Look = (level: Level | Shade, next?: Level) => Leafage;
export const draw = (fill: (g: Leafage, level: Level | Shade, next: Level) => void): Look => (level, next = typeof level === 'number' ? (Math.min(7, level + 1) as Level) : 7) => {
  const g = new Leafage();
  fill(g, level, next);
  return g;
};

// ------------------------------------------------------------------ leafy trees

export interface Leafy {
  masses: Mass[];
  seed: number;
  of?: Of;
  /** how many tufts there are up close, how big each is for one that would cover its share once, and how unevenly they lie */
  tufts: number;
  size?: number;
  /** how much taller than wide */
  tall?: number;
  /** are they large for how tall it is? */
  coarse?: boolean;
  loose?: Pick<Tufts, 'wander' | 'deep' | 'hang'>;
  /** twigs that stick out, and whether they hang */
  twigs?: number;
  weeps?: boolean;
  /** its flowers or fruit, in its second color, and the share of its tufts that are all of that */
  blooms?: Blooms;
  mixed?: number;
  wood?: Wood;
  /** what's left of the masses in the last three shapes, each as many times as big as the crown is with its leaves on */
  last: Partial<Record<5 | 6 | 7, [Mass[], number]>>;
  /** how big a mass is with its leaves in the shadows */
  shade: number;
  /** clipped to an even shape, which is all there is of it from far off (`last` isn't used) */
  clipped?: boolean;
}
export interface Blooms {
  n: number;
  /** for a tuft of leaves as big as 1 */
  size: number;
  /** how many corners a petal has up close, if they aren't fruit, which are round */
  petals?: 4 | 2;
  /** what's left of them in the last shape */
  far?: [Mass[], number];
}
/** the shapes that have some wood */
type Wooden = 0 | 1 | 2 | 3 | 4 | 5 | Shade;
export type Wood = (g: Leafage, level: Wooden) => void;

/** the share of the tufts there is in each of the first shapes, and how many corners their leaves have: from further off, many small plain ones look finer than a few with leaves to them */
const FINE = { share: [1, 1, 1, 0.5, 0.15], points: [4, 2, 1, 1, 1] };
/** the same for a plant whose tufts are large for how tall it is */
const COARSE = { share: [1, 1, 0.7, 0.4, 0.15], points: [4, 2, 2, 1, 1] };
/** how big it is inside, from where to where: out of sight behind the tufts */
const HEARTS: [number, number][] = [[0.7, 0.7], [0.76, 0.68], [0.68, 0.42]];
const TWIGS = [1, 0.5, 0, 0, 0];
/** the petals of its flowers fall together sooner; of those there's the same share as of its tufts */
const PETALS = [4, 4, 1, 1, 1];
const CORNERS = [10, 9, 6, 5, 4];
/** how light the last shapes are, to be as light as those before */
const PALE = { 5: 0.83, 6: 0.82, 7: 0.76 };
/** the same for what's clipped, whose even shape is all there is from the last but one on, and how big that is */
const CLIPPED = [[0.86, 0.86, 0.5], [0.86, 0.86, 0.5], [0.86, 0.86, 0.5], [0.86, 0.94, 0.62], [0.94, 0.94, 0.8], [1.02, 1.02, 0.9], [1.02, 1.02, 0.9], [1.02, 1.02, 0.9]] as const;

export function leaves(g: Leafage, level: Level | Shade, next: Level, { masses, seed, of = Of.Leaves, tufts, size = 0.8, tall, coarse, loose, twigs = 0, weeps, blooms, mixed = 0, wood, last, shade, clipped }: Leafy) {
  const n = (share: number, all: number) => Math.round(share * all);
  if (level === 'shade' || level === 'far shade') {
    if (clipped) hearts(g, masses, 0, 1);
    else blots(g, masses, seed, level === 'shade' ? 2 : 1, shade);
    return wood?.(g, level);
  }
  if (level < 5) {
    // the last ones aren't made of tufts
    const then = Math.min(4, next);
    const { share, points } = coarse ? COARSE : FINE;
    tufted(g, masses, seed, { ...loose, of: tufts, n: n(share[level], tufts), next: n(share[then], tufts), size, tone: level < 3 || clipped ? 1 : 0.9, make: (to, t) => rosette(to, { ...t, tall, of: noise(t.seed + 8) < mixed ? Of.Second : of }, points[level], points[then]) });
    if (TWIGS[level] * twigs) tufted(g, masses, seed + 70, { of: twigs, n: n(TWIGS[level], twigs), next: n(TWIGS[then], twigs), size: 0.5, deep: -0.9, tone: 1.05, hang: weeps, make: (to, t) => spray(to, { ...t, of }, 3) });
    if (blooms) {
      const { petals } = blooms;
      const [here, there] = [level, then].map((l) => Math.min(petals ?? 1, PETALS[l]));
      const leaf = size * reachOf(masses, tufts, seed);
      const each = blooms.size * size * Math.sqrt(blooms.n / tufts);
      tufted(g, masses, seed + 140, { of: blooms.n, n: n(share[level], blooms.n), next: n(share[then], blooms.n), size: each, wander: 0.2, deep: 0.4 / blooms.size, out: leaf * 0.38, make: (to, t) => (petals ? rosette(to, { ...t, of: Of.Second }, here, there) : round(to, { ...t, of: Of.Second }, CORNERS[level])) });
    }
  }
  if (clipped) {
    const [here, there, dark] = CLIPPED[level];
    hearts(g, masses, level ? 0 : 1, here, there, dark, of);
  } else if (level === 5 || level === 6 || level === 7) {
    const [some, plump] = last[level]!;
    blots(g, some, seed, 1, plump, PALE[level], of);
  } else if (level < 3) hearts(g, masses, level ? 0 : 1, ...HEARTS[level], 0.5, of);
  else blots(g, masses, seed, 1, 0.8, 0.72, of);
  if (level > 4 && blooms?.far) blots(g, blooms.far[0], seed + 1, 1, blooms.far[1], 0.95, Of.Second);
  if (level < 6) wood?.(g, level as Wooden);
}
export const leafy = (spec: Leafy): Look => draw((g, level, next) => leaves(g, level, next, spec));

/** for each of the first shapes, how many sides a trunk and a bough have, and how many pieces they're in */
const STEM: Record<Wooden, [number, number]> = { 0: [9, 5], 1: [6, 3], 2: [2, 2], 3: [2, 1], 4: [2, 1], 5: [2, 1], shade: [2, 2], 'far shade': [2, 1] };
const LIMB: Partial<Record<Wooden, [number, number]>> = { 0: [5, 3], 1: [2, 3], 2: [2, 2], 3: [2, 1], shade: [2, 1], 'far shade': [2, 1] };
/** a trunk, and with `boughs` one to each of the masses */
export const stem = (own: Trunk, boughs?: Mass[], seed = 0): Wood => (g, level) => {
  trunk(g, own, ...STEM[level]);
  const limb = LIMB[level];
  if (limb) boughs?.forEach(({ at: [x, y, z] }, m) => bough(g, { from: [0, Math.max(0.24, y - 0.24 - noise(m + seed) * 0.08), 0], to: [x * 0.92, y - 0.02, z * 0.92], thick: [0.021, 0.007], bent: 0.02 }, ...limb));
};

/** broad crowns: a mass at the end of each bough, in two rings one above the other, and one on top */
const BROAD: Mass[][] = [11, 23].map((seed) => {
  const out: Mass[] = [{ at: [0.02, 0.9, 0], r: [0.16, 0.117, 0.16] }];
  for (const [n, y, reach, r] of [[5, 0.52, 0.29, 0.155], [5, 0.7, 0.25, 0.15]] as const)
    for (let i = 0; i < n; i++) {
      const k = seed + i * 3.1 + y * 17;
      const a = ((i + (noise(k) - 0.5) * 0.5) / n) * TURN + y * 9;
      const [far, size] = [reach * (0.8 + noise(k + 1) * 0.4), r * (0.8 + noise(k + 2) * 0.4)];
      out.push({ at: [Math.cos(a) * far, y + (noise(k + 3) - 0.5) * 0.12, Math.sin(a) * far], r: [size * 1.05, size * 0.735, size * 1.05] });
    }
  return out;
});
/** and slim ones: smaller and smaller up the trunk, each on another side of it */
const SLIM: Mass[] = Array.from({ length: 11 }, (_, i) => {
  const [a, y] = [i * 2.4, 0.33 + i * 0.07];
  const [out, r] = [0.12 * (1 - i / 15), 0.094 - i * 0.0042];
  return { at: [Math.cos(a) * out, y, Math.sin(a) * out], r: [r, 0.0765, r] };
});

const BIRCH: Trunk = { top: 1, thick: 0.026, flare: 0.35, color: [0.78, 0.76, 0.7], bands: { n: 7, color: [0.05, 0.045, 0.04] } };

// ------------------------------------------------------------------ evergreens

export interface Pine {
  seed: number;
  /** how wide it is, how high its needles go, and where they begin */
  r: number;
  h: number;
  base: number;
  tiers: number;
  /** in the lowest tier */
  boughs: number;
}
/** the higher up, the closer its tiers are together: the top one takes this much less room than the lowest */
const CLOSER = 0.3;
/** out first, and then down */
const BEND = 0.68;
/** how far up the hem is cut between two boughs, for how high a tier is, and how uneven it is */
const CUT = 0.3;
const UNEVEN = 0.8;
/** where a tier goes in under the one above it, it's this much slimmer than that one's hem, so that the hem stands out all round: the lowest, and the highest */
const UNDER = [0.76, 0.88];

/** where the hem of a tier is, and how far its boughs reach there */
export function hemOf({ seed, r, h, base, tiers }: Pine, t: number) {
  const u = ((t / tiers) * (1 - (CLOSER / 2) * ((t - 1) / Math.max(1, tiers - 1)))) / (1 - CLOSER / 2);
  return { u, foot: base + u * h * 0.96, reach: (r * (1 - u) ** 0.84 + 0.004) * (0.97 + noise(seed + t * 1.3) * 0.08) };
}
/** what's the same about a tier in all its shapes; `hidden` is how much of it is out of sight, under the one above */
function tier(pine: Pine, t: number) {
  const { u, foot, reach } = hemOf(pine, t);
  const last = t === pine.tiers - 1;
  const above = hemOf(pine, t + 1);
  const under = UNDER[0] + (UNDER[1] - UNDER[0]) * (t / Math.max(1, pine.tiers - 2));
  const hidden = last ? 0 : ((under * above.reach) / reach) ** (1 / BEND);
  return { u, last, room: pine.h / pine.tiers, foot, reach, hidden, top: last ? pine.base + pine.h * 1.04 : foot + (above.foot - foot) / (1 - hidden), tone: 0.8 + 0.24 * u };
}

/** Tiers of boughs, each a skirt whose hem ends in the points of its boughs. */
function skirts(g: Leafage, pine: Pine, level: 0 | 1 | 2 | 3, pale: number) {
  const { seed, boughs } = pine;
  for (let t = 0; t < pine.tiers; t++) {
    const { u, last, room, foot, reach, hidden, top, tone } = tier(pine, t);
    /** in three rows: under the hem above, on the way down, and the hem */
    const [v1, v2] = last ? [0.5, 0.78] : [hidden, hidden + (1 - hidden) * 0.56];
    const n = Math.max(6, Math.round(boughs * (0.5 + 0.5 * (1 - u))));
    const start = noise(seed + t * 3) * 7;
    const cuts = Array.from({ length: n + 1 }, (_, i) => (((i % n) + (noise(seed * 5 + t * 17 + (i % n)) - 0.5) * 0.45 * UNEVEN) / n + (i === n ? 1 : 0)) * TURN);
    /** `a` round it, `v` down it, out by `k` of its reach there, `up` from its hem (in tiers) */
    const at = (a: number, v: number, k: number, up: number): V3 => {
      // the ends stand out a little
      const out = reach * v ** BEND * (0.88 + 0.16 * v ** 5) * k;
      return [Math.cos(start + a) * out, top - (top - foot) * v + up * room, Math.sin(start + a) * out];
    };
    /** `side`: -1 or 1 at the edges of a bough, 0 on its back */
    const put = (p: V3, a: number, v: number, side: number, shade: number, snow: number, to?: V3) => {
      const falls = 0.35 + 0.65 * v;
      const [c, s] = [Math.cos(start + a), Math.sin(start + a)];
      return g.put(p, unit([c * falls - s * side * 0.5, 0.95 - 0.45 * v, s * falls + c * side * 0.5]), pale * tone * shade, { uv: [a * reach * 3.4, (top - p[1]) * 3.4], of: Of.Needles, snow, to });
    };
    // down its back: dark under the tier above, light at the ends
    const light = (v: number) => (last ? 0.76 + 0.3 * v : 0.44 + 0.62 * clamp01((v - hidden * 0.8) / (1 - hidden * 0.8)) ** 0.9);
    const tip = put([0, top, 0], 0, 0, 0, last ? 1 : 0.5, 1);
    const mix = (a: V3, b: V3, k: number) => plus(a, plus(b, a, -1), k);
    for (let i = 0; i < n; i++) {
      const [a, b] = [cuts[i], cuts[i + 1]];
      const mid = (a + b) / 2 + (noise(seed + t * 7 + i) - 0.5) * 0.12;
      const own = 0.93 + noise(seed * 3 + t * 11 + i) * 0.14;
      const far = 1 + (noise(seed * 7 + t * 13 + i) - 0.5) * 0.24 * UNEVEN;
      const hang = (noise(seed * 9 + t * 5 + i) - 0.5) * 0.16 * UNEVEN;
      const cut = (k: number) => CUT * (0.85 + noise(seed + t * 19 + (k % n)) * 0.3);
      const part = (q: number) => a + (b - a) * q;
      const [L1, R1, L2, M2, R2] = [at(a, v1, 0.97, -0.02), at(b, v1, 0.97, -0.02), at(a, v2, 0.97, -0.02), at(mid, v2, 1.03, 0.02), at(b, v2, 0.97, -0.02)];
      const [LC, END, RC] = [at(a, 1, 0.8, cut(i)), at(mid, 1, far * 1.04, -hang - 0.04), at(b, 1, 0.8, cut(i + 1))];
      const l1 = put(L1, a, v1, -1, light(v1) * 0.9 * own, 1);
      const r1 = put(R1, b, v1, 1, light(v1) * 0.86 * own, 1);
      const lc = put(LC, a, 1, -1, 0.74 * own, 0);
      const rc = put(RC, b, 1, 1, 0.72 * own, 0);
      const end = put(END, mid, 1, 0, 1.12 * own, 0.36);
      if (level === 3) {
        g.tri(l1, end, lc);
        g.tri(l1, r1, end);
        g.tri(r1, rc, end);
        g.tri(tip, r1, l1);
        continue;
      }
      const m2 = put(M2, mid, v2, 0, light(v2) * 1.03 * own, 1, level === 2 ? mix(mix(L1, R1, 0.5), END, 0.56) : M2);
      if (level === 2) {
        g.tri(l1, r1, m2);
        g.tri(l1, m2, lc);
        g.tri(m2, end, lc);
        g.tri(m2, rc, end);
        g.tri(r1, rc, m2);
        g.tri(tip, r1, l1);
        continue;
      }
      const M1 = at(mid, v1, 1.03, 0.02);
      const m1 = put(M1, mid, v1, 0, light(v1) * 1.03 * own, 1, level ? mix(L1, R1, 0.5) : M1);
      const l2 = put(L2, a, v2, -1, light(v2) * 0.9 * own, 0.72, level ? mix(L1, LC, 0.56) : L2);
      const r2 = put(R2, b, v2, 1, light(v2) * 0.86 * own, 0.72, level ? mix(R1, RC, 0.56) : R2);
      g.tri(tip, m1, l1);
      g.tri(tip, r1, m1);
      g.tri(l1, m1, l2);
      g.tri(m1, m2, l2);
      g.tri(m1, r1, m2);
      g.tri(r1, r2, m2);
      const [P, Q] = [at(part(0.24), 1, 0.95, 0.06), at(part(0.76), 1, 0.95, 0.06)];
      if (level) {
        const [p, q] = [put(P, part(0.24), 1, -0.6, 1.02 * own, 0.26, mix(LC, END, 0.5)), put(Q, part(0.76), 1, 0.6, 0.98 * own, 0.26, mix(RC, END, 0.5))];
        g.tri(l2, p, lc);
        g.tri(l2, m2, p);
        g.tri(m2, end, p);
        g.tri(m2, q, end);
        g.tri(m2, r2, q);
        g.tri(r2, rc, q);
        continue;
      }
      // up close there's a point to either side of its end too
      const [wide, k, s] = [0.93 * (far + 1) * 0.5, seed + i * 3 + t, seed + i * 5 + t];
      const tl = put(at(part(0.16), 1, wide, 0.09 + noise(k) * 0.06), part(0.16), 1, -0.8, 1.02 * own, 0.3, mix(LC, P, 0.6));
      const nl = put(at(part(0.31), 1, 0.89, 0.12), part(0.31), 1, -0.5, 0.94 * own, 0.22, P);
      const tr = put(at(part(0.85), 1, wide, 0.09 + noise(s) * 0.06), part(0.85), 1, 0.8, 0.98 * own, 0.3, mix(RC, Q, 0.6));
      const nr = put(at(part(0.69), 1, 0.89, 0.12), part(0.69), 1, 0.5, 0.92 * own, 0.22, Q);
      g.tri(l2, tl, lc);
      g.tri(l2, nl, tl);
      g.tri(l2, m2, nl);
      g.tri(m2, end, nl);
      g.tri(m2, nr, end);
      g.tri(m2, r2, nr);
      g.tri(r2, tr, nr);
      g.tri(r2, rc, tr);
    }
  }
}

/** what makes the other shapes as light and as wide as the first */
const ALIKE: Record<Level | Shade, [light: number, wide: number]> = { 0: [1, 1], 1: [0.99, 1], 2: [1.06, 1], 3: [1.08, 1], 4: [0.91, 1.02], 5: [0.94, 1.04], 6: [1.03, 1.12], 7: [0.96, 1.06], shade: [1, 1.1], 'far shade': [1, 1.12] };

/** From afar a pine is a few half cones that always face you, one above another, with ragged hems: `points` on each. Thin ones make its shadow. */
function outline(g: Leafage, pine: Pine, points: number, [light, wide]: [number, number], thin = false) {
  const put = g.sheet(UP, Of.Needles);
  for (let t = 0; t < pine.tiers; t++) {
    const { u, last, room, foot, reach, top, tone } = tier(pine, t);
    const apex = put([0, top, 0], 0, 0, light * tone * (last ? 0.95 : 0.62), 1);
    const hem = Array.from({ length: points }, (_, i) => {
      const a = points > 1 ? (i / (points - 1) - 0.5) * Math.PI : 0;
      const tooth = i % 2 ? CUT * 0.7 : -0.05 - noise(pine.seed + t * 5 + i) * 0.08;
      const k = wide * reach * (0.9 + noise(pine.seed + t * 3 + i * 1.7) * 0.18) * (i % 2 ? 0.9 : 1);
      return put([0, foot + (tooth + 0.12 * (1 - Math.cos(a))) * room, 0], Math.sin(a) * k, 0, light * tone * (0.92 + 0.1 * u) * (i % 2 ? 0.86 : 1.04), i % 2 ? 0.1 : 0.4, thin ? 0 : Math.cos(a) * k);
    });
    for (let i = 1; i < points; i++) g.tri(apex, hem[i - 1], hem[i]);
  }
}

export function evergreen(pine: Pine, thick: number, stiff = false): Look {
  const own: Trunk = { top: 0.25, thick, flare: 0.75, color: BARK };
  return draw((g, level) => {
    g.stiff = stiff;
    const alike = ALIKE[level];
    if (level === 'shade' || level === 'far shade') {
      outline(g, pine, level === 'shade' ? 5 : 2, alike, true);
      return trunk(g, own, 2, 1);
    }
    if (level < 4) skirts(g, pine, level as 0 | 1 | 2 | 3, alike[0]);
    else outline(g, level < 6 ? pine : { ...pine, tiers: level === 6 ? 3 : 1 }, level === 4 ? 5 : level === 5 ? 3 : 2, alike);
    if (level < 6) trunk(g, own, ...STEM[level as Wooden]);
  });
}

// ------------------------------------------------------------------ bamboo

/** one stem of a clump: which way it leans, how far out it stands and how far its top is, and how tall it is */
interface Culm {
  a: number;
  foot: number;
  top: number;
  tall: number;
}
const JOINTS = 7;
/** it bends over more and more toward its top */
const onCulm = ({ a, foot, top, tall }: Culm, u: number): V3 => {
  const out = foot + (top - foot) * u ** 2.2;
  return [Math.cos(a) * out, tall * (u - 0.07 * u ** 5), Math.sin(a) * out];
};
/** how many fans of leaves there are in each of the first shapes, how many leaves each has, and how wide those are */
const FANS = [156, 100, 60, 36, 22, 14, 14];
const BLADES = [4, 4, 3, 3, 2, 2, 2];
const WIDE = [0.115, 0.12, 0.14, 0.17, 0.24, 0.28, 0.28];

/** Stems that lean out from one spot, with leaves in hanging fans all along the upper part of each: you can see through between them. */
function bamboo(seed: number): Look {
  const culms = Array.from({ length: 6 }, (_, i): Culm => ({ a: i * 2.4 + noise(seed + i + 3), foot: 0.02 + i * 0.013, top: 0.05 + i * 0.03, tall: 1.12 - noise(seed + i + 7) * 0.26 }));
  const fans = apart(culms.flatMap((c, i) =>
    Array.from({ length: 26 }, (_, j): Sprig => {
      const s = seed + i * 31 + j * 3.7;
      const u = Math.min(0.95, 0.4 + 0.6 * ((Math.floor(j / 2) + noise(s) * 0.7) / 13));
      const a = c.a + j * 2.4 + (j % 2) * 0.75 + noise(s + 1);
      const [x, z] = [Math.cos(a), Math.sin(a)];
      const [p, out] = [onCulm(c, u), 0.012 + noise(s + 2) * 0.02];
      return {
        p: [p[0] + x * out, p[1], p[2] + z * out],
        n: unit([x * 0.7, 0.55, z * 0.7]),
        axis: unit([x * 0.75, j > 23 ? 0.6 : -0.5 - noise(s + 4) * 0.45, z * 0.75]),
        size: 0.108 * (0.62 + 0.42 * Math.sin(((u - 0.3) / 0.75) * Math.PI)) * (0.85 + noise(s + 3) * 0.35),
        shade: (0.66 + 0.32 * u) * (0.92 + noise(s + 5) * 0.16),
      };
    }),
  ));
  const stems = (g: Leafage, level: Wooden) => {
    const few = level === 3 || level === 4 || level === 5 || level === 'far shade';
    for (const c of few ? culms.filter((_, i) => i % 2 === 0) : culms) {
      const thick = (u: number) => (few ? 0.011 : 0.0078) - u * 0.003;
      const own = 0.85 + noise(seed + c.a * 9) * 0.35;
      const lay = (from: number, to: number, sides: number, wide: number, k: number) => bough(g, { from: onCulm(c, from), to: onCulm(c, to), thick: [thick(from) * wide, thick(to) * wide], color: [k * own, k * own, k * own], of: Of.Second }, sides, 1);
      if (level !== 0 && level !== 1) {
        for (const [from, to] of few ? [[0, 0.7]] : [[0, 0.5], [0.5, 0.95]]) lay(from, to, 2, 1, 1);
        continue;
      }
      for (let j = 0; j < JOINTS; j++) {
        const [from, to] = [(j / JOINTS) * 0.95, ((j + 1) / JOINTS) * 0.95];
        const joint = from + (to - from) * 0.92;
        lay(from, joint, level ? 2 : 5, 1, 1);
        lay(joint, to, level ? 2 : 5, 1.2, 1.5);
      }
    }
  };
  return draw((g, level) => {
    if (level === 6 || level === 7) return blots(g, level === 6 ? [{ at: [0.05, 0.86, 0], r: [0.13, 0.15, 0.13] }, { at: [-0.04, 0.58, 0], r: [0.13, 0.15, 0.13] }] : [{ at: [0, 0.72, 0], r: [0.15, 0.25, 0.15] }], seed, 1, 1.6, 0.8);
    const as = level === 'shade' ? 2 : level === 'far shade' ? 4 : level;
    sprigs(g, fans, seed, { n: FANS[as], next: FANS[as + 1], grow: 0.32, make: (to, t) => blades(to, t, [BLADES[as], BLADES[as + 1]], [WIDE[as], WIDE[as + 1]]) });
    stems(g, level);
  });
}

const PINE = { r: 0.31, h: 1.05, base: 0.14, tiers: 5, boughs: 12 };
const OAK: Trunk = { top: 0.62, thick: 0.047, flare: 0.75, color: BARK };

export const LOOKS = {
  pine: [evergreen({ ...PINE, seed: 3 }, 0.034), evergreen({ ...PINE, seed: 8, tiers: 6 }, 0.034)],
  spruce: [evergreen({ seed: 5, r: 0.19, h: 1.25, base: 0.1, tiers: 6, boughs: 10 }, 0.032)],
  broadleaf: BROAD.map((masses, i) =>
    leafy({
      masses,
      seed: 11 + i,
      tufts: 250,
      twigs: 170,
      wood: stem(OAK, masses, i),
      last: {
        5: [masses, 1.62],
        6: [[{ at: [0, 0.83, 0], r: [0.24, 0.17, 0.24] }, { at: [0.2, 0.58, 0.08], r: [0.2, 0.15, 0.2] }, { at: [-0.18, 0.6, -0.1], r: [0.21, 0.16, 0.21] }], 1.68],
        7: [[{ at: [0, 0.69, 0], r: [0.36, 0.27, 0.36] }], 1.46],
      },
      shade: 1.6,
    }),
  ),
  birch: [
    leafy({
      masses: SLIM,
      seed: 16,
      tufts: 138,
      twigs: 94,
      wood: stem(BIRCH),
      last: {
        5: [SLIM, 1.8],
        6: [[{ at: [0.02, 0.45, 0], r: [0.16, 0.17, 0.16] }, { at: [-0.02, 0.72, 0], r: [0.13, 0.17, 0.13] }, { at: [0, 0.98, 0], r: [0.08, 0.13, 0.08] }], 1.55],
        7: [[{ at: [0, 0.68, 0], r: [0.13, 0.4, 0.13] }], 1.55],
      },
      shade: 1.7,
    }),
  ],
  bamboo: [bamboo(3), bamboo(40)],
} satisfies Record<string, Look[]>;
