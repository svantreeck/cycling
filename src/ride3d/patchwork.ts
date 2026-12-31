/**
 * Hollowbrook's farmland: a patchwork of large plots on both sides of the road and up the slopes, as in Iowa: corn, beans,
 * oats and hay, some of it in strips along the hillside. It's laid out in blocks, one after another along the road, each
 * with a few plots one behind the other and grass between them. No three.js here, so that it can be tested; what's drawn
 * is in cropland.ts, and the rows right by the road in farmland.ts.
 */
import { routeAt, type Route } from '../game/routes';
import { rng } from './kit';
import { Near } from './near';

export type PlotCrop = 'maize' | 'beans' | 'barley' | 'hay' | 'plowed';

export interface Plot {
  crop: PlotCrop;
  side: 1 | -1;
  /** by distance along the road, and from it (m) */
  from: number;
  to: number;
  near: number;
  far: number;
  /** do its rows run along the road, and not away from it? */
  along: boolean;
  seed: number;
}

/** the first plots begin this far from the road, and the last end this far from it (m) */
const PLOTS_FROM_M = 14.5;
const PLOTS_TO_M = 300;
/** those that begin nearer than this, but for strips, have rows of single plants at the front, which run away from the road (m) */
export const PLANTS_WITHIN_M = 76;
/** a block's length, how deep a plot is, and the grass between two (m) */
const BLOCK_M = [120, 230];
const DEEP_M = [46, 92];
const LANE_M = 7;
/** strips along a slope: how wide each is, and how many there are (m) */
const STRIP_M = [22, 32];
const STRIPS = [2, 4];
/** no smaller than this (m) */
const LEAST = { long: 38, deep: 15 };
/** how much stays meadow, right by the road and further off, and how much of what doesn't is in strips */
const MEADOW = { near: 0.3, off: 0.15 };
const IN_STRIPS = 0.34;
/** what's beside the road is this near it (m) */
const BESIDE_M = 40;
/** where there's room for it is looked up every so far (m) */
const CELL_M = 10;
/** from this high over the road you see (m), and a plot of which less than this is seen isn't there */
const EYE_M = 2.8;
const LEAST_SEEN = 0.3;

/** the more often one is named, the more of it there is */
const GROWN: PlotCrop[] = ['maize', 'beans', 'hay', 'maize', 'barley', 'beans', 'hay', 'maize', 'barley', 'plowed'];
/** what strips there are beside each other */
const PAIRS: [PlotCrop, PlotCrop][] = [['maize', 'hay'], ['beans', 'maize'], ['barley', 'maize'], ['hay', 'beans'], ['barley', 'hay']];

export interface PatchworkOpts {
  lengthM: number;
  /** could something grow `l` meters right of the road at d? */
  room: (d: number, l: number) => boolean;
  /** how high the ground is there, over the road (m) */
  high: (d: number, l: number) => number;
  /** must what grows from `from` to `to` on that side, right by the road, be low, for what's behind it to be seen? */
  low: (side: 1 | -1, from: number, to: number) => boolean;
}

/** The largest block of free cells: of `free[j][i]`, those from i0 to i1 and j0 to j1, without the last. */
export function largest(free: boolean[][]) {
  let best = { i0: 0, i1: 0, j0: 0, j1: 0, area: 0 };
  const wide = free[0]?.length ?? 0;
  const high = new Array<number>(wide).fill(0);
  free.forEach((row, j) => {
    for (let i = 0; i < wide; i++) high[i] = row[i] ? high[i] + 1 : 0;
    for (let i = 0; i < wide; i++)
      for (let k = i, least = Infinity; k < wide && high[k]; k++) {
        least = Math.min(least, high[k]);
        const area = least * (k - i + 1);
        if (area > best.area) best = { i0: i, i1: k + 1, j0: j + 1 - least, j1: j + 1, area };
      }
  });
  return best;
}

