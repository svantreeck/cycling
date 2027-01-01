/**
 * What each kind of tree looks like, from near and from far. A leafy crown is a few masses of leaves at the ends of its boughs,
 * covered in tufts; a pine is five or six skirts of boughs, one above another. There's a shape for each distance, with fewer triangles the
 * further off it is. Up to where a tree is some 20 pixels tall each turns into the next on the way (leafage.ts), so you don't see them swap.
 */
import { apart, BARK, blades, blots, bough, clamp01, hearts, Leafage, noise, Of, plus, reachOf, rosette, round, spray, sprigs, trunk, tufted, TURN, unit, UP, type Mass, type Sprig, type Trunk, type Tufts, type Turned, type V3 } from './leafage';
import { bunch, LEAFY, type Growth } from './upClose';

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
export const WILD: Habit = { steps: [0, 1, 2, 3, 4, 5, 6, 7], ends: [40, 92, 170, 260, 600, 1300, 2200, Infinity], shaded: 1 };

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
  /** the share of them there is in each of the first shapes, if it's another than most have */
  share?: readonly number[];
  loose?: Pick<Tufts, 'wander' | 'deep' | 'hang' | 'steep'>;
  /** leaves of its own, or flowers, for a tree you ride right past */
  grows?: Growth;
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
}
/** the shapes that have some wood */
type Wooden = 0 | 1 | 2 | 3 | 4 | 5 | Shade;
export type Wood = (g: Leafage, level: Wooden, next: Level) => void;

/** the share of the tufts there is in each of the first shapes, and how many corners their leaves have: from further off, many small plain ones look finer than a few with leaves to them */
const FINE = { share: [1, 1, 1, 0.5, 0.15], points: [4, 2, 1, 1, 1] };
/** the same for a plant whose tufts are large for how tall it is */
const COARSE = { share: [1, 1, 1, 0.6, 0.25], points: [4, 2, 2, 1, 1] };
/** how big it is inside, from where to where: out of sight behind the tufts */
const HEARTS: [number, number][] = [[0.7, 0.7], [0.76, 0.68], [0.68, 0.42]];
/** the same with leaves of its own, which let you look in between, and how light */
const FULLER: [number, number][] = [[0.92, 0.92], [0.92, 0.68], [0.68, 0.42]];
const AMONG = 0.85;
/** and how light it is without any: a hole between two tufts is less of one if there are to be leaves all over it */
const BARE = 0.5;
const LEFT = 0.7;
/** the same for the two shapes after those, where it's a few blots, as light as the tufts: those face you there, and between them a darker one would look like an eye */
const INSIDE = 0.8;
const AS_LIGHT = 0.92;
/** how light the tufts are, for each shape to be as light as the one before: with fewer of them, fewer lie in the shade of others */
const TONE = [1, 1, 1, 0.93, 0.95];
const TWIGS = [1, 0.5, 0, 0, 0];
/** All of its flowers and fruit are there from near and from afar, or it would seem to bloom as you come near: they only get plainer. How many corners a petal has, or something round. */
const PETALS = [4, 4, 1, 1, 0.5, 0.5, 0.5, 0.5];
const CORNERS = [12, 12, 6, 6, 3, 3, 3, 3];
/** how big each is: from further off fewer leaves lie over them */
const OPEN = [1, 1, 0.97, 0.88, 0.86, 0.78, 0.78, 0.78];
/** only the last few shapes have no more than this many, as many times as large, and further out if what's clipped is itself */
const LAST_BLOOMS = 14;
const FURTHER_OUT = 0.1;
/** how light the last shapes are, to be as light as those before */
const PALE = { 5: 0.88, 6: 0.86, 7: 0.8 };
/** how big it is inside if it's clipped, and how light: in the last three shapes that's all there is */
const CLIPPED = [[0.86, 0.5], [0.86, 0.5], [0.86, 0.5], [0.86, 0.62], [0.94, 0.94], [1.16, 0.98], [1.16, 0.98], [1.16, 0.98]] as const;

