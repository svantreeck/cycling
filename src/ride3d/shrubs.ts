/**
 * Hydrangeas, roses, hedges and bushes. You ride right past them, so nothing of theirs turns to face you, as the leaves of a tree do
 * from further off (leafage.ts). Each is a soft mound, or a clipped one, painted with leaves. What grows on that has a place, a size
 * and a direction of its own, and keeps them in every shape: from further off it only gets plainer.
 */
import { draw, type Level, type Look } from './crowns';
import { apart, clamp01, cross, dot, Goes, length, noise, Of, plus, smooth, soften, times, tint, TURN, unit, UP, type Leafage, type Mass, type V2, type V3 } from './leafage';
import type { Steps } from './steps';

// ------------------------------------------------------------------ what it all grows on

/** the outside of a shrub: the spot on it in any direction from its middle */
type Skin = (way: V3) => V3;

/** none is quite even: it goes in and out by this much, in waves that go these ways, so close together */
const WAVES = 0.014;
const GO: V3[] = [[17, 6, -11], [-9, 21, 7], [6, -10, 19]];
function waves(p: V3) {
  let sum = 0;
  for (let i = 0; i < GO.length; i++) sum += Math.sin(dot(GO[i], p) + i * 2);
  return sum * (WAVES / GO.length);
}

/** two masses go on into each other softly: the less this is, the softer */
const MEETS = 9;
/** round masses that all lie round one spot, as one mound */
export function moundOf(masses: Mass[], mid: V3): Skin {
  const each = masses.map(({ at, r }) => ({ r, from: [(mid[0] - at[0]) / r[0], (mid[1] - at[1]) / r[1], (mid[2] - at[2]) / r[2]] as V3 }));
  return (way) => {
    const d = unit(way);
    let sum = 0;
    for (const { r, from } of each) {
      const on: V3 = [d[0] / r[0], d[1] / r[1], d[2] / r[2]];
      const [a, b, c] = [dot(on, on), dot(on, from), dot(from, from) - 1];
      const far = b * b > a * c ? (Math.sqrt(b * b - a * c) - b) / a : 0;
      if (far > 0) sum += far ** MEETS;
    }
    const p = plus(mid, d, sum ** (1 / MEETS));
    return plus(p, d, waves(p));
  };
}
/** something that's clipped to an even shape */
export interface Clipped extends Mass {
  /** 2, as it is without, is round, and the more the squarer */
  box?: number;
  /** the same for its two ends, if it's long: the more, the longer it goes straight on between them, and into the next length of it */
  ends?: number;
  /** how much narrower it is at the top, 0…1 */
  slim?: number;
}
/** how far out this is in a square that reaches 1 each way, if its corners are so round */
const inBox = (x: number, y: number, box: number) => (Math.abs(x) ** box + Math.abs(y) ** box) ** (1 / box);
export const clippedTo = ({ at, r, box = 2, ends = box, slim = 0 }: Clipped): Skin => (way) => {
  const k = 1 / inBox(inBox(way[0], way[1], box), way[2], ends);
  const x = way[0] * k;
  const y = way[1] * k;
  const z = way[2] * k;
  const w = 1 - (slim * (y + 1)) / 2;
  const off: V3 = [x * r[0] * w, y * r[1], z * r[2] * w];
  const p = plus(at, off);
  return plus(p, unit(off), waves(p));
};
/** which way it faces there */
function faces(skin: Skin, way: V3): V3 {
  const d = unit(way);
  const ways = across(d);
  const along = (v: V3) => plus(skin(plus(d, v, 0.06)), skin(plus(d, v, -0.06)), -1);
  return unit(cross(along(ways[0]), along(ways[1])));
}

/** two ways across something that faces `n`, the second a quarter turn on from the first */
function across(n: V3): [V3, V3] {
  const one = unit(Math.abs(n[1]) > 0.95 ? cross(n, [1, 0, 0]) : cross(UP, n));
  return [one, cross(n, one)];
}
/** out from something that faces `n`, so far round it */
const outward = (ways: [V3, V3], turn: number): V3 => plus(times(ways[0], Math.cos(turn)), ways[1], Math.sin(turn));
/** from facing `n` turned by `a` toward `out` */
const turned = (n: V3, out: V3, a: number): V3 => plus(times(n, Math.cos(a)), out, Math.sin(a));

