/**
 * The trees: pines, slim spruces, round broadleaf trees, white-trunked birches and clumps of bamboo, in a mix that suits each route.
 *
 * There are thousands along a loop, so each shape is modeled twice, full and simple, and drawn instanced. As the
 * camera moves on, trees swap between the two at FULL_M (Forest.update), beyond the reach of the shadows, so only the
 * full ones need to cast any. Bamboo and leafy trees have a third, in between, as their crowns have many triangles, and far
 * off there are two more, simpler still. Those out of view aren't drawn at all, nor are those behind a hill or a house.
 */
import * as THREE from 'three/webgpu';
import type { LandId } from '../game/routes';
import type { JadePart } from './jade/land';
import { clad } from './coverings';
import { manyLater } from './late';
import { downhill } from './foliage';
import type { Glance } from './hidden';
import { bySquare, shadowEnd, View } from './squares';
import type { Wind } from './wind';

export const TREE_KINDS = ['pine', 'spruce', 'broadleaf', 'birch', 'bamboo'] as const;
export type TreeKind = (typeof TREE_KINDS)[number];

/** one kind's part of a route's woods */
export interface Wood {
  kind: TreeKind;
  /** out of 100 */
  share: number;
  /** the first ones are the most common */
  colors: string[];
}

export const WOODS: Record<LandId, Wood[]> = {
  // farmland: mostly leafy trees and birches
  valley: [
    { kind: 'broadleaf', share: 48, colors: ['#4f8a3a', '#3c7f43', '#5f9a44', '#2f6b3a', '#c9a43a'] },
    { kind: 'birch', share: 24, colors: ['#6fa548', '#7fae4c', '#5f9a44', '#c9a43a'] },
    { kind: 'pine', share: 18, colors: ['#2f6b3a', '#2a5e44', '#3c7f43'] },
    { kind: 'spruce', share: 10, colors: ['#2a5e44', '#2f6b3a'] },
  ],
  // the downs: a bit of everything, on the turn to autumn
  rolling: [
    { kind: 'broadleaf', share: 30, colors: ['#4f8a3a', '#c8612f', '#3c7f43', '#d98c2b', '#a8432c'] },
    { kind: 'birch', share: 22, colors: ['#7fae4c', '#d9a23a', '#6fa548'] },
    { kind: 'pine', share: 28, colors: ['#2f6b3a', '#3c7f43', '#2a5e44'] },
    { kind: 'spruce', share: 20, colors: ['#2a5e44', '#2f6b3a'] },
  ],
  // the highlands: full autumn color among dark evergreens
  emberwood: [
    { kind: 'broadleaf', share: 48, colors: ['#c8612f', '#d98c2b', '#a8432c', '#8f2f24', '#e0a03a'] },
    { kind: 'birch', share: 12, colors: ['#e0a03a', '#d98c2b'] },
    { kind: 'pine', share: 20, colors: ['#2a5e44', '#3c5f3a'] },
    { kind: 'spruce', share: 20, colors: ['#2a5e44', '#24503c'] },
  ],
  // the lake: dark spruces on the slopes, among fresh green
  lake: [
    { kind: 'broadleaf', share: 40, colors: ['#5d9a45', '#4a8a48', '#74ab4c', '#3c7f43'] },
    { kind: 'spruce', share: 34, colors: ['#2a5e44', '#2f6b3a', '#24503c'] },
    { kind: 'pine', share: 16, colors: ['#2f6b3a', '#2a5e44'] },
    { kind: 'birch', share: 10, colors: ['#8dbb55', '#7fae4c'] },
  ],
  // the roads to Jadewater; JADE_WOODS has its own
  jade: [
    { kind: 'broadleaf', share: 60, colors: ['#5d9a45', '#4a8a48', '#74ab4c', '#f6bfd2'] },
    { kind: 'pine', share: 25, colors: ['#2f6b4a', '#2a5e44'] },
    { kind: 'bamboo', share: 15, colors: ['#74ad48', '#86ba50'] },
  ],
};

/** green culms, some of them turning yellow */
export const BAMBOO: Wood = { kind: 'bamboo', share: 100, colors: ['#74ad48', '#86ba50', '#649c42', '#9dbf58'] };
const CHERRY = ['#ffc6da', '#ffdbe7', '#ffafcb'];
const MAPLE = ['#c8402c', '#d9632f', '#a8322a'];
/** Jadewater's change along its loop (jade/land.ts): cherries by the street and the water, bamboo, then maples and pines round the temple */
export const JADE_WOODS: Record<JadePart, Wood[]> = {
  street: [
    { kind: 'broadleaf', share: 55, colors: CHERRY },
    { kind: 'broadleaf', share: 25, colors: ['#5f9f4c', '#74ab4c'] },
    { kind: 'bamboo', share: 20, colors: BAMBOO.colors },
  ],
  bamboo: [{ ...BAMBOO, share: 90 }, { kind: 'broadleaf', share: 10, colors: ['#4a8a48', '#5d9a45'] }],
  temple: [
    { kind: 'broadleaf', share: 45, colors: MAPLE },
    { kind: 'pine', share: 40, colors: ['#2f6b4a', '#3c7f4b'] },
    { kind: 'bamboo', share: 15, colors: BAMBOO.colors },
  ],
  pines: [
    { kind: 'pine', share: 60, colors: ['#2f6b4a', '#2a5e44', '#3c7f4b'] },
    { kind: 'broadleaf', share: 25, colors: ['#4a8a48', '#5d9a45', '#c8402c'] },
    { kind: 'spruce', share: 15, colors: ['#2a5e44'] },
  ],
  water: [
    { kind: 'broadleaf', share: 60, colors: CHERRY },
    { kind: 'pine', share: 25, colors: ['#2f6b4a', '#3c7f4b'] },
    { kind: 'broadleaf', share: 15, colors: ['#74ab4c'] },
  ],
  tea: [
    { kind: 'broadleaf', share: 55, colors: ['#5d9a45', '#74ab4c', '#4a8a48', ...CHERRY] },
    { kind: 'bamboo', share: 25, colors: BAMBOO.colors },
    { kind: 'pine', share: 20, colors: ['#2f6b4a'] },
  ],
};