export function leaves(g: Leafage, level: Level | Shade, next: Level, { masses, seed, of = Of.Leaves, tufts, size = 0.8, tall, coarse, share = (coarse ? COARSE : FINE).share, loose, grows, twigs = 0, weeps, blooms, mixed = 0, wood, last, shade, clipped }: Leafy) {
  const n = (share: number, all: number) => Math.round(share * all);
  if (level === 'shade' || level === 'far shade') {
    if (clipped) hearts(g, masses, 0, 1);
    else blots(g, masses, seed, level === 'shade' ? 2 : 1, shade);
    return wood?.(g, level, next);
  }
  /** the last ones aren't made of tufts: on the way there, these get smaller and smaller, while what comes then grows out from inside */
  const later = next > 4;
  if (level < 5) {
    const then = later ? level : (next as 0 | 1 | 2 | 3 | 4);
    const { points } = coarse ? COARSE : FINE;
    const left = (of: readonly number[], all: number) => (later ? 0 : n(of[then], all));
    tufted(g, masses, seed, { ...loose, of: tufts, n: n(share[level], tufts), next: left(share, tufts), size, tone: clipped ? 1 : TONE[level], filled: grows && [share[level] === 1, share[then] === 1], make: (to, t) => {
      const one = { ...t, tall, of: noise(t.seed + 8) < mixed ? Of.Second : of };
      if (grows && level < 2) bunch(to, one, points[2], level === 0, grows);
      else rosette(to, one, points[level], points[then]);
    } });
    if (TWIGS[level] * twigs) tufted(g, masses, seed + 70, { of: twigs, n: n(TWIGS[level], twigs), next: left(TWIGS, twigs), size: 0.5, deep: -0.9, tone: 1.05, hang: weeps, make: (to, t) => spray(to, { ...t, of }, 3) });
  }
  if (blooms) {
    const { petals } = blooms;
    const [here, there] = [level, next].map((l) => ({ n: l < 5 ? blooms.n : Math.min(LAST_BLOOMS, blooms.n), points: Math.min(petals ?? 1, PETALS[l]), corners: CORNERS[l], open: OPEN[l] }));
    const leaf = size * reachOf(masses, tufts, seed);
    const each = blooms.size * size * Math.sqrt(blooms.n / tufts);
    const make: Tufts['make'] = (to, t) => {
      const one = { ...t, size: t.size * here.open, next: t.next * there.open, of: Of.Second };
      if (petals) rosette(to, one, here.points, there.points);
      else round(to, one, here.corners, there.corners);
    };
    tufted(g, masses, seed + 140, { of: blooms.n, n: here.n, next: there.n, size: each, wander: 0.2, deep: 0.4 / blooms.size, out: leaf * 0.38 + (clipped && level > 4 ? FURTHER_OUT : 0), make });
  }
  if (clipped) {
    const [here, dark] = CLIPPED[level];
    hearts(g, masses, level ? 0 : 1, here, CLIPPED[next][0], dark, of, level > 3 ? mixed : 0);
  } else if (level > 4) {
    const [some, plump] = last[level as 5]!;
    blots(g, some, seed, 1, plump, PALE[level as 5], of);
  } else if (level < 3 && grows) hearts(g, masses, level < 2 ? 1 : 0, ...FULLER[level], AMONG, of, 0, true);
  else if (level < 3) hearts(g, masses, level ? 0 : 1, ...HEARTS[level], grows ? LEFT : BARE, of);
  else if (!later) blots(g, masses, seed, 1, INSIDE, AS_LIGHT, of);
  else {
    const [some, plump] = last[next as 5]!;
    if (some === masses) blots(g, masses, seed, 1, INSIDE, PALE[next as 5], of, plump);
    else {
      blots(g, masses, seed, 1, INSIDE, AS_LIGHT, of, 0);
      blots(g, some, seed, 1, 0, PALE[next as 5], of, plump);
    }
  }
  if (level < 6) wood?.(g, level as Wooden, next);
}
export const leafy = (spec: Leafy): Look => draw((g, level, next) => leaves(g, level, next, spec));