/** Directions all over a shrub, in rows, and where its picture is there. */
interface Net {
  /** Nothing is drawn to an empty one. Without a place of its own a corner has the one that's `laid` there. */
  rows: { way: V3; uv?: V2 }[][];
  /** each goes all the way round it */
  closed: boolean;
  /** how far round the picture that's laid over it goes, 0…1, and how many times as fine as most it is */
  fan?: number;
  fine?: number;
}
/** so much of its picture is on each meter of it */
const PICTURES = 1.1;
/** Where the picture is that's laid over a shrub, and hangs down all round it: as far from its own middle as it is down from the top, along the skin. On something pointed it would be in folds: there it's cut open, as if you made a cone of paper. `round`: how far round that it is. */
function laid(skin: Skin, way: V3, fan: number, round: number): V2 {
  const out = Math.hypot(way[0], way[2]);
  if (out < 1e-6) return [0, 0];
  const [down, steps] = [Math.atan2(out, way[1]), 8];
  let [far, last] = [0, skin(UP)];
  for (let i = 1; i <= steps; i++) {
    const a = (down * i) / steps;
    const p = skin([(way[0] / out) * Math.sin(a), Math.cos(a), (way[2] / out) * Math.sin(a)]);
    far += length(plus(p, last, -1));
    last = p;
  }
  const turn = fan < 1 ? round * TURN * fan : Math.atan2(last[2], last[0]);
  return [Math.cos(turn) * far * PICTURES, Math.sin(turn) * far * PICTURES];
}
/** rows round it, so far down from its top (radians), with so many corners each */
export const domed = (rows: number[], n: number, fan = 1, fine = 1): Net => ({
  // one that's cut open has two corners where it is
  closed: fan === 1,
  rows: rows.map((a) =>
    Array.from({ length: a ? n + (fan < 1 ? 1 : 0) : 1 }, (_, i) => {
      const t = (i / n) * TURN;
      return { way: [Math.sin(a) * Math.cos(t), Math.cos(a), -Math.sin(a) * Math.sin(t)] };
    }),
  ),
  fan,
  fine,
});
/** rows over something long from side to side, this far along it. Its ends have their picture to themselves, or it would be smeared there */
export const along = ({ r, box = 2, ends = box }: Clipped, rows: number[], over: number[]): Net => {
  const spot = (a: number): V2 => {
    const out = inBox(Math.sin(a), Math.cos(a), box);
    return [Math.sin(a) / out, Math.cos(a) / out];
  };
  /** how far that is from the top, over its side */
  const down = (a: number) => {
    const all = Array.from({ length: 17 }, (_, i) => spot((a * i) / 16));
    return Math.sign(a) * all.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot((x - all[i][0]) * r[0], (y - all[i][1]) * r[1]), 0);
  };
  const row = (z: number, angles = over, atEnd = true): Net['rows'][0] => {
    const left = (1 - Math.abs(z) ** ends) ** (1 / ends);
    return angles.map((a) => {
      const [x, y] = spot(a).map((v) => v * left);
      return { way: [x, y, z], uv: (atEnd ? [x * r[0], y * r[1]] : [z * r[2], down(a)]).map((v) => v * PICTURES) as V2 };
    });
  };
  const end = Math.max(...rows);
  // an end goes all the way round its middle, along the ground too
  const round = [...over, over[0]];
  return { closed: false, rows: [row(-1, [0]), row(-end, round), [], ...rows.map((z) => row(z, over, false)), [], row(end, round), row(1, [0])] };
};

/** how light it is there: darker low down, and where it faces down */
const lightAt = (p: V3, n: V3) => soften((0.62 + 0.34 * clamp01(p[1]) ** 0.8) * (0.86 + 0.16 * n[1]));
const snowOn = (n: V3) => smooth(0.05, 0.75, n[1]);

/** Where the corners of a shrub are, which way it faces there, and where its picture is. They're worked out once for all the shapes that have them, which are made one after the other: of a hedge with roses in it there are ten. */
const lately = { on: null as Skin | null, nets: new Map<Net, { p: V3; n: V3; uv: V2 }[][]>() };
function cornersOf(skin: Skin, net: Net) {
  if (lately.on !== skin) Object.assign(lately, { on: skin, nets: new Map() });
  const { rows, fan = 1, fine = 1 } = net;
  const corners = lately.nets.get(net) ?? rows.map((row) => row.map(({ way, uv }, i) => ({ p: skin(way), n: faces(skin, way), uv: uv ?? (laid(skin, way, fan, i / Math.max(1, row.length - 1)).map((v) => v * fine) as V2) })));
  lately.nets.set(net, corners);
  return corners;
}