/** a kind picked from a route's mix by `u`, 0…1 */
export function pickWood(woods: Wood[], u: number): Wood {
  let left = u * woods.reduce((sum, w) => sum + w.share, 0);
  return woods.find((w) => (left -= w.share) < 0) ?? woods[woods.length - 1];
}

/** a grove of bamboo is about this wide (m) */
const GROVE_M = 32;
/** a steady 0…1 for each patch of land about that wide, the same all over it: a spot belongs to the patch whose middle is nearest */
function patchAt(x: number, z: number) {
  const [i, j] = [Math.floor(x / GROVE_M), Math.floor(z / GROVE_M)];
  let [best, dice] = [Infinity, 0];
  for (let a = i - 1; a <= i + 1; a++)
    for (let b = j - 1; b <= j + 1; b++) {
      const n = a * 59 + b * 131;
      const far = Math.hypot((a + noise(n)) * GROVE_M - x, (b + noise(n + 0.3)) * GROVE_M - z);
      if (far < best) [best, dice] = [far, noise(n + 0.6)];
    }
  return dice;
}

/**
 * What grows at a spot in a mix with some bamboo: that has groves of its own, by its share, with none among the other
 * trees. Where it's most of what there is, they stand among it, wherever it leaves them room. `u`, 0…1, picks another.
 */
export function inGroves(wood: Wood, woods: Wood[], x: number, z: number, u: number): Wood {
  const bamboo = woods.find((w) => w.kind === 'bamboo');
  if (bamboo && bamboo.share > 50) return wood;
  if (bamboo && patchAt(x, z) * 100 < bamboo.share) return bamboo;
  return wood.kind === 'bamboo' ? pickWood(woods.filter((w) => w !== bamboo), u) : wood;
}

/** a crown's radius and height, and how high it starts, for a tree 1 m tall */
const SIZE: Record<TreeKind, { r: number; h: number; base: number }> = {
  pine: { r: 0.31, h: 1.05, base: 0.14 },
  spruce: { r: 0.19, h: 1.25, base: 0.1 },
  broadleaf: { r: 0.42, h: 0.78, base: 0.24 },
  birch: { r: 0.25, h: 0.88, base: 0.26 },
  // a clump of it
  bamboo: { r: 0.21, h: 0.62, base: 0.46 },
};

/** a tree to plant: where, how tall (m) and how stout (1 = normal) */
export interface TreeSpec {
  kind: TreeKind;
  x: number;
  y: number;
  z: number;
  h: number;
  girth: number;
  /** turn about the vertical */
  rot: number;
  color: THREE.Color;
}

/** how far a tree's branches reach (m) */
export const canopy = (kind: TreeKind, h: number, girth: number) => SIZE[kind].r * h * girth * 1.08;

/** pines and spruces, rather than leafy trees with round tops */
export const isEvergreen = (kind: TreeKind) => kind === 'pine' || kind === 'spruce';

/** what sort of top a tree has: those of one sort may grow together */
export type Top = 'pointed' | 'round' | 'bamboo';
export const topOf = (kind: TreeKind): Top => (kind === 'bamboo' ? 'bamboo' : isEvergreen(kind) ? 'pointed' : 'round');

/** a tree is shrunk to this much of its size at the most, to make room for another beside it */
const SHRINK_TO = 0.55;
/** the gap left between them (m) */
const APART_M = 0.4;
/** and round bamboo, whose stems show from top to bottom (m) */
const BAMBOO_APART_M = 1.2;
/** more than two trees' branches reach together, so any that could touch are in neighboring squares (m) */
const SQUARE_M = 16;

/**
 * Where trees stand, to keep round tops, evergreens and bamboo out of each other: a cone growing out of a round crown looks
 * wrong, and so do bamboo's stems. Trees with the same sort of top may grow together, as they do in a wood.
 */
export class Thicket {
  private squares = new Map<string, { x: number; z: number; reach: number; top: Top }[]>();

  /** `reach` is how far its branches do (canopy) */
  add(x: number, z: number, reach: number, top: Top) {
    const key = `${Math.floor(x / SQUARE_M)},${Math.floor(z / SQUARE_M)}`;
    const here = this.squares.get(key);
    if (here) here.push({ x, z, reach, top });
    else this.squares.set(key, [{ x, z, reach, top }]);
  }

  /** What size to grow a tree there, out of 1, to keep clear of the other sorts; 0 if there's no room for it. */
  fit(x: number, z: number, reach: number, top: Top) {
    let room = reach;
    const [i, j] = [Math.floor(x / SQUARE_M), Math.floor(z / SQUARE_M)];
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++)
        for (const t of this.squares.get(`${a},${b}`) ?? []) {
          if (t.top === top) continue;
          const apart = t.top === 'bamboo' || top === 'bamboo' ? BAMBOO_APART_M : APART_M;
          room = Math.min(room, Math.hypot(t.x - x, t.z - z) - t.reach - apart);
        }
    return room < reach * SHRINK_TO ? 0 : room / reach;
  }
}

// ------------------------------------------------------------------ shapes

type Vec = [number, number, number];
/** a vertex color: a gray for crowns (it tints the tree's own color), or red, green and blue */
type Shade = number | Vec;

const BARK: Vec = [0.105, 0.05, 0.028];
const ROOT: Vec = [0.06, 0.03, 0.018];
const BIRCH_BARK: Vec = [0.78, 0.76, 0.7];
const BIRCH_MARK: Vec = [0.05, 0.045, 0.04];

