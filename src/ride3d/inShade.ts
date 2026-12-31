/**
 * How far up each tree stands in the shade of those between it and the sun. Close by, the sun's own shadows show that. This
 * stands in for them further off, where trees have none, so that a wood doesn't turn dark as you come near.
 */
import type * as THREE from 'three/webgpu';
import { canopy, isEvergreen, type TreeSpec } from './trees';

/** the land is cut in strips this wide that run toward the sun, and those in pieces this long (m) */
const [WIDE_M, LONG_M] = [8, 16];
/** no tree is taller than this, or has branches that reach further (m) */
const [TALL_M, REACH_M] = [18, 6];
/** and what's lower than this shades nothing worth telling */
const LEAST_M = 3;
/** a tree is looked at in three strips, whose middles are this far apart for how far its branches reach */
const APART = 0.6;
/** all of a tree is in the shade when it ends this high up, for each meter of its height */
export const MOST = 1.3;
/** from there down, over this much of its height, it gets darker */
export const SOFT = 0.32;

const key = (strip: number, piece: number) => strip * 16_384 + piece;

export class InShade {
  /** the trees on each piece, so many numbers one after another: how far toward the sun it is, and how far across that; how high its foot is; how tall it is, and how far its branches reach (m); and is it an evergreen? */
  private pieces = new Map<number, number[]>();
  /** the level way to the sun, 1 long, and how much higher it stands for each meter that way */
  private x: number;
  private z: number;
  private rise: number;

  /** `sun`: the way to it, 1 long */
  constructor(trees: readonly TreeSpec[], sun: THREE.Vector3) {
    const flat = Math.sqrt(sun.x ** 2 + sun.z ** 2);
    [this.x, this.z, this.rise] = [sun.x / flat, sun.z / flat, sun.y / flat];
    for (const t of trees) {
      if (t.h < LEAST_M) continue;
      const [u, v] = [this.toward(t), this.across(t)];
      const k = key(Math.floor(v / WIDE_M), Math.floor(u / LONG_M));
      let here = this.pieces.get(k);
      if (!here) this.pieces.set(k, (here = []));
      here.push(u, v, t.y, t.h, canopy(t.kind, t.h, t.girth), +isEvergreen(t.kind));
    }
  }

  private toward = (t: TreeSpec) => t.x * this.x + t.z * this.z;
  private across = (t: TreeSpec) => t.z * this.x - t.x * this.z;

  /** Below this height it's in the shade, for each meter of its own: 0 if nowhere, `MOST` if all of it is. */
  upTo(t: TreeSpec) {
    const { rise } = this;
    const [u, v] = [this.toward(t), this.across(t)];
    const r = canopy(t.kind, t.h, t.girth);
    const last = Math.floor((u + TALL_M / rise) / LONG_M);
    let [left, mid, right] = [0, 0, 0];
    for (let i = Math.floor((v - r - REACH_M) / WIDE_M); i <= Math.floor((v + r + REACH_M) / WIDE_M); i++)
      for (let k = Math.floor(u / LONG_M); k <= last; k++) {
        const here = this.pieces.get(key(i, k));
        if (!here) continue;
        for (let n = 0; n < here.length; n += 6) {
          const [far, aside, wide] = [here[n] - u, here[n + 1] - v, here[n + 4]];
          // the first of these is so for itself, too
          if (far < 0.3 || Math.abs(aside) > r + wide) continue;
          const foot = here[n + 2] - t.y - far * rise;
          const [h, evergreen] = [here[n + 3], here[n + 5]];
          left = Math.max(left, foot + top(h, evergreen, (aside + r * APART) / wide));
          mid = Math.max(mid, foot + top(h, evergreen, aside / wide));
          right = Math.max(right, foot + top(h, evergreen, (aside - r * APART) / wide));
        }
      }
    const line = (left + mid + right) / 3 / t.h;
    return line > 0 ? Math.min(MOST, line + SOFT / 2) : 0;
  }
}

/** how high a tree is, this far aside from its middle, for how far its branches reach (m) */
function top(h: number, evergreen: number, aside: number) {
  const s = Math.abs(aside);
  if (s >= 1) return -Infinity;
  return h * (evergreen ? 1.1 - 0.95 * s : 0.6 + 0.45 * Math.sqrt(1 - s * s));
}