export function planPatchwork({ lengthM, room, high, low }: PatchworkOpts): Plot[] {
  const plots: Plot[] = [];
  for (const side of [1, -1] as const) {
    const rand = rng(side > 0 ? 2203 : 4409);
    const between = ([a, b]: number[]) => a + rand() * (b - a);
    /** what the block before this has, by how far off it is */
    let before: { crop: PlotCrop; near: number; far: number }[] = [];
    for (let d = 30 + rand() * 60; d < lengthM - LEAST.long; ) {
      const cols = Math.floor(Math.min(between(BLOCK_M), lengthM - 20 - d) / CELL_M);
      const here: typeof before = [];
      // how steeply you look up, in each column, over all that's nearer
      const over = new Array<number>(cols).fill(-Infinity);
      let last: PlotCrop | undefined;
      for (let l = PLOTS_FROM_M; l < PLOTS_TO_M; ) {
        const beside = l < BESIDE_M;
        const rows = Math.round(between(DEEP_M) / CELL_M);
        const meadow = rand() < (beside ? MEADOW.near : MEADOW.off);
        const inStrips = !beside && rand() < IN_STRIPS;
        const [luck, along, seed] = [rand(), rand() < 0.6, Math.floor(rand() * 1e6)];
        const at = (i: number, j: number) => [d + (i + 0.5) * CELL_M, side * (l + (j + 0.5) * CELL_M)] as const;
        const seen = Array.from({ length: rows }, (_, j) =>
          over.map((_, i) => {
            const up = (high(...at(i, j)) + 0.6 - EYE_M) / Math.abs(at(i, j)[1]);
            const is = up > over[i];
            over[i] = Math.max(over[i], up);
            return is;
          }),
        );
        // it takes a while to look, so only where any of a row shows
        const showing = seen.map((row) => row.includes(true));
        const free = showing.map((is, j) => over.map((_, i) => is && room(...at(i, j))));
        const { i0, i1, j0, j1, area } = largest(free);
        const nth = l;
        l += rows * CELL_M + LANE_M;
        // nothing further out in this block has any room: it's nearer another stretch of road
        if (!area && !beside && showing.includes(true)) break;
        if (meadow || (i1 - i0) * CELL_M < LEAST.long || (j1 - j0) * CELL_M < LEAST.deep) continue;
        let n = 0;
        for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) if (seen[j][i]) n++;
        if (n < area * LEAST_SEEN) continue;
        const spot = { side, from: d + i0 * CELL_M, to: d + i1 * CELL_M, near: nth + j0 * CELL_M, far: nth + j1 * CELL_M };
        if (inStrips && spot.far - spot.near >= STRIP_M[0] * STRIPS[0]) {
          const pair = [...PAIRS[Math.floor(luck * PAIRS.length)]];
          if (pair[0] === last) pair.reverse();
          const strips = Math.min(STRIPS[1], Math.round((spot.far - spot.near) / between(STRIP_M)));
          const wide = (spot.far - spot.near) / strips;
          for (let k = 0; k < strips; k++) plots.push({ ...spot, crop: pair[k % 2], near: spot.near + k * wide, far: spot.near + (k + 1) * wide, along: true, seed: seed + k });
          last = pair[(strips - 1) % 2];
          here.push({ crop: last, near: spot.near, far: spot.far });
          continue;
        }
        const next = before.filter((o) => o.near < spot.far && o.far > spot.near).map((o) => o.crop);
        const must = beside && low(side, spot.from, spot.to);
        const could = GROWN.filter((c) => c !== last && !next.includes(c) && !(must && c === 'maize') && !(beside && c === 'plowed'));
        const crop = could[Math.floor(luck * could.length)] ?? 'hay';
        plots.push({ ...spot, crop, along: along && spot.near > PLANTS_WITHIN_M, seed });
        last = crop;
        here.push({ crop, near: spot.near, far: spot.far });
      }
      before = here;
      d += cols * CELL_M + LANE_M;
    }
  }
  return plots;
}

/** a plot's edge goes round bends in steps of about this (m) */
const EDGE_STEP_M = 12;

/** Which spots are in a plot: for whatever keeps off them. */
export class Plots {
  /** `edge` has two numbers for each corner */
  private near: Near<{ x: number; z: number; r: number; edge: Float64Array<ArrayBuffer> }>;

  constructor(route: Route, plots: Plot[]) {
    const at = (d: number, l: number) => {
      const p = routeAt(route, d);
      return { x: p.x - p.dz * l, z: p.z + p.dx * l };
    };
    const outlines = plots.map(({ side, from, to, near, far }) => {
      const n = Math.max(1, Math.ceil((to - from) / EDGE_STEP_M));
      const ds = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
      const edge = [...ds.map((d) => at(d, side * near)), ...ds.reverse().map((d) => at(d, side * far))];
      const mid = at((from + to) / 2, (side * (near + far)) / 2);
      return { ...mid, r: Math.max(...edge.map((p) => Math.hypot(p.x - mid.x, p.z - mid.z))), edge: new Float64Array(edge.flatMap((p) => [p.x, p.z])) };
    });
    this.near = new Near((o) => o.r + MOST_MARGIN_M, outlines);
  }

  /** Is a spot in one, or within `margin` of it? */
  has(x: number, z: number, margin = 0) {
    return this.near.at(x, z).some(({ x: ox, z: oz, r, edge }) => {
      if ((x - ox) ** 2 + (z - oz) ** 2 > (r + margin) ** 2) return false;
      let inside = false;
      for (let i = 0, j = edge.length - 2; i < edge.length; j = i, i += 2) {
        const [ax, az, bx, bz] = [edge[i], edge[i + 1], edge[j], edge[j + 1]];
        if (margin) {
          const [ex, ez] = [bx - ax, bz - az];
          const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
          if ((x - ax - ex * t) ** 2 + (z - az - ez * t) ** 2 < margin ** 2) return true;
        }
        if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
      }
      return inside;
    });
  }
}
/** nothing asks for more room than this (m) */
const MOST_MARGIN_M = 16;