class Shape {
  private pos: number[] = [];
  private col: number[] = [];

  tri(a: Vec, b: Vec, c: Vec, sa: Shade, sb: Shade, sc: Shade) {
    this.pos.push(...a, ...b, ...c);
    for (const s of [sa, sb, sc]) this.col.push(...(typeof s === 'number' ? [s, s, s] : s));
  }

  /** a tapering tube with open ends, both hidden in the ground or the crown */
  tube(a: Vec, ra: number, b: Vec, rb: number, sides: number, sa: Shade, sb = sa) {
    const at = ([x, y, z]: Vec, r: number, i: number): Vec => [x + Math.cos((i / sides) * Math.PI * 2) * r, y, z + Math.sin((i / sides) * Math.PI * 2) * r];
    for (let i = 0; i < sides; i++) {
      this.tri(at(a, ra, i), at(b, rb, i), at(a, ra, i + 1), sa, sb, sa);
      this.tri(at(a, ra, i + 1), at(b, rb, i), at(b, rb, i + 1), sa, sb, sb);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

/** a steady 0…1 for a number, so the full and simple versions of a shape come out alike */
const noise = (n: number) => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** Skirts of boughs, one above another, with ragged rims when `ragged`. Fits radius 1, height 0…1. */
function conifer(seed: number, tiers: number, sides: number, ragged: boolean) {
  const s = new Shape();
  for (let t = 0; t < tiers; t++) {
    const u = t / tiers;
    const y = u * 0.86;
    const tip: Vec = [0, t === tiers - 1 ? 1 : y + (1 - y) * 0.65, 0];
    const r = (1 - u) ** 0.85 * (0.94 + noise(seed + t) * 0.12) + 0.02;
    const turn = noise(seed + t + 50) * Math.PI * 2;
    const n = ragged ? sides * 2 : sides;
    const rim: Vec[] = [];
    for (let i = 0; i < n; i++) {
      const wobble = ragged ? noise(seed + t * 31 + i) - 0.5 : 0;
      const outer = !ragged || i % 2 === 0;
      const a = turn + ((i + wobble * 0.18) / n) * Math.PI * 2;
      const rr = r * (ragged ? (outer ? 1 + wobble * 0.18 : 0.85) : 0.96);
      rim.push([Math.cos(a) * rr, y - (ragged && outer ? 0.035 * (1 - u * 0.6) : 0), Math.sin(a) * rr]);
    }
    const low = 0.72 + u * 0.22;
    const high = 0.98 + u * 0.2;
    rim.forEach((a, i) => {
      const b = rim[(i + 1) % n];
      s.tri(a, tip, b, low, high, low);
      // the dark underside
      if (ragged) s.tri(a, b, [0, y + 0.07, 0], 0.45, 0.45, 0.35);
    });
  }
  return s.geometry();
}

/** x, y, z, radius and how tall for its width */
type Blob = [number, number, number, number, number];

/** how light a crown is at p, where it faces up by `up` (-1…1): darker below */
const shadeAt = (p: Vec, up: number) => 0.62 + 0.42 * Math.max(0, Math.min(1, p[1])) + 0.16 * up;

/** the twenty sides of a ball, three corners each */
const SIDES = (() => {
  const p = new THREE.IcosahedronGeometry(1, 0).getAttribute('position');
  return Array.from({ length: p.count / 3 }, (_, i) => [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i * 3 + k)));
})();
/** the small triangles a side is cut into when its edges are in `n` pieces: how many pieces each corner is on the way to the side's second and third */
const cuts = (n: number) => {
  const out: [number, number][][] = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; i + j < n; j++) {
      out.push([[i, j], [i + 1, j], [i, j + 1]]);
      if (i + j < n - 1) out.push([[i + 1, j], [i + 1, j + 1], [i, j + 1]]);
    }
  return out;
};

/**
 * A crown of lumpy blobs, darker below. Fits radius 1, height 0…1. `between` is for further off, with fewer than half the
 * triangles. `folded` has as many as `full`, each where it has to be for the whole to look like `between`: one turns into the
 * other as you come nearer (Wind.unfolding), so you don't see them swap.
 */
function leafy(seed: number, blobs: Blob[], as: 'full' | 'folded' | 'between' = 'full') {
  const s = new Shape();
  /** is p well inside a blob other than `own`, where nobody would see it? */
  const hidden = (p: Vec, own: number) => blobs.some(([x, y, z, r, tall], b) => b !== own && Math.hypot(p[0] - x, (p[1] - y) / tall, p[2] - z) < r * 0.88);
  const small = cuts(as === 'between' ? 2 : 3);
  blobs.forEach(([x, y, z, r, tall], b) => {
    const k = noise(seed + b) * 100;
    for (const side of SIDES) {
      type Corner = [Vec, number];
      /** so much of the way to each of the side's corners, out on the blob */
      const at = (...parts: number[]): Corner => {
        const { x: px, y: py, z: pz } = parts.reduce((sum, n, c) => sum.addScaledVector(side[c], n), new THREE.Vector3()).normalize();
        const lump = Math.sin(px * 5.1 + k) * Math.sin(py * 4.7 + k * 1.3) * Math.sin(pz * 5.3 + k * 0.7) + 0.5 * Math.sin(px * 9 + pz * 8 + k);
        const rr = r * (1 + 0.09 * lump);
        const p: Vec = [x + px * rr, y + py * rr * tall, z + pz * rr];
        return [p, shadeAt(p, py)];
      };
      const n = as === 'between' ? 2 : 3;
      const own = ([i, j]: [number, number]) => at(n - i - j, i, j);
      /** with the edges in two: what's a third or two along goes halfway, and the middle one onto the triangle between those */
      const fold = ([i, j]: [number, number]): Corner => {
        const parts = [3 - i - j, i, j];
        if (parts.some((of) => of !== 1)) return at(...parts.map((of) => Math.sign(of)));
        const halves = [at(1, 1, 0), at(0, 1, 1), at(1, 0, 1)];
        const mean = (f: (c: Corner) => number) => halves.reduce((sum, c) => sum + f(c) / 3, 0);
        return [[mean(([p]) => p[0]), mean(([p]) => p[1]), mean(([p]) => p[2])], mean(([, shade]) => shade)];
      };
      for (const corners of small) {
        const mine = corners.map(own);
        const folded = as === 'between' ? mine : corners.map(fold);
        if ([...mine, ...folded].every(([p]) => hidden(p, b))) continue;
        const [[a, sa], [bb, sb], [c, sc]] = as === 'folded' ? folded : mine;
        s.tri(a, bb, c, sa, sb, sc);
      }
    }
  });
  return s.geometry();
}

/**
 * The same crown from far off: a single skin stretched over all its blobs, so the outline is as round for far fewer triangles.
 * It's stretched from a line up the middle, reaching `spine` each way: longer for a tall crown, or its top comes to a point.
 */
function leafySkin(blobs: Blob[], spine: number, ball: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 1)) {
  const s = new Shape();
  const pos = ball.getAttribute('position');
  const at = (i: number): [Vec, number] => {
    const [px, py, pz] = [pos.getX(i), pos.getY(i) * 0.6, pos.getZ(i)];
    const mid = 0.45 + pos.getY(i) * spine;
    // from the middle, how far out this way the last blob ends
    let out = 0;
    for (const [x, y, z, r, tall] of blobs) {
      const [ox, oy, oz, dy] = [-x, (mid - y) / tall, -z, py / tall];
      const a = px * px + dy * dy + pz * pz;
      const b = ox * px + oy * dy + oz * pz;
      const root = b * b - a * (ox * ox + oy * oy + oz * oz - r * r);
      if (root > 0) out = Math.max(out, (Math.sqrt(root) - b) / a);
    }
    const p: Vec = [px * out, mid + py * out, pz * out];
    return [p, shadeAt(p, pos.getY(i))];
  };
  for (let i = 0; i < pos.count; i += 3) {
    const [[a, sa], [b, sb], [c, sc]] = [at(i), at(i + 1), at(i + 2)];
    s.tri(a, b, c, sa, sb, sc);
  }
  ball.dispose();
  return s.geometry();
}