/** The mound itself, `more` larger than it is. Where it faces up by more than `young` it's of its second color. */
function body(g: Leafage, skin: Skin, net: Net, light: number, more = 0, young = 2) {
  const { closed } = net;
  let last: number[] = [];
  for (const row of cornersOf(skin, net)) {
    const here = row.map(({ p, n, uv }) => g.put(more ? plus(p, n, more) : p, n, light * lightAt(p, n), { uv, snow: snowOn(n), of: n[1] > young ? Of.Second : Of.Leaves, goes: Goes.Inside }));
    const most = Math.max(last.length, here.length);
    for (let i = 0; last.length && here.length && i < most - (closed ? 0 : 1); i++) {
      const j = (i + 1) % most;
      if (here.length > 1) g.tri(last[i % last.length], here[i], here[j]);
      if (last.length > 1) g.tri(last[i], here[j % here.length], last[j]);
    }
    last = here;
  }
}

/** a spot on it, and which way it faces there */
interface Spot {
  p: V3;
  n: V3;
}
/** `n` spots all over it that lie higher than `low`, and no further `along` it than that, each as far as can be from those before it. `down` is how far down the last of them are, from its middle: 1 straight up, -1 straight down */
function spots(skin: Skin, n: number, seed: number, low: number, { down = -0.6, along = Infinity } = {}): Spot[] {
  const many = n * 6;
  const all = Array.from({ length: many }, (_, i) => {
    const y = 1 - ((1 - down) * (i + 0.5)) / many;
    const [s, t] = [Math.sqrt(1 - y * y), i * 2.39996 + seed];
    const way: V3 = [Math.cos(t) * s, y, Math.sin(t) * s];
    return { p: skin(way), way };
  }).filter(({ p }) => p[1] > low && Math.abs(p[2]) < along);
  return apart(all, n).map(({ p, way }) => ({ p, n: faces(skin, way) }));
}

// ------------------------------------------------------------------ leaves

/** the outline of a leaf up one side, between its stalk and its tip: how far along it is, and how far out for how wide it is. A plain one has a single corner there */
const SIDE: V2[] = [[0.24, 0.8], [0.62, 1]];
const PLAIN: V2 = [0.46, 1.12];
/** how light it is at its stalk and at its tip, how much one half differs from the other, and how much it's folded along its middle */
const [STALK, TIP, HALF, FOLD] = [0.72, 1.14, 0.07, 0.17];

interface Leaf {
  /** where it begins, which way it goes, and which way its upper side is */
  from: V3;
  way: V3;
  over: V3;
  long: number;
  /** for how long it is */
  wide: number;
  light: number;
  of?: Of;
}
/** how much a leaf bends down toward its tip */
const BENDS = 0.22;
/** A leaf of its own. By the time the next shape takes over it's plain, if it isn't already, or it has gone. */
function leaf(g: Leafage, { from, way, over, long, wide, light, of = Of.Leaves }: Leaf, plain: boolean, stays: boolean) {
  const side = unit(cross(over, way));
  const top = cross(way, side);
  const color = tint(light);
  const n = unit(plus(top, way, -0.1));
  const snow = snowOn(n);
  const spot = (along: number, out: number) => plus(plus(plus(from, way, along * long), side, (out * long * wide) / 2), top, (FOLD * Math.abs(out) * wide - BENDS * along * along) * long);
  const put = (along: number, out: number, k: number, to = out) => g.leaf(spot(along, out), n, along * long, times(color, k), of, snow, stays ? spot(along, to) : from, stays ? along * long : 0);
  const [stalk, tip] = [put(0, 0, STALK), put(1, 0, TIP)];
  for (const s of [1, -1]) {
    const k = 1 + s * HALF;
    const edge = plain ? [put(PLAIN[0], s * PLAIN[1], k)] : SIDE.map(([a, out]) => put(a, s * out, k, s * PLAIN[1] * (a < PLAIN[0] ? a / PLAIN[0] : (1 - a) / (1 - PLAIN[0]))));
    const all = [stalk, ...edge, tip];
    for (let j = 2; j < all.length; j++) g.tri(all[0], all[s > 0 ? j : j - 1], all[s > 0 ? j - 1 : j]);
  }
}

// ------------------------------------------------------------------ flowers

/** One flower, or one head of them: its middle, which way it faces, how big it is, how light, and a number of its own. */
interface Bloom extends Spot {
  r: number;
  light: number;
  seed: number;
}
type Blooms = (g: Leafage, one: Bloom, level: Level) => void;