/** for each of the first shapes, how many sides a trunk and a bough have, and how many pieces they're in */
const STEM: Partial<Record<Level, Turned>> = { 0: [12, 5], 1: [6, 3], 2: [2, 2], 3: [2, 1], 4: [2, 1], 5: [2, 1] };
const SHADE_STEM = { shade: [2, 2], 'far shade': [2, 1] } satisfies Record<Shade, Turned>;
const LIMB: Partial<Record<Wooden, Turned>> = { 0: [5, 3], 1: [2, 3], 2: [2, 2], 3: [2, 1], shade: [2, 1], 'far shade': [2, 1] };
/** a trunk in one of the shapes */
const trunkIn = (g: Leafage, own: Trunk, level: Wooden, next: Level) => (typeof level === 'number' ? trunk(g, own, STEM[level]!, STEM[next] ?? null) : trunk(g, own, SHADE_STEM[level]));
/** a trunk, and with `boughs` one to each of the masses */
export const stem = (own: Trunk, boughs?: Mass[], seed = 0): Wood => (g, level, next) => {
  trunkIn(g, own, level, next);
  const limb = LIMB[level];
  const thick: [number, number] = [0.021, 0.007];
  // they're gone from the next shape, or as thick as here
  const then: [number, number] = typeof level === 'number' && !LIMB[next as Wooden] ? [0, 0] : thick;
  // none of them begins above the trunk's end
  if (limb) boughs?.forEach(({ at: [x, y, z] }, m) => bough(g, { from: [0, Math.min(own.top - 0.02, Math.max(0.24, y - 0.24 - noise(m + seed) * 0.08)), 0], to: [x * 0.92, y - 0.02, z * 0.92], thick, next: then, bent: 0.02 }, ...limb));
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
  const [out, r] = [0.12 * (1 - i / 15), 0.1 - i * 0.0045];
  return { at: [Math.cos(a) * out, y, Math.sin(a) * out], r: [r, 0.095, r] };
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
  /** how much wider it's drawn from afar, to look as wide: a slim one is mostly the ends of its boughs */
  afar?: number;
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
  /** down its back: dark under the tier above, light at the ends */
  const light = (v: number) => (last ? 0.76 + 0.3 * v : 0.44 + 0.62 * clamp01((v - hidden * 0.8) / (1 - hidden * 0.8)) ** 0.9);
  return { last, room: pine.h / pine.tiers, foot, reach, hidden, top: last ? pine.base + pine.h * 1.04 : foot + (above.foot - foot) / (1 - hidden), tone: 0.8 + 0.24 * u, light, boughs: Math.max(6, Math.round(pine.boughs * (1 - 0.5 * u))) };
}
/** how far out it is so far down it, for how far its hem is: the ends stand out a little */
const outAt = (v: number) => v ** BEND * (0.88 + 0.16 * v ** 5);
/** how easily snow lies at the end of a bough: from there it's more and more up to the tier above, and between two boughs there's none */
const AT_END = 0.36;
/** there's a little less from where a bough is only four triangles, as it lies more evenly on those */
const NONE = -0.1;
/** and from afar, where they're fewer and wider, it's about even */
const FAR_END = 0.12;