/** A trunk from the ground to the middle of the crown, height 0…1, with a few boughs holding up a broad crown. */
function trunk(full: boolean, boughs: number) {
  const s = new Shape();
  const sides = full ? 5 : 3;
  s.tube([0, 0, 0], full && boughs ? 0.085 : 0.055, [0, 0.1, 0], 0.052, sides, boughs ? ROOT : BARK, BARK);
  s.tube([0, 0.1, 0], 0.052, [0, 1, 0], 0.026, sides, BARK);
  for (let i = 0; full && i < boughs; i++) {
    const a = ((i + noise(i)) / boughs) * Math.PI * 2;
    const y = 0.42 + noise(i + 9) * 0.2;
    s.tube([0, y, 0], 0.024, [Math.cos(a) * 0.3, y + 0.3, Math.sin(a) * 0.3], 0.01, 4, BARK);
  }
  return s.geometry();
}

/** A birch's slim white trunk, with dark marks. */
function birchTrunk(full: boolean, sides = full ? 5 : 3) {
  const s = new Shape();
  const bands = full ? 6 : 1;
  const r = (u: number) => 0.03 - 0.014 * u;
  for (let i = 0; i < bands; i++) {
    const [a, b] = [i / bands, (i + 1) / bands];
    const mark = full ? a + (b - a) * 0.78 : b;
    s.tube([0, a, 0], r(a), [0, mark, 0], r(mark), sides, BIRCH_BARK);
    if (full) s.tube([0, mark, 0], r(mark) * 1.03, [0, b, 0], r(b), sides, BIRCH_MARK);
  }
  return s.geometry();
}

/** the culms of a clump: which way each leans, how far out it stands and how far its top is, and how tall it is, out of 1 */
const CULMS = Array.from({ length: 6 }, (_, i) => ({ a: i * 2.4 + noise(i + 3), foot: 0.018 + i * 0.011, top: 0.03 + i * 0.022, tall: 1 - noise(i + 7) * 0.22 }));
type Clump = 'full' | 'between' | 'simple';
/** the clump's stems, which go up into the leaves: jointed up close, and only some of them from afar */
function culms(as: Clump) {
  const s = new Shape();
  for (const [i, { a, foot, top, tall }] of CULMS.entries()) {
    if (as === 'simple' && i % 2) continue;
    const at = (u: number): Vec => [Math.cos(a) * (foot + (top - foot) * u * u), u * tall, Math.sin(a) * (foot + (top - foot) * u * u)];
    const green: Vec = i % 3 ? [0.25, 0.42, 0.09] : [0.46, 0.48, 0.12];
    const n = as === 'simple' ? 1 : 6;
    for (let j = 0; j < n; j++) {
      const [u, v] = [j / n, (j + 1) / n];
      if (as !== 'full') {
        s.tube(at(u), 0.0095 - u * 0.003, at(v), 0.0095 - v * 0.003, as === 'between' ? 4 : 3, green);
        continue;
      }
      const joint = u + (v - u) * 0.93;
      s.tube(at(u), 0.0095 - u * 0.003, at(joint), 0.0095 - v * 0.003, 4, green);
      s.tube(at(joint), 0.0115 - v * 0.003, at(v), 0.0115 - v * 0.003, 4, [0.5, 0.52, 0.28]);
    }
  }
  return s.geometry();
}
/** the middle of a culm's leaves, on a crown 1 across and 1 high, and how high they start and end */
const PLUMES = CULMS.map(({ a, tall }, i) => {
  const out = 0.1 + i * 0.09;
  return { x: Math.cos(a) * out, z: Math.sin(a) * out, a, from: 0.04 + noise(i) * 0.14, to: 1.02 * tall - 0.02 };
});
/**
 * Its leaves up close: sprays of long pointed ones, drooping from every joint, round a plume. `between` is for further off:
 * half as many, wider, a triangle each. `folded` has as many triangles as `full`, each where it has to be for the whole to
 * look like `between`: one turns into the other as you come nearer (Wind.unfolding), so you don't see them swap.
 */