/** how a ball of flowers is drawn in each shape: rows of corners from its top down (radians), and how many there are in each. With fewer it's a little larger, to look as large */
const BALLS: Partial<Record<Level, { rows: number[]; n: number; size: number }>> = {
  0: { rows: [0, 0.75, 1.75], n: 7, size: 0.93 },
  1: { rows: [0, 0.6, 1.2, 1.85], n: 9, size: 1 },
  2: { rows: [0, 0.95, 1.85], n: 6, size: 1.04 },
  3: { rows: [0, 0.95, 1.85], n: 4, size: 1.12 },
  4: { rows: [0, 1.5], n: 3, size: 1.5 },
};
/** how much of its picture is on a ball, for each meter of the way down it */
const PETALED = 1.2;
/** how many little flowers there are on one up close, how far down they go (radians), how big each is for how big the ball is, and how dark it is in between */
const [LITTLE, DOWN, SIZE, BETWEEN] = [17, 1.95, 0.42, 0.72];
/** each has four broad petals, which go so far round to either side, and a dark middle */
const [BROAD, EYE, PETAL] = [0.56, 0.74, 1.08];
/** A big round head of little flowers. Up close they're all there, and on the way to the next shape they spread out flat until you can't see in between. From there on it's a ball that's painted with them. */
export const head: Blooms = (g, { p: mid, n, r, light, seed }, level) => {
  const ways = across(n);
  const { rows, n: round, size } = BALLS[level]!;
  const roll = noise(seed) * TURN;
  const near = level === 0;
  // darker where it goes in between the leaves, and below
  const shade = (out: V3, a: number) => light * (0.58 + 0.48 * smooth(2, 0.5, a)) * (0.84 + 0.2 * out[1]);
  // some are a little bluer than the rest
  const blue = (noise(seed + 9) - 0.5) * 2;
  const color = (k: number): V3 => {
    const [x, y, z] = tint(k);
    return [x * (1 - 0.06 * blue), y * (1 - 0.05 * blue), z * (1 + 0.08 * blue)];
  };
  let last: number[] = [];
  rows.forEach((a, j) => {
    const ring = Array.from({ length: a ? round : 1 }, (_, i) => {
      // every other row is turned by half a corner
      const t = ((i + (j % 2) / 2) / round) * TURN + roll;
      const out = turned(n, outward(ways, t), a);
      const own = near ? BETWEEN : 1 + (noise(seed + i * 3.3 + j * 7.7) - 0.5) * (level > 1 ? 0.2 : 0.34);
      const far = a * r * PETALED;
      return g.put(plus(mid, out, r * size), out, color(shade(out, a) * own), { of: Of.Second, goes: Goes.Inside, snow: snowOn(out), uv: [Math.cos(t) * far + roll, Math.sin(t) * far] });
    });
    for (let i = 0; last.length && i < round; i++) {
      const k = (i + 1) % round;
      if (last.length === 1) g.tri(last[0], ring[i], ring[k]);
      else if (j % 2) {
        g.tri(last[i], ring[i], last[k]);
        g.tri(last[k], ring[i], ring[k]);
      } else {
        g.tri(last[i], ring[i], ring[k]);
        g.tri(last[i], ring[k], last[k]);
      }
    }
    last = ring;
  });
  if (!near) return;
  for (let i = 0; i < LITTLE; i++) {
    const luck = (k: number) => noise(seed + i * 1.7 + k * 3.1) - 0.5;
    const a = Math.acos(1 - ((1 - Math.cos(DOWN)) * (i + 0.5)) / LITTLE);
    const out = turned(n, outward(ways, i * 2.39996 + roll + luck(1) * 0.5), a);
    const looks = unit(plus(out, [luck(2), luck(3), luck(4)], 0.3));
    const four = across(looks);
    const [wide, turn] = [r * SIZE * (1 + luck(5) * 0.3), luck(6) * TURN];
    const one = color(shade(out, a) * (1.04 + luck(7) * 0.24));
    const foot = plus(mid, out, r * 0.97);
    const put = (p: V3, k: number, then: V3) => g.leaf(p, out, 0, times(one, k), Of.Second, snowOn(looks), plus(mid, unit(plus(then, mid, -1)), r), 0);
    const eye = put(foot, EYE, foot);
    for (let j = 0; j < 4; j++) {
      const own = PETAL * (1 + (noise(seed + i * 5.3 + j) - 0.5) * 0.12);
      const [left, right] = [-1, 1].map((s) => {
        const at = (by: number, far: number) => plus(foot, outward(four, turn + (j / 4) * TURN + s * by), wide * far);
        return put(plus(at(BROAD, 1), looks, wide * 0.04), own, at(TURN / 8, 1.2));
      });
      g.tri(eye, left, right);
    }
  }
};

