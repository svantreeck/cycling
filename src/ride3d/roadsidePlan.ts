/** What stands beside the road between the landmarks, and gives each route a character of its own: which walls, hedges and fences run along it, and what's come across on the way. */
import type { LandId, Route } from '../game/routes';
import { rng } from './kit';
import { nearestAlong, type DoorPath } from './pathPlan';

export type RunKind = 'hedge' | 'rails' | 'drystone' | 'splitRail' | 'bambooFence' | 'hydrangeas' | 'parapet' | 'snowFence';
export type FindKind =
  | 'churns' | 'hayCart' | 'beehives' | 'stall' | 'flowerCart' | 'bales'
  | 'milestone' | 'cairn' | 'stile' | 'trough' | 'peat' | 'trigPoint'
  | 'pumpkins' | 'scarecrow' | 'leafPile' | 'logPile' | 'trailhead' | 'harvestCart'
  | 'shrine' | 'beachedBoat' | 'nets' | 'barrels' | 'bench' | 'mooredSign'
  | 'stoneLantern' | 'teaTable' | 'bonsai' | 'riceSacks' | 'gong'
  | 'snowman' | 'skis' | 'sleds' | 'igloo' | 'pisteSign' | 'snowyLogs' | 'weatherMast';

export interface Theme {
  runs: RunKind[];
  /** null: nothing, that time */
  finds: (FindKind | null)[];
}
/** the more often a thing is named, the more of it there is */
export const THEMES: Record<LandId, Theme> = {
  // farmland in full summer: hedgerows, painted rails, and what the farms have put out by the gate
  valley: { runs: ['hedge', 'hedge', 'rails'], finds: ['churns', 'hayCart', 'beehives', 'stall', 'flowerCart', 'bales'] },
  // bare downs a glacier left behind: its stones went into walls, cairns and mileposts
  rolling: { runs: ['drystone', 'drystone', 'drystone', 'rails'], finds: ['milestone', 'cairn', 'stile', 'trough', 'peat', 'trigPoint', 'bales'] },
  // harvest time in the woods
  emberwood: { runs: ['splitRail'], finds: ['pumpkins', 'scarecrow', 'leafPile', 'logPile', 'trailhead', 'harvestCart'] },
  // villas and vineyards
  lake: { runs: ['hydrangeas', 'parapet', 'parapet'], finds: ['shrine', 'flowerCart', 'bench', 'stall', 'barrels'] },
  // bamboo fences, and stone lanterns by the way
  jade: { runs: ['bambooFence', 'bambooFence', 'hydrangeas'], finds: ['stoneLantern', 'bonsai', 'stoneLantern', 'teaTable', 'stoneLantern', 'riceSacks', 'gong'] },
};
/** where a stretch of road is unlike the rest: Emberwood's bare mountainside, then snow; Silvermere by its harbor, and up on the cliffs */
export type Zone = 'bare' | 'snow' | 'harbor' | 'cliffs';
export const ZONES: Record<Zone, Theme> = {
  bare: { runs: ['snowFence'], finds: ['cairn', 'pisteSign', 'cairn', 'snowyLogs'] },
  // plowed banks run along the road there, so nothing else does, and only what's tall shows over them
  snow: { runs: [], finds: ['pisteSign', null, 'weatherMast', null] },
  // the fishermen's things stay near their boats: an anchor in a field looks like a gravestone, and a boat up a hill is odd
  harbor: { runs: THEMES.lake.runs, finds: ['mooredSign', 'nets', 'beachedBoat', 'barrels'] },
  cliffs: { runs: THEMES.lake.runs, finds: ['bench', 'trailhead'] },
};

/** what else there is in the snow stands beside the paths dug through it, by turns: two at each */
export const BY_PATHS: [FindKind, FindKind][] = [['snowyLogs', 'snowman'], ['skis', 'igloo'], ['sleds', 'snowyLogs']];

/** how far from the middle of the road the walls and fences run (m) */
export const RUN_L = 8.4;
/** a run is between so long, and there's this much between one and the next on its side (m) */
const RUN_M = [70, 230];
const GAP_M = [90, 380];
/** and this much at least on either side of one that has to be there (m) */
const BY_GIVEN_M = 20;
/** where they're measured, along the road (m) */
export const RUN_STEP_M = 2.5;
/** there's something to come across every so often, one side or the other, this far from the road (m) */
const FIND_M = [95, 230];
const FIND_L = [8.2, 11.5];
/** and in the snow, behind the banks (ember/snow.ts) */
const SNOW_L = [12.4, 14.4];
/** by a path in the snow the first is so far from the road, where the banks are low, and the second further on by this much, on its other side (m) */
const FIRST_M = 14;
const NEXT_M = 9;
/** the ground each takes up, from its middle (m) */
export const FIND_R = 2.4;
/** and it's this far from the middle of a path, or a little further if there's no room (m) */
const BY_PATH_M = [4.8, 7.8];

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