function sprays(as: 'full' | 'folded' | 'between') {
  const s = new Shape();
  PLUMES.forEach(({ x, z, a, from, to }, i) => {
    plume(s, i, 5, 0.42);
    const n = 5;
    for (let j = 0; j < n; j++) {
      const u = j / (n - 1);
      const [y, reach] = [from + (to - from) * u, 0.5 * (1 - u * 0.4)];
      for (let l = 0; l < 6; l++) {
        const stays = l % 2 === j % 2;
        if (as === 'between' && !stays) continue;
        const turn = a + l * 1.05 + j * 0.7 + noise(i * 40 + j * 7 + l) * 0.6;
        const [c, d] = [Math.cos(turn), Math.sin(turn)];
        const far = reach * (0.75 + noise(i * 13 + j + l * 5) * 0.5);
        const mid = (g: number, up: number): Vec => [x + c * far * 0.5 - d * g, y + up, z + d * far * 0.5 + c * g];
        const wide = as === 'full' ? 0.06 : 0.11;
        let [root, tip, p, q]: Vec[] = [[x, y + 0.05, z], [x + c * far, y - 0.05 - noise(l + j) * 0.05, z + d * far], mid(wide, 0.06), mid(-wide, 0.06)];
        if (as === 'folded') [root, tip, p, q] = stays ? [mid(0, 0.06), tip, p, q] : [root, root, root, root];
        const [dark, light] = [0.6 + 0.3 * u, 0.85 + 0.35 * u];
        if (as === 'between') {
          // as light as the two on each side are together
          const [top, under] = [(dark + light) / 2, dark * 0.9];
          s.tri(q, p, tip, top, top, light);
          s.tri(p, q, tip, under, under, dark);
          continue;
        }
        s.tri(root, p, tip, dark, light, light);
        s.tri(root, tip, q, dark, light, light);
        s.tri(root, tip, p, dark * 0.8, dark, dark);
        s.tri(root, q, tip, dark * 0.8, dark, dark);
      }
    }
  });
  return s.geometry();
}
/** one culm's leaves as a slim spindle on `sides` sides */
function plume(s: Shape, i: number, sides: number, wide = 1) {
  const { x, z, from, to } = PLUMES[i];
  const ring = (u: number, r: number): Vec[] => Array.from({ length: sides }, (_, k) => [x + Math.cos((k / sides) * Math.PI * 2 + i) * r, from + (to - from) * u, z + Math.sin((k / sides) * Math.PI * 2 + i) * r]);
  const rings = [ring(0, 0.03), ring(0.28, 0.17 * wide), ring(0.62, 0.19 * wide), ring(1, 0.02)];
  for (let r = 1; r < rings.length; r++)
    for (let k = 0; k < sides; k++) {
      const [p, q, t, v] = [rings[r - 1][k], rings[r - 1][(k + 1) % sides], rings[r][k], rings[r][(k + 1) % sides]];
      const [lo, hi] = [0.55 + r * 0.12, 0.68 + r * 0.14];
      s.tri(p, t, q, lo, hi, lo);
      s.tri(q, t, v, lo, hi, hi);
    }
}
/** and from far off: the spindles alone, wider to make up for the leaves */
function plumes(sides: number, every = 1) {
  const s = new Shape();
  PLUMES.forEach((_, i) => i % every === 0 && plume(s, i, sides, every > 1 ? 2.3 : 1.7));
  return s.geometry();
}

const BROAD: Blob[][] = [
  [[0, 0.52, 0, 0.78, 0.5], [0.42, 0.36, 0.2, 0.52, 0.5], [-0.4, 0.4, 0.22, 0.52, 0.5], [0.02, 0.38, -0.45, 0.52, 0.5]],
  [[0.05, 0.55, 0, 0.74, 0.55], [-0.45, 0.34, -0.1, 0.5, 0.5], [0.36, 0.42, -0.3, 0.52, 0.5], [0.2, 0.3, 0.45, 0.46, 0.5]],
];
const SLIM: Blob[] = [[0, 0.3, 0, 0.62, 0.42], [0.16, 0.56, 0.1, 0.56, 0.42], [-0.08, 0.8, -0.04, 0.38, 0.45]];

/** the crowns each kind comes in, and its trunk, full or simple; the full ones have a picture on them (downhill) */
const SHAPES: Record<TreeKind, (full: boolean) => { crowns: THREE.BufferGeometry[]; trunk: THREE.BufferGeometry }> = {
  pine: (full) => ({ crowns: [3, 8].map((seed) => conifer(seed, full ? 4 : 3, full ? 6 : 7, full)), trunk: trunk(full, 0) }),
  spruce: (full) => ({ crowns: [conifer(5, full ? 5 : 3, 5, full)], trunk: trunk(full, 0) }),
  broadleaf: (full) => ({ crowns: BROAD.map((blobs, i) => (full ? leafy(11 + i, blobs) : leafySkin(blobs, 0.05))), trunk: trunk(full, 3) }),
  birch: (full) => ({ crowns: [full ? leafy(21, SLIM) : leafySkin(SLIM, 0.32)], trunk: birchTrunk(full) }),
  bamboo: (full) => ({ crowns: [full ? sprays('full') : plumes(4)], trunk: culms(full ? 'full' : 'simple') }),
};