/** the petals of a rose, ring over ring: how many, from where they go out and down to where, how far up they are there, and how light. Together they're a round heap: as open cups they'd be all spikes from the side. Where they begin it's dark, under the edge of the next ring, and further in they're redder */
const ROSE = [
  { n: 5, from: 0.68, out: 1, high: 0.36, up: 0.06, dark: 0.82, pale: 1.18 },
  { n: 5, from: 0.38, out: 0.78, high: 0.62, up: 0.38, dark: 0.76, pale: 1.15 },
  { n: 3, from: 0, out: 0.48, high: 0.8, up: 0.64, dark: 0.8, pale: 1.1 },
];
const REDDER: V3 = [1, 0.84, 0.88];
/** A rose. From further off it's two rings, and then a round thing that's darker in its middle. */
export const rose: Blooms = (g, { p, n, r, light, seed }, level) => {
  const ways = across(n);
  const roll = noise(seed) * TURN;
  let color = tint(light);
  const put = (turn: number, out: number, up: number, k: number) => {
    const way = outward(ways, turn);
    const at = plus(plus(p, way, out * r), n, up * r);
    return g.leaf(at, unit(plus(n, way, out * 0.9)), 0, times(color, k), Of.Second, snowOn(n), at, 0);
  };
  const ring = (corners: number, out: number, up: number, k: number, by = 0) => Array.from({ length: corners }, (_, i) => put(roll + ((i + by) / corners) * TURN, out, up, k));
  if (level === 0) {
    ROSE.forEach(({ n: petals, from, out, high: top, up, dark, pale }, i) => {
      const half = TURN / petals / 2;
      const start = roll + i * 0.63;
      const inner = from ? Array.from({ length: petals }, (_, j) => put(start + (j / petals) * TURN - half, from, top, dark)) : Array<number>(petals).fill(put(0, 0, top, dark));
      for (let j = 0; j < petals; j++) {
        const luck = (k: number) => noise(seed + i * 7.1 + j * 2.3 + k) - 0.5;
        const t = start + (j / petals) * TURN + luck(1) * 0.12;
        const [far, high, own] = [out * (1 + luck(2) * 0.1), up + luck(3) * 0.03, pale * (1 + luck(4) * 0.14)];
        // one side of each lies over the next
        const [a, b, c] = [put(t - half * 1.06, far * 0.94, high - 0.02, own * 0.9), put(t, far * 1.04, high, own), put(t + half * 1.06, far * 0.94, high + 0.03, own * 1.03)];
        const [left, right] = [inner[j], inner[(j + 1) % petals]];
        g.tri(left, a, b);
        if (from) g.tri(left, b, right);
        g.tri(right, b, c);
      }
      color = color.map((v, k) => v * REDDER[k]) as V3;
    });
    return;
  }
  if (level === 1) {
    const [mid, dark, edge] = [put(0, 0, 0.84, 1.02), ring(5, 0.54, 0.42, 0.86), ring(5, 1.08, 0.1, 1.16, 0.5)];
    g.fan(mid, dark);
    for (let i = 0; i < 5; i++) {
      const j = (i + 1) % 5;
      g.tri(dark[i], edge[i], dark[j]);
      g.tri(dark[j], edge[i], edge[j]);
    }
    return;
  }
  const corners = level < 3 ? 5 : level < 4 ? 4 : 3;
  g.fan(put(0, 0, 0.7, level < 4 ? 0.8 : 1), ring(corners, 0.96 * Math.sqrt(Math.PI / ((corners / 2) * Math.sin(TURN / corners))), 0.08, 1.1));
};

/** the corners of a petal: how far round from its middle, how far out, and how far up */
const PETALS: V3[] = [[-0.47, 0.86, 0.1], [0, 1.12, 0.18], [0.47, 0.86, 0.16]];
/** A flower with five broad petals and a dark eye. From further off it has five corners. */
export const fivePetals: Blooms = (g, { p, n, r, light, seed }, level) => {
  const ways = across(n);
  const color = tint(light);
  const roll = noise(seed) * TURN;
  const put = (turn: number, out: number, up: number, k: number, tone: V3 = [1, 1, 1]) => {
    const way = outward(ways, turn);
    const at = plus(plus(p, way, out * r), n, up * r);
    return g.leaf(at, unit(plus(n, way, out * 0.4)), 0, [color[0] * tone[0] * k, color[1] * tone[1] * k, color[2] * tone[2] * k], Of.Second, snowOn(n), at, 0);
  };
  const eye = put(0, 0, level ? 0.16 : -0.05, level < 4 ? 0.72 : 1, level < 4 ? [1, 0.72, 0.7] : undefined);
  if (level === 0) {
    for (let j = 0; j < 5; j++) {
      const own = 1.1 + (noise(seed + j * 2.3) - 0.5) * 0.18;
      const [a, b, c] = PETALS.map(([by, out, up], k) => put(roll + (j / 5) * TURN + by, out, up, own * (1 + k * 0.03)));
      g.tri(eye, a, b);
      g.tri(eye, b, c);
    }
    return;
  }
  const corners = level < 3 ? 5 : level < 4 ? 4 : 3;
  g.fan(eye, Array.from({ length: corners }, (_, i) => put(roll + (i / corners) * TURN, 1.06, 0.1, 1.08)));
};