/** `open` says whether there's room for something `l` meters right of the road at d, and `margin` around it; `zone` whether that stretch is unlike the rest; and `given` are runs that have to be there. */
export function planRoadside(id: LandId, lengthM: number, open: (d: number, l: number, margin: number) => boolean, zone: (d: number) => Zone | null = () => null, given: Run[] = []) {
  const themeAt = (d: number) => {
    const z = zone(d);
    return z ? ZONES[z] : THEMES[id];
  };
  const rand = rng(911);
  const between = ([a, b]: number[]) => a + rand() * (b - a);
  const runs = [...given];
  for (const side of [1, -1] as const) {
    const free = (d: number) => !given.some((r) => r.side === side && d > r.from - BY_GIVEN_M && d < r.to + BY_GIVEN_M);
    let d = between(GAP_M);
    while (d < lengthM - 20) {
      const { runs: kinds } = themeAt(d);
      const kind = kinds[Math.floor(rand() * kinds.length)] as RunKind | undefined;
      const end = Math.min(lengthM - 10, d + between(RUN_M));
      // as far as there's room, starting over after whatever is in the way
      let from = d;
      const seed = Math.floor(rand() * 1e6);
      const add = (to: number) => {
        if (kind && to - from >= 24) runs.push({ kind, side, from, to, seed: seed + Math.round(from) });
      };
      let at = d;
      for (; at <= end; at += RUN_STEP_M) {
        if (themeAt(at).runs === kinds && free(at) && open(at, side * RUN_L, 0.9)) continue;
        add(at - RUN_STEP_M);
        from = at + RUN_STEP_M;
      }
      add(at - RUN_STEP_M);
      d = end + between(GAP_M);
    }
  }
  const finds: Find[] = [];
  const start = Math.floor(rand() * THEMES[id].finds.length);
  /** how many there are so far of each theme's: they come by turns */
  const had = new Map<Theme, number>();
  for (let d = between(FIND_M); d < lengthM - 20; d += between(FIND_M)) {
    const first = rand() < 0.5 ? 1 : -1;
    const u = rand();
    const theme = themeAt(d);
    const [near, far] = zone(d) === 'snow' ? SNOW_L : FIND_L;
    const out = near + u * (far - near);
    for (const side of [first, -first]) {
      // behind a wall it would hardly be seen
      if (runs.some((r) => r.side === side && d > r.from - FIND_R - 1 && d < r.to + FIND_R + 1) || !open(d, side * out, FIND_R)) continue;
      const n = had.get(theme) ?? start;
      had.set(theme, n + 1);
      const kind = theme.finds[n % theme.finds.length];
      const seed = Math.floor(rand() * 1e6);
      if (kind) finds.push({ kind, d, l: side * out, seed });
      break;
    }
  }
  return { runs, finds };
}
export type RoadsidePlan = ReturnType<typeof planRoadside>;

/** What there is beside the paths dug through the snow. `open` as above. */
export function planByPaths(route: Route, paths: DoorPath[], open: (d: number, l: number, margin: number) => boolean): Find[] {
  const dug = paths.filter((p) => p.snow && !p.inner).sort((a, b) => a.d - b.d);
  return dug.flatMap(({ line, stepM, fromM, d: from, side }, i) =>
    BY_PATHS[i % BY_PATHS.length].flatMap((kind, n): Find[] => {
      const at = line[Math.round((FIRST_M - fromM + n * NEXT_M) / stepM)];
      if (!at) return [];
      // the first on the side you come from, so that you see it before the path; but a hut keeps that side clear, to be seen itself
      const first = side * (n ? 1 : -1);
      for (const way of [first, -first])
        for (let off = BY_PATH_M[0]; off <= BY_PATH_M[1]; off += 0.5) {
          const { d, l } = nearestAlong(route, at.x + at.dz * off * way, at.z - at.dx * off * way, from);
          if (open(d, l, FIND_R)) return [{ kind, d, l, seed: Math.round(d * 7) }];
        }
      return [];
    }),
  );
}
