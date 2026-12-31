/** The trees along the roads: pines, slim spruces, broad leafy trees, white-trunked birches and clumps of bamboo, in a mix that suits each route. What they look like is in crowns.ts, and forest.ts draws them. */
import type * as THREE from 'three/webgpu';
import type { LandId } from '../game/routes';
import type { Planted } from './garden';
import type { JadePart } from './jade/land';
import { noise } from './leafage';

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
/** and its stems, from clump to clump */
export const STEMS = ['#b9d169', '#d3c76c', '#a5c85d', '#c8d56e'];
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

/** how far the branches of a tree 1 m tall reach (m), and those of what people plant */
const REACH: Record<TreeKind | Planted, number> = {
  pine: 0.31, spruce: 0.19, broadleaf: 0.42, birch: 0.25, bamboo: 0.21,
  fruit: 0.42, round: 0.42, blossom: 0.42, cherry: 0.54, poplar: 0.1, willow: 0.42, palm: 0.4, cloudPine: 0.4, fir: 0.27,
  hedge: 0.92, roseHedge: 0.92, tea: 1.75, bush: 0.6, hydrangea: 0.7, ball: 0.5, cone: 0.28, vine: 0.4, ivy: 0.3, reeds: 0.45,
};

/** a tree to plant, or anything else that grows: where, how tall (m) and how stout (1 = normal) */
export interface TreeSpec {
  kind: TreeKind | Planted;
  x: number;
  y: number;
  z: number;
  h: number;
  girth: number;
  /** turn about the vertical */
  rot: number;
  color: THREE.Color;
  /** how much snow lies on it, 0…1 */
  snow?: number;
  /** the color of its flowers or fruit, or of bamboo's stems, as one number (`asNumber`) */
  second?: number;
}

/** a color as one number, 0…2²⁴ */
export const asNumber = (c: THREE.Color) => [c.r, c.g, c.b].reduce((n, x) => n * 256 + Math.round(Math.sqrt(Math.min(1, x)) * 255), 0);

/** how far a tree's branches reach (m) */
export const canopy = (kind: TreeSpec['kind'], h: number, girth: number) => REACH[kind] * h * girth * 1.08;

/** pines and spruces, rather than leafy trees with round tops */
export const isEvergreen = (kind: TreeSpec['kind']) => kind === 'pine' || kind === 'spruce';

/** what sort of top a tree has: those of one sort may grow together */
export type Top = 'pointed' | 'round' | 'bamboo';
export const topOf = (kind: TreeSpec['kind']): Top => (kind === 'bamboo' ? 'bamboo' : isEvergreen(kind) ? 'pointed' : 'round');

/** a tree is shrunk to this much of its size at the most, to make room for another beside it */
const SHRINK_TO = 0.55;
/** the gap left between them (m) */
const APART_M = 0.4;
/** and round bamboo, whose stems show from top to bottom (m) */
const BAMBOO_APART_M = 1.2;
/** more than two trees' branches reach together, so any that could touch are in neighboring squares (m) */
const SQUARE_M = 16;
const none: never[] = [];
const squareAt = (i: number, j: number) => (i + 100_000) * 200_003 + j + 100_000;
/** with their trunks nearer each other than this much of how far they reach together, two trees look like one odd one */
const ONE_SPOT = 0.3;

/**
 * Where trees stand, to keep round tops, evergreens and bamboo out of each other: a cone growing out of a round crown looks
 * wrong, and so do bamboo's stems. Trees with the same sort of top may grow together, as they do in a wood.
 */
export class Thicket {
  private squares = new Map<number, { x: number; z: number; reach: number; top: Top }[]>();

  plant({ x, z, kind, h, girth }: TreeSpec) {
    this.add(x, z, canopy(kind, h, girth), topOf(kind));
  }
  /** `reach` is how far its branches do (canopy) */
  add(x: number, z: number, reach: number, top: Top) {
    const key = squareAt(Math.floor(x / SQUARE_M), Math.floor(z / SQUARE_M));
    const here = this.squares.get(key);
    if (here) here.push({ x, z, reach, top });
    else this.squares.set(key, [{ x, z, reach, top }]);
  }

  /** There's nothing more to plant. */
  clear() {
    this.squares.clear();
  }

  /** What size to grow a tree there, out of 1, to keep clear of the other sorts; 0 if there's no room for it. */
  fit(x: number, z: number, reach: number, top: Top) {
    let room = reach;
    const [i, j] = [Math.floor(x / SQUARE_M), Math.floor(z / SQUARE_M)];
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++)
        for (const t of this.squares.get(squareAt(a, b)) ?? none) {
          if (t.top === top) continue;
          const apart = t.top === 'bamboo' || top === 'bamboo' ? BAMBOO_APART_M : APART_M;
          room = Math.min(room, Math.hypot(t.x - x, t.z - z) - t.reach - apart);
        }
    return room < reach * SHRINK_TO ? 0 : room / reach;
  }

  /** Is there another of the same sort in nearly the same spot? */
  crowded(x: number, z: number, reach: number, top: Top) {
    const [i, j] = [Math.floor(x / SQUARE_M), Math.floor(z / SQUARE_M)];
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++)
        for (const t of this.squares.get(squareAt(a, b)) ?? none) if (t.top === top && Math.hypot(t.x - x, t.z - z) < (t.reach + reach) * ONE_SPOT) return true;
    return false;
  }
}

/**
 * Leaves out trees that stand in nearly the same spot as a larger one, and has the rest make room for those that are there
 * already, along other roads (`others`).
 */
export function thinOut(trees: TreeSpec[], others: Thicket) {
  const mine = new Thicket();
  const stay = new Set<TreeSpec>();
  for (const t of [...trees].sort((a, b) => b.h - a.h)) {
    const [top, reach] = [topOf(t.kind), canopy(t.kind, t.h, t.girth)];
    if (mine.crowded(t.x, t.z, reach, top) || others.crowded(t.x, t.z, reach, top)) continue;
    const fits = others.fit(t.x, t.z, reach, top);
    if (!fits) continue;
    t.h *= fits;
    mine.add(t.x, t.z, reach * fits, top);
    stay.add(t);
  }
  return trees.filter((t) => stay.has(t));
}