// ------------------------------------------------------------------ and all of it together

export interface Shrub {
  /** what it all grows on, its corners up close and from further off, and how light it is */
  skin: Skin;
  net: [fine: Net, plain: Net, last: Net];
  light?: number;
  seed: number;
  /** leaves all over it: how many, how long each is, how wide for that, how much they stand up from it (radians), and how much they all point up along it, 0…1. None begins higher up than `top`, if it says so */
  leaves?: { n: number; long: number; wide: number; stands: number; up: number; top?: number };
  /** Young shoots on top of it, close together, two leaves and a bud each: how many, and how long those are. They're of its second color, and so is all of it that faces up. */
  shoots?: { n: number; long: number };
  blooms?: {
    n: number;
    make: Blooms;
    size: number;
    /** how much they differ in that, how much they face up, and how far out of the leaves they are, for how big they are */
    varies: number;
    up: number;
    out: number;
    /** none of them is lower than this, or further along it, where they'd stick out of the next length of a hedge */
    low: number;
    along?: number;
    /** up to so many grow close together */
    together?: number;
    /** they grow in small sprays, wherever luck has it, instead of all over it */
    sprays?: boolean;
    /** each has leaves round it, which go in between it and the next ones, so far at most */
    leaves?: { most: number; wide: number };
  };
}

/** the share of the leaves that's left in each shape */
const LEFT: Partial<Record<Level, number>> = { 0: 1, 1: 1, 2: 0.6, 3: 0.3 };
/** only so many flowers are left in the last shape, each at most as many times as large: together they're a little larger than all of them were */
const LAST = { n: 16, size: 2, all: 1.15 };

/** For each of these, where there's room between those round it: which way that is, as for `outward`, and how far the middle of it is off. */
function rooms(all: Spot[], most: number) {
  return all.map(({ p, n }) => {
    const ways = across(n);
    const round = all
      .map((o) => plus(o.p, p, -1))
      .filter((v) => dot(v, v) > 1e-9 && dot(v, v) < 4 * most * most)
      .map((v) => ({ turn: Math.atan2(dot(v, ways[1]), dot(v, ways[0])), far: Math.sqrt(dot(v, v)) }))
      .sort((a, b) => a.turn - b.turn);
    return round
      .map(({ turn, far }, i) => {
        const next = round[(i + 1) % round.length];
        const gap = (next.turn - turn + TURN) % TURN || TURN;
        return { turn: turn + gap / 2, gap, far: Math.min(most, (far + next.far) / 4 / Math.max(0.35, Math.cos(Math.min(1.3, gap / 2)))) };
      })
      .filter(({ gap }) => gap > 0.55);
  });
}

/** how many flowers there are in a spray, as often as each of these is here, and how far from each other, for how big they are */
const SPRAYS = [1, 1, 1, 1, 2, 2, 2, 3, 3, 5];
const SPRAY: V2 = [1.5, 2.3];
/** fewer grow on top, this much as often: you look along that, and they'd lie in one stripe */
const ON_TOP = 0.4;
/** Where flowers grow in small sprays, wherever luck has it: by chance some are close to each other, and elsewhere there's none for a while. The first of each spray come first. */
function sprayed(skin: Skin, { n, low, along, size }: NonNullable<Shrub['blooms']>, seed: number): Spot[] {
  const luck = (i: number, k: number) => noise(seed * 5 + i * 3.7 + k);
  const all = spots(skin, 420, seed, low, { along })
    .map(({ p, n: looks }, i) => ({ p: plus(p, outward(across(looks), luck(i, 1) * TURN), luck(i, 2) * 0.04), n: looks, i, last: -Math.log(Math.max(1e-6, luck(i, 0))) / (1 + (ON_TOP - 1) * smooth(0.5, 0.85, looks[1])) }))
    .sort((a, b) => a.last - b.last);
  const [firsts, others]: Spot[][] = [[], []];
  const free = (p: V3) => [...firsts, ...others].every((o) => length(plus(o.p, p, -1)) > size * SPRAY[0]);
  for (const { p, n: looks, i } of all) {
    if (firsts.length + others.length >= n) break;
    if (!free(p)) continue;
    firsts.push({ p, n: looks });
    for (let j = 1; j < SPRAYS[Math.floor(luck(i, 3) * SPRAYS.length)]; j++) {
      const next = plus(p, outward(across(looks), luck(i, 3 + j) * TURN), size * (SPRAY[0] + (SPRAY[1] - SPRAY[0]) * luck(i, 9 + j)));
      if (next[1] < low! || Math.abs(next[2]) > (along ?? Infinity) || !free(next)) continue;
      others.push({ p: next, n: looks });
    }
  }
  return [...firsts, ...others].slice(0, n);
}