/** Tiers of boughs, each a skirt whose hem ends in the points of its boughs. In the last of these shapes every two have grown into one. */
function skirts(g: Leafage, pine: Pine, level: 0 | 1 | 2 | 3 | 4, pale: number) {
  const { seed } = pine;
  for (let t = 0; t < pine.tiers; t++) {
    const { last, room, foot, reach, hidden, top, tone, light, boughs: n } = tier(pine, t);
    /** in three rows: under the hem above, on the way down, and the hem */
    const [v1, v2] = last ? [0.5, 0.78] : [hidden, hidden + (1 - hidden) * 0.56];
    const start = noise(seed + t * 3) * 7;
    const cuts = Array.from({ length: n + 1 }, (_, i) => (((i % n) + (noise(seed * 5 + t * 17 + (i % n)) - 0.5) * 0.45 * UNEVEN) / n + (i === n ? 1 : 0)) * TURN);
    /** `a` round it, `v` down it, out by `k` of its reach there, `up` from its hem (in tiers) */
    const at = (a: number, v: number, k: number, up: number): V3 => {
      const out = reach * outAt(v) * k;
      return [Math.cos(start + a) * out, top - (top - foot) * v + up * room, Math.sin(start + a) * out];
    };
    /** `side`: -1 or 1 at the edges of a bough, 0 on its back */
    const put = (p: V3, a: number, v: number, side: number, shade: number, snow: number, to?: V3, snowTo?: number) => {
      const falls = 0.35 + 0.65 * v;
      const [c, s] = [Math.cos(start + a), Math.sin(start + a)];
      return g.put(p, unit([c * falls - s * side * 0.5, 0.95 - 0.45 * v, s * falls + c * side * 0.5]), pale * tone * shade, { uv: [a * reach * 3.4, (top - p[1]) * 3.4], of: Of.Needles, snow, to, snowTo });
    };
    const mix = (a: V3, b: V3, k: number) => plus(a, plus(b, a, -1), k);
    /** how each bough ends */
    const ends = Array.from({ length: n }, (_, i) => ({
      mid: (cuts[i] + cuts[i + 1]) / 2 + (noise(seed + t * 7 + i) - 0.5) * 0.12,
      far: 1 + (noise(seed * 7 + t * 13 + i) - 0.5) * 0.24 * UNEVEN,
      hang: (noise(seed * 9 + t * 5 + i) - 0.5) * 0.16 * UNEVEN,
      own: 0.93 + noise(seed * 3 + t * 11 + i) * 0.14,
    }));
    const endOf = ({ mid, far, hang }: (typeof ends)[0]) => at(mid, 1, far * 1.04, -hang - 0.04);
    /** how high up the hem is cut to the left of a bough */
    const cutAt = (k: number) => at(cuts[k], 1, 0.8, CUT * (0.85 + noise(seed + t * 19 + (k % n)) * 0.3));

    /** two that have grown into one begin behind the hem above: there's nothing closer to it by then. Snow lies as far down on them */
    const behind = last ? v1 : Math.max(0.05, hidden - ((CUT + 0.08) * room) / (top - foot));
    const high = (k: number) => at(cuts[k], behind, 0.97, -0.02);
    const snowEnd = 1 - (0.5 * (1 - behind)) / (v1 + ((1 - v1) * 0.5) / (1 - AT_END) - behind);
    /** those two, the first of which is this one: at the last there may be one over */
    const both = (i: number) => {
      const [one, two] = [ends[i], ends[Math.min(n - 1, i + 1)]];
      const mean = (of: keyof typeof one) => (one[of] + two[of]) / 2;
      return { mid: mean('mid'), own: mean('own'), end: endOf({ mid: mean('mid'), far: mean('far'), hang: mean('hang'), own: 1 }) };
    };

    const tip = level < 4 || last ? put([0, top, 0], 0, 0, 0, last ? 1 : 0.5, 1) : 0;
    if (level === 4) {
      const edges = Array.from({ length: Math.ceil(n / 2) }, (_, j) => {
        const own = (ends[j * 2].own + ends[(j * 2 || n) - 1].own) / 2;
        return [put(high(j * 2), cuts[j * 2], v1, 0, light(v1) * 0.88 * own, 1), put(cutAt(j * 2), cuts[j * 2], 1, 0, 0.73 * own, NONE)];
      });
      edges.forEach(([l1, lc], j) => {
        const { mid, own, end: p } = both(j * 2);
        const [r1, rc] = edges[(j + 1) % edges.length];
        const end = put(p, mid, 1, 0, 1.12 * own, snowEnd);
        g.tri(l1, end, lc);
        g.tri(l1, r1, end);
        g.tri(r1, rc, end);
        if (last) g.tri(tip, r1, l1);
      });
      continue;
    }
    /** where a corner is by the time the next shape takes over, and its snow, if it moves */
    const by = (moves: boolean, to: V3, snow: number): [V3?, number?] => (moves ? [to, snow] : []);
    for (let i = 0; i < n; i++) {
      const [a, b] = [cuts[i], cuts[i + 1]];
      const { mid, far, own } = ends[i];
      const part = (q: number) => a + (b - a) * q;
      const [L1, R1, L2, M2, R2] = [at(a, v1, 0.97, -0.02), at(b, v1, 0.97, -0.02), at(a, v2, 0.97, -0.02), at(mid, v2, 1.03, 0.02), at(b, v2, 0.97, -0.02)];
      const [LC, END, RC] = [cutAt(i), endOf(ends[i]), cutAt(i + 1)];
      if (level === 3) {
        const [from, to] = [i - (i % 2), Math.min(n, i - (i % 2) + 2)];
        const { end: there } = both(from);
        /** the edge between the two goes: above, it's halfway between the others, and the cut closes */
        const edge = (k: number, side: number, shade: number, p: V3, cut: V3) => {
          const goes = k > from && k < to;
          return [
            put(p, cuts[k], v1, side, light(v1) * shade * own, 1, goes ? mix(high(from), high(to), 0.5) : high(k)),
            put(cut, cuts[k], 1, side, (shade - 0.15) * own, NONE, ...by(goes, there, snowEnd)),
          ];
        };
        const [[l1, lc], [r1, rc]] = [edge(i, -1, 0.89, L1, LC), edge(i + 1, 1, 0.87, R1, RC)];
        const end = put(END, mid, 1, 0, 1.12 * own, AT_END, there, snowEnd);
        g.tri(l1, end, lc);
        g.tri(l1, r1, end);
        g.tri(r1, rc, end);
        g.tri(tip, r1, l1);
        continue;
      }
      const l1 = put(L1, a, v1, -1, light(v1) * 0.9 * own, 1);
      const r1 = put(R1, b, v1, 1, light(v1) * 0.86 * own, 1);
      const lc = put(LC, a, 1, -1, 0.74 * own, 0);
      const rc = put(RC, b, 1, 1, 0.72 * own, 0);
      const end = put(END, mid, 1, 0, 1.12 * own, AT_END);
      const m2 = put(M2, mid, v2, 0, light(v2) * 1.03 * own, 1, ...by(level === 2, mix(mix(L1, R1, 0.5), END, 0.56), 0.79));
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
      const l2 = put(L2, a, v2, -1, light(v2) * 0.9 * own, 0.72, ...by(level > 0, mix(L1, LC, 0.56), 0.44));
      const r2 = put(R2, b, v2, 1, light(v2) * 0.86 * own, 0.72, ...by(level > 0, mix(R1, RC, 0.56), 0.44));
      g.tri(tip, m1, l1);
      g.tri(tip, r1, m1);
      g.tri(l1, m1, l2);
      g.tri(m1, m2, l2);
      g.tri(m1, r1, m2);
      g.tri(r1, r2, m2);
      const [P, Q] = [at(part(0.24), 1, 0.95, 0.06), at(part(0.76), 1, 0.95, 0.06)];
      if (level) {
        const [p, q] = [put(P, part(0.24), 1, -0.6, 1.02 * own, 0.26, mix(LC, END, 0.5), 0.18), put(Q, part(0.76), 1, 0.6, 0.98 * own, 0.26, mix(RC, END, 0.5), 0.18)];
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
      const tl = put(at(part(0.16), 1, wide, 0.09 + noise(k) * 0.06), part(0.16), 1, -0.8, 1.02 * own, 0.3, mix(LC, P, 0.6), 0.156);
      const nl = put(at(part(0.31), 1, 0.89, 0.12), part(0.31), 1, -0.5, 0.94 * own, 0.22, P, 0.26);
      const tr = put(at(part(0.85), 1, wide, 0.09 + noise(s) * 0.06), part(0.85), 1, 0.8, 0.98 * own, 0.3, mix(RC, Q, 0.6), 0.156);
      const nr = put(at(part(0.69), 1, 0.89, 0.12), part(0.69), 1, 0.5, 0.92 * own, 0.22, Q, 0.26);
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
const ALIKE: Record<Level | Shade, [light: number, wide: number]> = { 0: [1, 1], 1: [0.99, 1], 2: [1.06, 1], 3: [1.08, 1], 4: [1.08, 1], 5: [1, 1], 6: [1, 1], 7: [1, 1], shade: [1, 1], 'far shade': [1, 1.03] };

/** From afar a pine is a few half cones that always face you, one above another, with ragged hems: `points` on each. Each begins in a point out of sight behind the one above it. Thin ones make its shadow. */
function outline(g: Leafage, pine: Pine, points: number, [light, plump]: [number, number], thin = false) {
  const wide = plump * (pine.afar ?? 1);
  const put = g.sheet(UP, Of.Needles);
  for (let t = 0; t < pine.tiers; t++) {
    const { last, room, foot, reach, hidden, top, tone } = tier(pine, t);
    const luck = (i: number, k: number) => noise(pine.seed + t * k + i * 1.7) - 0.5;
    /** `a` round it, so far out and up */
    const at = (a: number, out: number, y: number, shade: number, snow: number) => put([0, y, 0], Math.sin(a) * out * wide, 0, light * tone * shade, { snow, z: thin ? 0 : Math.cos(a) * out * wide });
    const hem = Array.from({ length: points }, (_, i) => {
      // closer together toward the edges, where you see them from the side
      const across = (i / (points - 1)) * 2 - 1;
      const a = Math.sign(across) * Math.abs(across) ** 0.8 * (Math.PI / 2);
      return i % 2 ? at(a, reach * 0.86, foot + CUT * (1 + luck(i, 5) * 0.3) * room, 0.73, FAR_END) : at(a, reach * 1.08 * (1 + luck(i, 3) * 0.24 * UNEVEN), foot - (0.04 + luck(i, 5) * 0.16 * UNEVEN) * room, 1.12, FAR_END);
    });
    const tip = put([0, top, 0], 0, 0, light * tone * (last ? 0.95 : 0.6), { snow: last ? 1 : 1 + ((1 - FAR_END) * hidden) / (1 - hidden) });
    for (let i = 1; i < points; i++) g.tri(tip, hem[i - 1], hem[i]);
  }
}

export function evergreen(pine: Pine, thick: number, stiff = false): Look {
  const own: Trunk = { top: 0.25, thick, flare: 0.75, color: BARK };
  return draw((g, level, next) => {
    g.stiff = stiff;
    const alike = ALIKE[level];
    if (level === 'shade' || level === 'far shade') {
      outline(g, pine, level === 'shade' ? 5 : 2, alike, true);
      return trunk(g, own, [2, 1]);
    }
    if (level < 5) skirts(g, pine, level as 0 | 1 | 2 | 3 | 4, alike[0]);
    else outline(g, level < 6 ? pine : { ...pine, tiers: level === 6 ? 3 : 1 }, level === 5 ? 3 : 2, alike);
    if (level < 6) trunkIn(g, own, level as Wooden, next);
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
  /** from further off there are half as many stems, which are thicker */
  const few = (level: Level | Shade) => level === 'far shade' || (typeof level === 'number' && level > 2);
  const stems = (g: Leafage, level: Wooden, next: Level) => {
    const thick = (u: number, as = few(level)) => (as ? 0.011 : 0.0078) - u * 0.003;
    culms.forEach((c, i) => {
      if (few(level) && i % 2) return;
      const own = 0.85 + noise(seed + c.a * 9) * 0.35;
      const then = (u: number) => (few(next) && i % 2 ? 0 : thick(u, few(next)));
      const lay = (from: number, to: number, sides: number, wide = 1, k = 1, more = {}) => bough(g, { from: onCulm(c, from), to: onCulm(c, to), thick: [thick(from) * wide, thick(to) * wide], next: [then(from), then(to)], color: [k * own, k * own, k * own], of: Of.Second, ...more }, sides, 1);
      if (level !== 0 && level !== 1) {
        for (const [from, to] of few(level) ? [[0, 0.7]] : [[0, 0.5], [0.5, 0.95]]) lay(from, to, 2);
        return;
      }
      for (let j = 0; j < JOINTS; j++) {
        const [from, to] = [(j / JOINTS) * 0.95, ((j + 1) / JOINTS) * 0.95];
        const joint = from + (to - from) * 0.92;
        lay(from, level ? to : joint, level ? 2 : 5);
        // a ring round it, which gets thinner and thinner before it's gone
        lay(joint, to, level ? 2 : 5, 1.2, 1.5, level ? { next: [0, 0], before: 0.004 } : {});
      }
    });
  };
  return draw((g, level, next) => {
    if (level === 6 || level === 7) return blots(g, level === 6 ? [{ at: [0.05, 0.86, 0], r: [0.13, 0.15, 0.13] }, { at: [-0.04, 0.58, 0], r: [0.13, 0.15, 0.13] }] : [{ at: [0, 0.72, 0], r: [0.15, 0.25, 0.15] }], seed, 1, 1.9, 1.15);
    const as = level === 'shade' ? 2 : level === 'far shade' ? 4 : level;
    sprigs(g, fans, seed, { n: FANS[as], next: FANS[as + 1], grow: 0.32, make: (to, t) => blades(to, t, [BLADES[as], BLADES[as + 1]], [WIDE[as], WIDE[as + 1]]) });
    stems(g, level, next);
  });
}

const PINE = { r: 0.31, h: 1.05, base: 0.14, tiers: 5, boughs: 12 };
const OAK: Trunk = { top: 0.62, thick: 0.047, flare: 0.75, color: BARK };

export const LOOKS = {
  pine: [evergreen({ ...PINE, seed: 3 }, 0.034), evergreen({ ...PINE, seed: 8, tiers: 6 }, 0.034)],
  spruce: [evergreen({ seed: 5, r: 0.19, h: 1.25, base: 0.1, tiers: 6, boughs: 10, afar: 1.12 }, 0.032)],
  broadleaf: BROAD.map((masses, i) =>
    leafy({
      masses,
      seed: 11 + i,
      tufts: 250,
      grows: LEAFY,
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
      grows: LEAFY,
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