/** the pictures are laid out for a tree this tall (m) */
const USUAL_M = 10;

/** the full version of a kind, with its needles or leaves, and bark, laid over it */
function dressed(kind: TreeKind) {
  return clothed(kind, SHAPES[kind](true));
}
function clothed(kind: TreeKind, { crowns, trunk }: { crowns: THREE.BufferGeometry[]; trunk: THREE.BufferGeometry }) {
  const { r, h, base } = SIZE[kind];
  const across = r * USUAL_M;
  return { crowns: crowns.map((c) => downhill(c, [across, h * USUAL_M, across])), trunk: downhill(trunk, [USUAL_M, (base + h * 0.45) * USUAL_M, USUAL_M]) };
}

/** a kind from so far off that it's a few pixels wide, and its trunk less than one */
const FAR_SHAPES: Record<TreeKind, () => THREE.BufferGeometry[]> = {
  pine: () => [3, 8].map((seed) => conifer(seed, 2, 4, false)),
  spruce: () => [conifer(5, 2, 4, false)],
  broadleaf: () => BROAD.map((blobs) => leafySkin(blobs, 0.05, new THREE.IcosahedronGeometry(1, 0))),
  birch: () => [leafySkin(SLIM, 0.32, new THREE.IcosahedronGeometry(1, 0))],
  bamboo: () => [plumes(3, 2)],
};

/** how big it looks from the side, on the whole */
function sideways(g: THREE.BufferGeometry) {
  const p = g.getAttribute('position');
  const [t, n] = [new THREE.Triangle(), new THREE.Vector3()];
  let sum = 0;
  for (let i = 0; i < p.count; i += 3) sum += t.setFromAttributeAndIndices(p, i, i + 1, i + 2).getArea() * Math.hypot(t.getNormal(n).x, n.z);
  return sum;
}
/** the same from where it's a few pixels tall: a dot, as wide as it takes to look as big as those above */
const SPECKS: Record<TreeKind, () => THREE.BufferGeometry[]> = {
  pine: () => [3, 8].map((seed) => conifer(seed, 1, 4, false)),
  spruce: () => [conifer(5, 1, 4, false)],
  broadleaf: () => BROAD.map((blobs) => leafySkin(blobs, 0.05, new THREE.OctahedronGeometry())),
  birch: () => [leafySkin(SLIM, 0.32, new THREE.OctahedronGeometry())],
  bamboo: () => [leafySkin([[0, 0.5, 0, 0.6, 0.85]], 0, new THREE.OctahedronGeometry())],
};
const speck = (kind: TreeKind, far: THREE.BufferGeometry[]) =>
  SPECKS[kind]().map((g, i) => {
    const k = sideways(far[i]) / sideways(g);
    return g.scale(k, 1, k);
  });

/** the version in between of the kinds that have one, and up close the shape it unfolds from */
const BETWEEN: Partial<Record<TreeKind, { crowns: () => THREE.BufferGeometry[]; folded: () => THREE.BufferGeometry[]; trunk: () => THREE.BufferGeometry }>> = {
  bamboo: { crowns: () => [sprays('between')], folded: () => [sprays('folded')], trunk: () => culms('between') },
  broadleaf: { crowns: () => BROAD.map((blobs, i) => leafy(11 + i, blobs, 'between')), folded: () => BROAD.map((blobs, i) => leafy(11 + i, blobs, 'folded')), trunk: () => trunk(true, 3) },
  birch: { crowns: () => [leafy(21, SLIM, 'between')], folded: () => [leafy(21, SLIM, 'folded')], trunk: () => birchTrunk(true, 3) },
};

// ------------------------------------------------------------------ the forest

/** trees nearer the camera than this are the full version (m): past the shadows (world.ts SHADOW_FAR_M), corners of the view included */
export const FULL_M = 245;
/** and nearer than this if there's one in between (m) */
export const NEAR_M = { bamboo: 90, leafy: 130 };
const nearM = (kind: TreeKind) => (kind === 'bamboo' ? NEAR_M.bamboo : NEAR_M.leafy);
/** by then, or a step later, it looks the same as that: it has its full shape from the first on (m) */
const UNFOLDS_M = { bamboo: [50, 85], leafy: [80, 125] } as const;
/** the same on low graphics, which has no shadows to cover for */
export const FULL_LOW_M = 90;
/** trees farther off than this have no trunk (m) */
export const FAR_M = 1300;
/** and than this are a dot (m) */
export const SPECK_M = 2200;
/** which could come into view is looked at each time it has moved this far (m) */
const AROUND_M = 60;
/** look for trees to swap each time the camera has moved this far (m) */
const STEP_M = 4;
/** they're looked at together, in squares of land this wide (m), to see whether any are in view */
const LOT_M = 48;

type Version = 'full' | 'between' | 'simple' | 'far' | 'speck';

interface Lot {
  trees: Tree[];
  /** what they all fit in */
  ball: THREE.Sphere;
  box: THREE.Box3;
  /** are they all behind something, by which look (hidden.ts), and from which on is it worth finding out again while they're drawn? */
  hidden: { yes: boolean; judged: number; again: number };
  /** where their shadow ends (shadowEnd), once you've been near */
  shadow?: THREE.Vector3 | null;
  seen: boolean;
}

interface Tree extends TreeSpec {
  shape: Record<Exclude<Version, 'between'>, Stand> & { between?: Stand };
  /** which of them it's in now, while it's in view, and where */
  stand: Stand | null;
  slot: number;
}