/** where flowers grow: the first of each group is as far as can be from those of the others */
function grouped(skin: Skin, { n, low, along, size, together = 1 }: NonNullable<Shrub['blooms']>, seed: number): Spot[] {
  const some = spots(skin, Math.ceil((n * 2) / (together + 1)), seed, low, { along });
  if (together < 2) return some;
  const more = some.flatMap(({ p, n: looks }, i) => {
    const s = seed * 7 + i * 5.7;
    const ways = across(looks);
    return Array.from({ length: Math.floor(noise(s) * together) }, (_, j): Spot => ({ p: plus(p, outward(ways, noise(s + 1) * TURN + j * 1.9), size * (1.7 + noise(s + j + 2) * 0.5)), n: looks }));
  });
  return [...some, ...more].slice(0, n);
}

/** how far down the top of a shrub shoots grow (see `spots`), and what each is made of: how far round it that is, how far it leans out, how long it is, how wide for that, and how light */
const SHOOTS = {
  down: 0.45,
  each: [
    { by: 0, stands: 0.8, size: 1, wide: 0.46, light: 1 },
    { by: TURN / 2 - 0.4, stands: 0.62, size: 0.84, wide: 0.46, light: 1.06 },
    { by: TURN / 4, stands: 0.12, size: 0.74, wide: 0.24, light: 1.14 },
  ],
};
/** so much of a shrub with shoots is of their color: all that faces up by more than this */
const YOUNG = 0.5;

/** whether a leaf that goes this way, and is so long and so wide, runs into a flower */
function runsInto({ p, r }: Bloom, from: V3, way: V3, long: number, wide: number) {
  const to = plus(p, from, -1);
  const off = plus(to, way, -Math.max(0, Math.min(long, dot(to, way))));
  return dot(off, off) < (r * 0.95 + wide / 2) ** 2;
}

/** a flower, and the spot on the shrub that it grows from */
type Grown = Bloom & { foot: Spot };
function flowersOf({ skin, seed, blooms }: Shrub): Grown[] {
  if (!blooms) return [];
  const { size, varies, up, out } = blooms;
  return (blooms.sprays ? sprayed(skin, blooms, seed) : grouped(skin, blooms, seed)).map(({ p, n }, i) => {
    const s = seed * 31 + i * 7.3;
    const r = size * (1 + (noise(s + 1) - 0.5) * 2 * varies);
    const looks = unit(plus(n, [noise(s + 3) - 0.5, up, noise(s + 4) - 0.5]));
    return { p: plus(p, looks, r * out), n: looks, r, light: (0.86 + 0.14 * clamp01(p[1])) * (1 + (noise(s + 2) - 0.5) * 0.16), seed: s, foot: { p, n } };
  });
}

/** the leaves round each flower, one into every room there is between it and the next ones */
function collarsOf({ blooms }: Shrub, flowers: Grown[]): Leaf[] {
  if (!blooms?.leaves) return [];
  const { most, wide } = blooms.leaves;
  const room = rooms(flowers.map(({ foot }) => foot), most);
  return flowers.flatMap(({ foot: { p, n }, r, seed }, i) =>
    room[i].map(({ turn, far }, j) => {
      const luck = (k: number) => noise(seed + j * k);
      const out = outward(across(n), turn);
      return {
        from: plus(plus(p, out, r * 0.4), n, -0.01),
        way: turned(n, out, Math.PI / 2 - 0.3 - luck(1.3) * 0.3),
        over: n,
        long: (far - r * 0.4) * (1.15 + luck(2.1) * 0.3),
        wide,
        light: (0.84 + 0.16 * clamp01(p[1])) * (0.88 + luck(3.7) * 0.3),
      };
    }),
  );
}

