/** What stands beside the road between the landmarks, and gives each route a character of its own: which walls, hedges and fences run along it, and what's come across on the way. */
import type { RouteId } from '../game/routes';
import { rng } from './kit';

export type RunKind = 'hedge' | 'rails' | 'drystone' | 'splitRail' | 'hydrangeas' | 'parapet';
export type FindKind =
  | 'fingerpost' | 'churns' | 'hayCart' | 'beehives' | 'stall' | 'flowerCart' | 'bales'
  | 'milestone' | 'cairn' | 'stile' | 'trough' | 'peat' | 'trigPoint'
  | 'pumpkins' | 'scarecrow' | 'leafPile' | 'logPile' | 'trailhead' | 'harvestCart'
  | 'shrine' | 'beachedBoat' | 'nets' | 'barrels' | 'bench' | 'mooredSign';

/** the more often a thing is named, the more of it there is */
export const THEMES: Record<RouteId, { runs: RunKind[]; finds: FindKind[] }> = {
  // farmland in full summer: hedgerows, painted rails, and what the farms have put out by the gate
  valley: { runs: ['hedge', 'hedge', 'rails'], finds: ['fingerpost', 'churns', 'hayCart', 'beehives', 'stall', 'flowerCart', 'bales'] },
  // bare downs a glacier left behind: its stones went into walls, cairns and mileposts
  rolling: { runs: ['drystone', 'drystone', 'drystone', 'rails'], finds: ['milestone', 'cairn', 'stile', 'trough', 'peat', 'trigPoint', 'bales'] },
  // harvest time in the woods
  emberwood: { runs: ['splitRail'], finds: ['pumpkins', 'scarecrow', 'leafPile', 'logPile', 'trailhead', 'harvestCart'] },
  // villas, vineyards and fishermen
  lake: { runs: ['hydrangeas', 'parapet', 'parapet'], finds: ['shrine', 'beachedBoat', 'nets', 'barrels', 'bench', 'mooredSign'] },
};

/** how far from the middle of the road the walls and fences run (m) */
export const RUN_L = 8.4;
/** a run is between so long, and there's this much between one and the next on its side (m) */
const RUN_M = [70, 230];
const GAP_M = [90, 380];
/** where they're measured, along the road (m) */
export const RUN_STEP_M = 2.5;
/** there's something to come across every so often, one side or the other, this far from the road (m) */
const FIND_M = [95, 230];
const FIND_L = [8.2, 11.5];
/** the ground each takes up, from its middle (m) */
export const FIND_R = 2.4;

export interface Run {
  kind: RunKind;
  side: 1 | -1;
  from: number;
  to: number;
  seed: number;
}
export interface Find {
  kind: FindKind;
  d: number;
  /** right of the road's middle, or left (m) */
  l: number;
  seed: number;
}

/** `open` says whether there's room for something `l` meters right of the road at d, and `margin` around it. */
export function planRoadside(id: RouteId, lengthM: number, open: (d: number, l: number, margin: number) => boolean) {
  const { runs: kinds, finds: sorts } = THEMES[id];
  const rand = rng(911);
  const between = ([a, b]: number[]) => a + rand() * (b - a);
  const runs: Run[] = [];
  for (const side of [1, -1] as const) {
    let d = between(GAP_M);
    while (d < lengthM - 20) {
      const kind = kinds[Math.floor(rand() * kinds.length)];
      const end = Math.min(lengthM - 10, d + between(RUN_M));
      // as far as there's room, starting over after whatever is in the way
      let from = d;
      const seed = Math.floor(rand() * 1e6);
      const add = (to: number) => {
        if (to - from >= 24) runs.push({ kind, side, from, to, seed: seed + Math.round(from) });
      };
      let at = d;
      for (; at <= end; at += RUN_STEP_M) {
        if (open(at, side * RUN_L, 0.9)) continue;
        add(at - RUN_STEP_M);
        from = at + RUN_STEP_M;
      }
      add(at - RUN_STEP_M);
      d = end + between(GAP_M);
    }
  }
  const finds: Find[] = [];
  let n = Math.floor(rand() * sorts.length);
  for (let d = between(FIND_M); d < lengthM - 20; d += between(FIND_M)) {
    const first = rand() < 0.5 ? 1 : -1;
    const out = between(FIND_L);
    for (const side of [first, -first]) {
      // behind a wall it would hardly be seen
      if (runs.some((r) => r.side === side && d > r.from - FIND_R - 1 && d < r.to + FIND_R + 1) || !open(d, side * out, FIND_R)) continue;
      finds.push({ kind: sorts[n++ % sorts.length], d, l: side * out, seed: Math.floor(rand() * 1e6) });
      break;
    }
  }
  return { runs, finds };
}
export type RoadsidePlan = ReturnType<typeof planRoadside>;