const [UP, turned, foot, size] = [new THREE.Vector3(0, 1, 0), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3()];
/** Where a tree's crown is. It's worked out when it's needed: there are tens of thousands of trees, and few are in view. */
function crownAt({ kind, x, y, z, h, girth, rot }: TreeSpec, to: THREE.Matrix4) {
  const s = SIZE[kind];
  const r = s.r * h * girth;
  return to.compose(foot.set(x, y + s.base * h, z), turned.setFromAxisAngle(UP, rot), size.set(r, s.h * h, r));
}
/** and its trunk, sunk a little, for sloping ground */
const SUNK_M = 0.3;
function trunkAt({ kind, x, y, z, h, rot }: TreeSpec, to: THREE.Matrix4) {
  const s = SIZE[kind];
  return to.compose(foot.set(x, y - SUNK_M, z), turned.setFromAxisAngle(UP, rot), size.set(h, (s.base + s.h * 0.45) * h, h));
}

/** changed places this near each other are sent to the graphics card together, with those between */
const TOGETHER = 64;

/** Every tree of one shape and version, drawn together. Trees come and go; the gap left is filled by the last one. */
class Stand {
  private trees: Tree[] = [];
  readonly crowns: THREE.InstancedMesh;
  /** none from far off */
  readonly trunks?: THREE.InstancedMesh;
  readonly meshes: THREE.InstancedMesh[];

  constructor(crown: THREE.BufferGeometry, trunkShape: THREE.BufferGeometry | null, crownMat: THREE.Material, mat: THREE.Material, room: number) {
    this.crowns = manyLater(crown, crownMat, room, true);
    if (trunkShape) this.trunks = manyLater(trunkShape, mat, room);
    this.meshes = this.trunks ? [this.crowns, this.trunks] : [this.crowns];
    for (const m of this.meshes) {
      // the forest looks at what's in view itself
      m.frustumCulled = false;
    }
    this.counted();
  }

  add(t: Tree) {
    t.stand = this;
    this.put(t, this.trees.length);
    this.counted();
  }

  remove(t: Tree) {
    t.stand = null;
    const last = this.trees.pop()!;
    if (last !== t) this.put(last, t.slot);
    this.counted();
  }

  /** nor is it looked through for every picture when it has none */
  private counted() {
    for (const m of this.meshes) {
      m.count = this.trees.length;
      m.visible = m.count > 0;
    }
  }

  private m = new THREE.Matrix4();
  private put(t: Tree, slot: number) {
    this.trees[slot] = t;
    t.slot = slot;
    this.crowns.setMatrixAt(slot, crownAt(t, this.m));
    this.trunks?.setMatrixAt(slot, trunkAt(t, this.m));
    this.crowns.setColorAt(slot, t.color);
    this.changed.push(slot);
  }

  private changed: number[] = [];
  /** Send the graphics card what changed, and little else: what lies close together goes at once, as each time costs more than what's in it. */
  send() {
    const { changed } = this;
    if (!changed.length) return;
    changed.sort((a, b) => a - b);
    const attributes = [...this.meshes.map((m) => m.instanceMatrix), this.crowns.instanceColor!];
    let from = changed[0];
    changed.forEach((slot, i) => {
      const next = changed[i + 1];
      if (next - slot <= TOGETHER) return;
      for (const a of attributes) a.addUpdateRange(from * a.itemSize, (slot + 1 - from) * a.itemSize);
      from = next;
    });
    for (const a of attributes) a.needsUpdate = true;
    changed.length = 0;
  }
}

/** a box round these trees, trunk to top, and as far as their branches reach */
function boxRound(trees: Tree[]) {
  const box = new THREE.Box3();
  const m = new THREE.Matrix4();
  for (const t of trees) {
    // a crown is as wide as its matrix is long across, with lumps, and a little room for the wind
    const c = crownAt(t, m).elements;
    const reach = Math.hypot(c[0], c[2]) * 1.2 + 0.5;
    box.expandByPoint(new THREE.Vector3(c[12] - reach, t.y - SUNK_M, c[14] - reach));
    box.expandByPoint(new THREE.Vector3(c[12] + reach, c[13] + c[5] * 1.1, c[14] + reach));
  }
  return box;
}

/** three.js writes a shader for each number of things up to this, so there's always room for more */
const ROOM_LEAST = 1025;
/** how many of these there can be within `reach` of anywhere, at the most (m) */
function mostWithin(trees: TreeSpec[], reach: number) {
  const n = new Map<string, number>();
  for (const { x, z } of trees) {
    const key = `${Math.floor(x / reach)},${Math.floor(z / reach)}`;
    n.set(key, (n.get(key) ?? 0) + 1);
  }
  let most = 0;
  for (const key of n.keys()) {
    const [i, j] = key.split(',').map(Number);
    let sum = 0;
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) sum += n.get(`${a},${b}`) ?? 0;
    most = Math.max(most, sum);
  }
  return most;
}
/**
 * Trees that have come into sight stay for at least this many looks, a second or so, and for some up to half as many more:
 * those on the brink of a hill would come and go all the time, and each time the graphics card has to be told.
 */
const STAY_LOOKS = 16;

export class Forest {
  readonly group = new THREE.Group();
  private lots: Lot[];
  private stands: Stand[] = [];
  private view = new View();
  private seenFrom: { x: number; z: number } | null = null;
  private fullM: number;
  /** those near enough to matter for now: few of the world's are */
  private around: { lots: Lot[]; from: THREE.Vector3; hazeM: number } = { lots: [], from: new THREE.Vector3(Infinity), hazeM: 0 };