/** no leaf grows or hangs lower than this, or the side of it would seem to lie on the grass next to it */
const HANGS = 0.07;
/** leaves all over it, of which none sticks out of a flower */
function leavesOf({ skin, seed, leaves }: Shrub, flowers: Grown[]): Leaf[] {
  if (!leaves) return [];
  const { n: most, long: usual, wide, stands, up, top = Infinity } = leaves;
  return spots(skin, most, seed + 5, HANGS).flatMap(({ p, n }, i): Leaf[] => {
    const luck = (k: number) => noise(seed * 17 + i * 3.9 + k) - 0.5;
    // up along it, and on top of it any way
    const out = unit(plus(times(outward(across(n), luck(1) * TURN), 1 - up), plus(UP, n, -n[1]), up));
    const way = turned(n, out, Math.PI / 2 - stands * (1 + luck(2) * 0.9));
    const [from, long] = [plus(p, n, -0.008), usual * (1 + luck(3) * 0.6)];
    if (p[1] > top || from[1] + way[1] * long < HANGS || flowers.some((one) => runsInto(one, from, way, long, long * wide))) return [];
    return [{ from, way, over: n, long, wide: wide * (1 + luck(4) * 0.3), light: lightAt(p, n) * (1.1 + luck(5) * 0.36) }];
  });
}

/** its young shoots: the leaves of each */
function shootsOf({ skin, seed, shoots }: Shrub): Leaf[][] {
  if (!shoots) return [];
  return spots(skin, shoots.n, seed + 11, 0, SHOOTS).map(({ p, n }, i) => {
    const luck = (k: number) => noise(seed * 13 + i * 4.3 + k) - 0.5;
    const grows = unit(plus(plus(n, UP, 0.7), [luck(1), 0, luck(2)], 0.7));
    const ways = across(grows);
    const [turn, long, light] = [luck(3) * TURN, shoots.long * (1 + luck(4) * 0.5), 1.02 + luck(5) * 0.3];
    return SHOOTS.each.map((one) => ({
      from: plus(p, n, -0.01),
      way: turned(grows, outward(ways, turn + one.by), one.stands),
      over: grows,
      long: long * one.size,
      wide: one.wide,
      light: light * one.light,
      of: Of.Second,
    }));
  });
}

/** where everything is on a shrub */
interface Plan {
  flowers: Grown[];
  leaves: Leaf[];
  shoots: Leaf[][];
}
function* plan(of: Shrub): Steps<Plan> {
  const flowers = flowersOf(of);
  yield;
  const leaves = [...collarsOf(of, flowers), ...leavesOf(of, flowers)];
  yield;
  return { flowers, leaves, shoots: shootsOf(of) };
}

/** how light it is between its leaves */
const DARK = 0.8;
export function shrub(spec: Shrub): Look {
  const { skin, net: [fine, plain, last], light = DARK, blooms } = spec;
  /** All its shapes have everything in the same place. They're made one after the other, and once they're there nobody needs this any more. */
  let planned: Plan | undefined;
  return draw(function* (g, level, next) {
    if (typeof level !== 'number') return body(g, skin, level === 'shade' ? plain : last, 1, 0.04);
    const { flowers, leaves, shoots } = (planned ??= yield* plan(spec));
    if (next === level) planned = undefined;
    body(g, skin, level < 3 ? fine : level < 6 ? plain : last, light, level < 4 ? 0 : 0.02, spec.shoots && YOUNG);
    yield;
    /** the first of these, as many as there are in this shape, and whether each is in the next one too */
    const some = <T>(all: T[], make: (one: T, stays: boolean) => void) => {
      const [here, then] = [level, next].map((l) => Math.round((LEFT[l] ?? 0) * all.length));
      all.slice(0, here).forEach((one, i) => make(one, i < then));
    };
    some(leaves, (one, stays) => leaf(g, one, level > 0, stays));
    // from further off a shoot has lost its bud
    some(shoots, (all, stays) => all.slice(0, level < 2 ? 3 : 2).forEach((one, j) => leaf(g, one, level > 0, stays && (j < 2 || next < 2))));
    if (!blooms) return;
    if (level < 6) flowers.forEach((one) => blooms.make(g, one, level));
    else {
      const left = flowers.slice(0, LAST.n);
      const size = Math.min(LAST.size, LAST.all * Math.sqrt(flowers.length / left.length));
      left.forEach((one) => blooms.make(g, { ...one, r: one.r * size }, 4));
    }
  });
}