  /** `light`: the way to the sun, 1 long, and the land shadows fall on, if there are any. The full trees sway in the wind, if there is one. */
  constructor(specs: TreeSpec[], low: boolean, private light?: { sun: THREE.Vector3; ground: (x: number, z: number) => number }, wind?: Wind) {
    this.fullM = low ? FULL_LOW_M : FULL_M;
    const trees: Tree[] = [];
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const [needles, leaves] = (['needles', 'leaves'] as const).map((of) => wind?.tree(clad(of)) ?? clad(of));
    const barked = clad('bark');
    for (const kind of TREE_KINDS) {
      const mine = specs.filter((s) => s.kind === kind);
      if (!mine.length) continue;
      const [full, simple, far] = [dressed(kind), SHAPES[kind](false), FAR_SHAPES[kind]()];
      const specks = speck(kind, far);
      const middle = low ? undefined : BETWEEN[kind];
      const between = middle && clothed(kind, { crowns: middle.crowns(), trunk: middle.trunk() });
      middle?.folded().forEach((g, i) => full.crowns[i].setAttribute('folded', g.getAttribute('position')));
      const bark = kind === 'bamboo' ? mat : barked;
      const foliage = isEvergreen(kind) ? needles : leaves;
      const unfolds = between && wind?.unfolding(clad('leaves'), UNFOLDS_M[kind === 'bamboo' ? 'bamboo' : 'leafy']);
      const n = full.crowns.length;
      const shapes = full.crowns.map((crown, i) => {
        const these = mine.filter((_, k) => k % n === i);
        // as many as could be that near at once, a few steps early or late
        const room = (within = Infinity) => Math.min(these.length, Math.max(ROOM_LEAST, within === Infinity ? these.length : mostWithin(these, within + STEP_M * 3)));
        const shape = {
          full: new Stand(crown, full.trunk, unfolds ?? foliage, bark, room(between ? nearM(kind) : this.fullM)),
          ...(between && { between: new Stand(between.crowns[i], between.trunk, foliage, bark, room(this.fullM)) }),
          simple: new Stand(simple.crowns[i], simple.trunk, mat, mat, room(FAR_M)),
          far: new Stand(far[i], null, mat, mat, room(SPECK_M)),
          speck: new Stand(specks[i], null, mat, mat, room()),
        };
        for (const m of [...shape.full.meshes, ...(shape.between?.meshes ?? [])]) m.castShadow = !low;
        for (const s of Object.values(shape)) {
          this.stands.push(s);
          this.group.add(...s.meshes);
        }
        return shape;
      });
      mine.forEach((s, i) => trees.push({ ...s, shape: shapes[i % n], stand: null, slot: 0 }));
    }
    this.lots = bySquare(trees, LOT_M).map((mine) => {
      const box = boxRound(mine);
      return { trees: mine, box, ball: box.getBoundingSphere(new THREE.Sphere()), hidden: { yes: false, judged: -1, again: 0 }, seen: false };
    });
    if (low) this.light = undefined;
  }

  /**
   * Draw the trees this camera sees, each full or simple by how far off it is. `level` is the height of the water, if it
   * shows reflections. Beyond `hazeM` the haze hides them all, and `last` is what was last seen to stand in the way.
   */
  update(camera: THREE.PerspectiveCamera, level: number | null, hazeM = Infinity, last?: { glance: Glance; version: number }) {
    const { x, z } = camera.position;
    const moved = !this.seenFrom || Math.hypot(x - this.seenFrom.x, z - this.seenFrom.z) >= STEP_M;
    if (moved) this.seenFrom = { x, z };
    this.view.look(camera, level);
    const { around } = this;
    if (around.from.distanceTo(camera.position) + hazeM - around.hazeM >= AROUND_M) {
      around.from.copy(camera.position);
      around.hazeM = hazeM;
      around.lots = this.lots.filter((lot) => lot.seen || lot.ball.center.distanceTo(camera.position) - lot.ball.radius < hazeM + AROUND_M);
    }
    for (const lot of around.lots) {
      const away = lot.ball.center.distanceTo(camera.position) - lot.ball.radius;
      if (away >= hazeM && !lot.seen) continue;
      if (away < this.fullM && lot.shadow === undefined) lot.shadow = this.light ? shadowEnd(lot.ball, this.light.sun, this.light.ground) : null;
      // one that's near may be hidden, but not its shadow
      const seen = away < hazeM && this.view.sees(lot.ball, away < this.fullM ? lot.shadow! : null) && !(last && away >= this.fullM && this.hides(lot, last, level !== null));
      if (seen === lot.seen && !(seen && moved)) continue;
      lot.seen = seen;
      for (const t of lot.trees) {
        const m2 = (t.x - x) ** 2 + (t.z - z) ** 2;
        const { full, between, simple, far, speck } = t.shape;
        const want = !seen ? null : m2 < Math.min(nearM(t.kind), this.fullM) ** 2 ? full : m2 < this.fullM ** 2 ? (between ?? full) : m2 < FAR_M ** 2 ? simple : m2 < SPECK_M ** 2 ? far : speck;
        if (want === t.stand) continue;
        t.stand?.remove(t);
        want?.add(t);
      }
    }
    for (const stand of this.stands) stand.send();
  }

  /** Are they all behind something, in the water too if it's `mirrored`? */
  private hides({ box, hidden, seen }: Lot, { glance, version }: { glance: Glance; version: number }, mirrored: boolean) {
    if (hidden.judged === version || (seen && version < hidden.again)) return hidden.yes;
    const was = hidden.yes;
    hidden.judged = version;
    hidden.yes = glance.hidesFar(box, mirrored);
    if (was && !hidden.yes) hidden.again = version + STAY_LOOKS + (Math.abs(Math.round(box.min.x)) % (STAY_LOOKS / 2));
    return hidden.yes;
  }

  /** Fewer full trees, when a slow device drops to low graphics. */
  setLow() {
    this.fullM = FULL_LOW_M;
    this.light = undefined;
    for (const lot of this.lots) lot.shadow = null;
    this.seenFrom = null;
  }
}
