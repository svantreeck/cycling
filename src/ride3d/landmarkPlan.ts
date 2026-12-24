/**
 * Where each route's landmarks stand: farms, windmills, villages, ponds, fields of animals and flowers, cafés and the
 * rest (landmarks.ts builds them). Each loop has something new to look at every couple of hundred metres.
 *
 * Each route lists its landmarks by distance along the loop, side of the road and distance from it. The plan nudges
 * each one outwards or along the road until it fits: clear of every stretch of road (a loop can pass close by on
 * another side) and of the landmarks already placed. No three.js here, so the placement can be tested.
 */
import { BENDS, EMBER_AT, KM_BOARDS } from '../game/emberLoop';
import { LAKE_AT, LAKE_LINE } from '../game/lakeLoop';
import { lapPos, routeAt, segmentsOf, type Route, type RouteId } from '../game/routes';
import { KIND_ORDER, SEGMENT_KINDS } from '../game/segments';
import type { Terrain } from './terrain';

export type LandmarkKind =
  | 'farm'
  | 'windmill'
  | 'village'
  | 'pond'
  | 'turbine'
  | 'castle'
  | 'stones'
  | 'lookout'
  | 'cabins'
  | 'sheep'
  | 'cows'
  | 'horses'
  | 'deer'
  | 'orchard'
  | 'flowers'
  | 'vineyard'
  | 'cafe'
  | 'chapel'
  | 'abbey'
  | 'observatory'
  | 'campsite'
  | 'sawmill';

export interface LandmarkSpec {
  kind: LandmarkKind;
  /** distance along the loop it stands beside */
  d: number;
  /** +1 right of the road, -1 left */
  side: 1 | -1;
  /** how far from the road centre (m) */
  off: number;
  /** a pond's radius (m) */
  size?: number;
}

/**
 * How much ground each kind needs around its centre (m): nothing else stands inside it, trees included. Buildings are
 * drawn larger than life (landmarks.ts SCALE), which these allow for.
 */
const RADIUS: Record<LandmarkKind, number> = {
  farm: 36,
  windmill: 9,
  village: 36,
  pond: 0,
  turbine: 12,
  castle: 24,
  stones: 13,
  lookout: 7,
  cabins: 24,
  sheep: 32,
  cows: 30,
  horses: 26,
  deer: 24,
  orchard: 28,
  flowers: 28,
  vineyard: 30,
  cafe: 16,
  chapel: 16,
  abbey: 20,
  observatory: 14,
  campsite: 26,
  sawmill: 22,
};
/** the bank around a pond's water, where the ground eases back to its own height */
export const POND_BANK_M = 30;
/**
 * A pond's bank raises or lowers the ground, so it stays further from the road than the coarsest terrain mesh spacing:
 * no triangle reaching over the road can have a corner on it.
 */
const POND_ROAD_CLEAR_M = 30;

export interface RouteScenery {
  points: LandmarkSpec[];
  /** stretches of road lined with tall poplars */
  avenues: [number, number][];
  /** lanterns up the climbs */
  lanterns: boolean;
  /** where there are signs beside the climb: no lantern stands in front of one */
  signs?: number[];
  /** hot-air balloons: where along the loop, how far to the right (−: left), and how high over the road there (m) */
  balloons: { d: number; l: number; up: number }[];
  flocks: number;
  /** stretches with sights of their own, where there's no need for a landmark */
  sights?: [number, number][];
}

const turbines = (ds: number[], side: 1 | -1, off: number): LandmarkSpec[] => ds.map((d) => ({ kind: 'turbine', d, side, off }));

export const SCENERY: Record<RouteId, RouteScenery> = {
  // farmland and water meadows: orchards, flower fields, cows and horses, a cyclists' café by the start
  valley: {
    points: [
      { kind: 'cafe', d: 250, side: 1, off: 26 },
      { kind: 'farm', d: 650, side: -1, off: 42 },
      { kind: 'orchard', d: 1000, side: 1, off: 40 },
      { kind: 'windmill', d: 1350, side: -1, off: 24 },
      { kind: 'sheep', d: 1700, side: 1, off: 44 },
      { kind: 'flowers', d: 2050, side: -1, off: 40 },
      { kind: 'cows', d: 2350, side: 1, off: 42 },
      { kind: 'horses', d: 3150, side: 1, off: 38 },
      { kind: 'village', d: 3700, side: -1, off: 48 },
      { kind: 'chapel', d: 4150, side: 1, off: 26 },
      { kind: 'windmill', d: 4500, side: 1, off: 26 },
      { kind: 'windmill', d: 4640, side: 1, off: 60 },
      { kind: 'flowers', d: 5000, side: -1, off: 40 },
      { kind: 'farm', d: 5500, side: -1, off: 42 },
      { kind: 'orchard', d: 5950, side: 1, off: 40 },
      { kind: 'cows', d: 6700, side: 1, off: 42 },
      { kind: 'sheep', d: 7050, side: -1, off: 44 },
      { kind: 'windmill', d: 7400, side: 1, off: 24 },
      { kind: 'cafe', d: 7750, side: -1, off: 26 },
      { kind: 'village', d: 8200, side: 1, off: 48 },
      { kind: 'horses', d: 8650, side: -1, off: 38 },
      { kind: 'flowers', d: 8950, side: 1, off: 40 },
      { kind: 'pond', d: 9300, side: -1, off: 115, size: 60 },
      { kind: 'chapel', d: 9700, side: 1, off: 26 },
      // between those, placed after them so they keep their spots
      { kind: 'orchard', d: 450, side: -1, off: 40 },
      { kind: 'cows', d: 820, side: 1, off: 42 },
      { kind: 'flowers', d: 1160, side: -1, off: 40 },
      { kind: 'farm', d: 1480, side: 1, off: 42 },
      { kind: 'horses', d: 1900, side: -1, off: 38 },
      { kind: 'vineyard', d: 2180, side: 1, off: 42 },
      { kind: 'chapel', d: 2600, side: 1, off: 26 },
      { kind: 'sheep', d: 2930, side: 1, off: 44 },
      { kind: 'farm', d: 3330, side: -1, off: 42 },
      { kind: 'orchard', d: 3480, side: 1, off: 40 },
      { kind: 'windmill', d: 3950, side: 1, off: 24 },
      { kind: 'abbey', d: 4350, side: -1, off: 34 },
      { kind: 'vineyard', d: 4760, side: -1, off: 42 },
      { kind: 'horses', d: 5020, side: 1, off: 38 },
      { kind: 'sheep', d: 5330, side: 1, off: 44 },
      { kind: 'flowers', d: 5700, side: 1, off: 40 },
      { kind: 'windmill', d: 5820, side: -1, off: 24 },
      { kind: 'campsite', d: 6200, side: 1, off: 32 },
      { kind: 'horses', d: 6450, side: -1, off: 38 },
      { kind: 'orchard', d: 6700, side: -1, off: 40 },
      { kind: 'village', d: 7000, side: 1, off: 48 },
      { kind: 'chapel', d: 7300, side: -1, off: 26 },
      { kind: 'vineyard', d: 7620, side: 1, off: 42 },
      { kind: 'flowers', d: 8020, side: -1, off: 40 },
      { kind: 'sheep', d: 8450, side: 1, off: 44 },
      { kind: 'cows', d: 9180, side: 1, off: 42 },
      { kind: 'farm', d: 9930, side: -1, off: 42 },
    ],
    avenues: [
      [1950, 2350],
      [8800, 9100],
    ],
    lanterns: false,
    balloons: [{ d: 4300, l: -260, up: 170 }, { d: 9300, l: -260, up: 185 }],
    flocks: 3,
  },
  // chalk downs: sheep, standing stones, a ruined castle and abbey, vineyards, wind turbines on the ridges and an
  // observatory at the top of Stargazer Hill and of Thornback Rise
  rolling: {
    points: [
      { kind: 'cafe', d: 300, side: -1, off: 26 },
      { kind: 'village', d: 900, side: 1, off: 48 },
      { kind: 'vineyard', d: 1300, side: -1, off: 42 },
      { kind: 'sheep', d: 1700, side: -1, off: 44 },
      { kind: 'cows', d: 2050, side: 1, off: 42 },
      ...turbines([2400, 2520, 2640], -1, 170),
      { kind: 'orchard', d: 2900, side: 1, off: 40 },
      { kind: 'farm', d: 3300, side: 1, off: 42 },
      { kind: 'chapel', d: 3700, side: -1, off: 26 },
      { kind: 'sheep', d: 4100, side: 1, off: 44 },
      { kind: 'abbey', d: 4600, side: -1, off: 34 },
      { kind: 'castle', d: 5200, side: -1, off: 120 },
      { kind: 'flowers', d: 5700, side: 1, off: 40 },
      { kind: 'windmill', d: 6300, side: 1, off: 24 },
      { kind: 'vineyard', d: 6750, side: -1, off: 42 },
      { kind: 'stones', d: 7200, side: -1, off: 30 },
      { kind: 'cows', d: 7600, side: 1, off: 42 },
      { kind: 'pond', d: 8000, side: 1, off: 95, size: 42 },
      { kind: 'stones', d: 8500, side: -1, off: 30 },
      ...turbines([9000, 9120, 9240, 9360], 1, 190),
      { kind: 'flowers', d: 9400, side: -1, off: 40 },
      { kind: 'sheep', d: 9800, side: -1, off: 44 },
      { kind: 'chapel', d: 10_150, side: 1, off: 26 },
      { kind: 'village', d: 10_500, side: -1, off: 48 },
      { kind: 'farm', d: 11_000, side: 1, off: 42 },
      { kind: 'vineyard', d: 11_450, side: -1, off: 42 },
      { kind: 'sheep', d: 12_100, side: 1, off: 44 },
      { kind: 'observatory', d: 12_800, side: -1, off: 28 },
      { kind: 'abbey', d: 13_000, side: 1, off: 34 },
      { kind: 'windmill', d: 13_600, side: -1, off: 24 },
      { kind: 'orchard', d: 14_000, side: 1, off: 40 },
      { kind: 'cows', d: 14_650, side: -1, off: 42 },
      // between those, placed after them so they keep their spots
      { kind: 'orchard', d: 600, side: 1, off: 40 },
      { kind: 'cows', d: 700, side: -1, off: 42 },
      { kind: 'windmill', d: 1500, side: 1, off: 24 },
      { kind: 'flowers', d: 1830, side: 1, off: 40 },
      { kind: 'chapel', d: 2180, side: -1, off: 26 },
      { kind: 'horses', d: 2420, side: 1, off: 38 },
      { kind: 'vineyard', d: 3100, side: -1, off: 42 },
      { kind: 'sheep', d: 3480, side: -1, off: 44 },
      { kind: 'flowers', d: 3780, side: 1, off: 40 },
      { kind: 'windmill', d: 4380, side: 1, off: 24 },
      { kind: 'horses', d: 4330, side: -1, off: 38 },
      { kind: 'village', d: 4900, side: 1, off: 48 },
      { kind: 'sheep', d: 5420, side: 1, off: 44 },
      { kind: 'farm', d: 5520, side: -1, off: 42 },
      { kind: 'chapel', d: 6020, side: 1, off: 26 },
      { kind: 'orchard', d: 6200, side: -1, off: 40 },
      { kind: 'cows', d: 6620, side: 1, off: 42 },
      { kind: 'vineyard', d: 7050, side: 1, off: 42 },
      { kind: 'cafe', d: 7420, side: -1, off: 26 },
      { kind: 'horses', d: 7780, side: -1, off: 38 },
      { kind: 'sheep', d: 8200, side: -1, off: 44 },
      { kind: 'orchard', d: 8650, side: 1, off: 40 },
      { kind: 'observatory', d: 8830, side: -1, off: 28 },
      { kind: 'cows', d: 9080, side: -1, off: 42 },
      { kind: 'campsite', d: 9750, side: 1, off: 32 },
      { kind: 'windmill', d: 10_120, side: -1, off: 24 },
      { kind: 'flowers', d: 10_700, side: 1, off: 40 },
      { kind: 'abbey', d: 10_900, side: -1, off: 34 },
      { kind: 'chapel', d: 11_500, side: 1, off: 26 },
      ...turbines([11_850, 11_970], -1, 170),
      { kind: 'stones', d: 12_350, side: 1, off: 30 },
      { kind: 'farm', d: 12_700, side: 1, off: 42 },
      { kind: 'flowers', d: 13_280, side: -1, off: 40 },
      { kind: 'vineyard', d: 13_420, side: 1, off: 42 },
      { kind: 'sheep', d: 14_320, side: -1, off: 44 },
      { kind: 'horses', d: 14_900, side: 1, off: 38 },
    ],
    avenues: [
      [5600, 5900],
      [14_200, 14_500],
    ],
    lanterns: false,
    balloons: [{ d: 3000, l: -260, up: 180 }, { d: 11_200, l: 260, up: 170 }],
    flocks: 3,
  },
  // forest highlands: cabins, campsites, sawmills, deer and fire lookouts in the woods, a chapel and a keep above them,
  // and lanterns up Emberpeak. The switchbacks, the gorge and the ski village have scenery of their own (ember/scene.ts)
  emberwood: {
    points: [
      { kind: 'cafe', d: 300, side: -1, off: 26 },
      { kind: 'cabins', d: 620, side: -1, off: 32 },
      { kind: 'pond', d: 1000, side: 1, off: 130, size: 62 },
      { kind: 'sawmill', d: 1350, side: -1, off: 34 },
      { kind: 'horses', d: 1700, side: 1, off: 38 },
      { kind: 'village', d: 2150, side: -1, off: 48 },
      { kind: 'chapel', d: 2650, side: 1, off: 26 },
      { kind: 'campsite', d: 3120, side: -1, off: 32 },
      { kind: 'sawmill', d: 3420, side: 1, off: 34 },
      { kind: 'cabins', d: 3650, side: -1, off: 32 },
      { kind: 'lookout', d: 5480, side: -1, off: 20 },
      { kind: 'deer', d: 5760, side: 1, off: 38 },
      { kind: 'cabins', d: 6380, side: -1, off: 32 },
      { kind: 'abbey', d: 6560, side: 1, off: 34 },
      { kind: 'observatory', d: 8180, side: 1, off: 28 },
      { kind: 'castle', d: 10_050, side: -1, off: 60 },
      { kind: 'chapel', d: 10_450, side: 1, off: 26 },
      { kind: 'lookout', d: 10_850, side: -1, off: 20 },
      { kind: 'stones', d: 11_250, side: 1, off: 30 },
      { kind: 'deer', d: 11_650, side: -1, off: 38 },
      { kind: 'cabins', d: 12_050, side: 1, off: 32 },
      { kind: 'sawmill', d: 12_450, side: -1, off: 34 },
      { kind: 'campsite', d: 12_850, side: 1, off: 32 },
      { kind: 'lookout', d: 13_250, side: 1, off: 20 },
      { kind: 'pond', d: 13_650, side: 1, off: 110, size: 44 },
      { kind: 'cabins', d: 14_050, side: -1, off: 32 },
      { kind: 'sheep', d: 14_450, side: 1, off: 44 },
      { kind: 'village', d: 14_900, side: 1, off: 48 },
      { kind: 'horses', d: 15_300, side: -1, off: 38 },
      { kind: 'chapel', d: 15_700, side: 1, off: 26 },
      { kind: 'campsite', d: 16_100, side: -1, off: 32 },
      { kind: 'cafe', d: 16_450, side: 1, off: 26 },
      { kind: 'sawmill', d: 16_800, side: -1, off: 34 },
      // between those, placed after them so they keep their spots
      { kind: 'deer', d: 830, side: -1, off: 38 },
      { kind: 'lookout', d: 1550, side: 1, off: 20 },
      { kind: 'campsite', d: 1900, side: -1, off: 32 },
      { kind: 'deer', d: 2400, side: 1, off: 38 },
      { kind: 'sheep', d: 2850, side: -1, off: 44 },
      { kind: 'stones', d: 10_260, side: 1, off: 30 },
      { kind: 'cabins', d: 11_100, side: -1, off: 32 },
      { kind: 'campsite', d: 11_850, side: 1, off: 32 },
      { kind: 'deer', d: 12_650, side: 1, off: 38 },
      { kind: 'chapel', d: 13_450, side: -1, off: 26 },
      { kind: 'sawmill', d: 14_250, side: 1, off: 34 },
      { kind: 'lookout', d: 15_100, side: -1, off: 20 },
      { kind: 'cabins', d: 15_500, side: 1, off: 32 },
      { kind: 'deer', d: 15_900, side: 1, off: 38 },
      { kind: 'horses', d: 16_640, side: 1, off: 38 },
      // down in the valley, to look out over from the climb
      { kind: 'pond', d: 6500, side: 1, off: 760, size: 150 },
      { kind: 'village', d: 5300, side: 1, off: 560 },
      { kind: 'farm', d: 7100, side: 1, off: 800 },
      { kind: 'village', d: 8000, side: 1, off: 900 },
      { kind: 'farm', d: 8300, side: 1, off: 700 },
    ],
    avenues: [],
    lanterns: true,
    signs: [...BENDS, ...KM_BOARDS.map((b) => b.d)],
    // down in the valley only, out of sight from the snow
    balloons: [{ d: 2000, l: -260, up: 170 }, { d: 16_300, l: -260, up: 185 }],
    flocks: 4,
    // the lower switchbacks; the gorge; the upper ones, and on over the snow and through the village
    sights: [
      [3800, 5400],
      [5900, 6250],
      [6700, EMBER_AT.top + 700],
    ],
  },
  // farms and vines above the lake; all on the left, so the water stays in view
  lake: {
    points: [
      { kind: 'vineyard', d: 1450, side: -1, off: 42 },
      { kind: 'chapel', d: 1800, side: -1, off: 30 },
      { kind: 'orchard', d: 2150, side: -1, off: 40 },
      { kind: 'farm', d: 2550, side: -1, off: 44 },
      { kind: 'sheep', d: 2950, side: -1, off: 44 },
      { kind: 'windmill', d: 3300, side: -1, off: 30 },
      { kind: 'horses', d: 3650, side: -1, off: 38 },
      { kind: 'village', d: 4100, side: -1, off: 52 },
      { kind: 'cows', d: 4550, side: -1, off: 42 },
      { kind: 'campsite', d: 6300, side: -1, off: 40 },
      { kind: 'flowers', d: 7400, side: -1, off: 42 },
      { kind: 'sheep', d: 7700, side: -1, off: 44 },
      { kind: 'chapel', d: 8100, side: -1, off: 30 },
      { kind: 'vineyard', d: 8500, side: -1, off: 42 },
      { kind: 'castle', d: 8950, side: -1, off: 60 },
      { kind: 'farm', d: 9350, side: -1, off: 44 },
      { kind: 'orchard', d: 10_170, side: -1, off: 44 },
      { kind: 'cafe', d: 10_450, side: -1, off: 28 },
      { kind: 'vineyard', d: 10_850, side: -1, off: 42 },
    ],
    avenues: [[1150, 1350]],
    lanterns: false,
    balloons: [{ d: 4300, l: -260, up: 185 }, { d: 9500, l: 260, up: 185 }],
    flocks: 3,
    // the zigzag, the clifftop and the falls; the beach; and the town, on past the start line
    sights: [
      [LAKE_AT.foot, LAKE_AT.falls + 120],
      [LAKE_AT.beach - 240, LAKE_AT.beach + 240],
      [11_250, LAKE_LINE.lengthM + 1000],
    ],
  },
};

export interface Placed {
  kind: LandmarkKind;
  x: number;
  z: number;
  /** lowest ground under it */
  y: number;
  /** turn about the vertical so its front (local +z) faces the road */
  rot: number;
  /** ground it keeps to itself (m) */
  r: number;
  /** the distance along the loop it stands beside */
  d: number;
  seed: number;
  /** a pond's radius and water level */
  size?: number;
  level?: number;
}

/** room between a landmark and the road's edge (m) */
export const ROAD_CLEAR_M = 10;
/** room between a landmark and a railway's track (m) */
export const RAIL_CLEAR_M = 9;
/** and the middle of a bridge over it, so the bridge can be seen (m) */
const BRIDGE_CLEAR_M = 34;
/** room between a landmark and a river's edge (m) */
export const RIVER_CLEAR_M = 7;
/** trees leave this much of the roadside open before a landmark, so it's seen coming (m) */
const SIGHT_M = 70;
/** stay this far inside the modelled ground, before it flattens into the plain (m) */
const EDGE_M = 700;

const footprint = (s: LandmarkSpec) => (s.kind === 'pond' ? (s.size ?? 30) + POND_BANK_M : RADIUS[s.kind]);

/** Place one route's landmarks on its terrain. Any that cannot fit are left out. */
export function planLandmarks(route: Route, terrain: Terrain, specs = SCENERY[route.id].points): Placed[] {
  const out: Placed[] = [];
  const at = (d: number, l: number) => {
    const p = routeAt(route, d);
    return { x: p.x - p.dz * l, z: p.z + p.dx * l };
  };
  specs.forEach((s, i) => {
    const r = footprint(s);
    const pond = s.kind === 'pond';
    const offs = [0, 15, 30, 45, 65, 90];
    const shifts = [0, 30, -30, 60, -60, 100, -100];
    let best: { x: number; z: number; d: number; y: number; cost: number } | null = null;
    search: for (const shift of shifts)
      for (const extra of offs) {
        const d = s.d + shift;
        const { x, z } = at(d, s.side * (s.off + extra));
        if (Math.min(x - terrain.minX, terrain.maxX - x, z - terrain.minZ, terrain.maxZ - z) < EDGE_M + r) continue;
        if (!terrain.clearOfRoad(x, z, r + (pond ? POND_ROAD_CLEAR_M : ROAD_CLEAR_M))) continue;
        if ((terrain.rail?.nearest(x, z)?.dist ?? Infinity) < r + RAIL_CLEAR_M) continue;
        if ((terrain.water(x, z)?.edge ?? Infinity) < r + RIVER_CLEAR_M) continue;
        if (terrain.river && terrain.river.bridgeDist(x, z) < r + BRIDGE_CLEAR_M) continue;
        if (terrain.ember?.isKept(x, z, r) || terrain.ember?.isZigzag(x, z, r)) continue;
        if (out.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 6)) continue;
        // the lowest ground under it; a pond's water sits at the middle height round its rim, for the least digging
        const ring: number[] = [];
        for (const k of pond ? [1, 1.4] : [0.4, 0.8])
          for (let a = 0; a < 16; a++) {
            const rr = (pond ? s.size! : r) * k;
            ring.push(terrain.heightAt(x + Math.cos((a / 16) * Math.PI * 2) * rr, z + Math.sin((a / 16) * Math.PI * 2) * rr));
          }
        ring.sort((a, b) => a - b);
        const y = pond ? ring[ring.length >> 1] : Math.min(terrain.heightAt(x, z), ring[0]);
        // the first spot that fits will do, but a pond looks for the flattest ground nearby, so its banks stay gentle
        const cost = pond ? ring[ring.length - 1] - ring[0] + (Math.abs(shift) + extra) * 0.02 : 0;
        if (!best || cost < best.cost) best = { x, z, d, y, cost };
        if (!pond) break search;
      }
    if (!best) return;
    const { x, z, d, y } = best;
    const face = routeAt(route, d - 80);
    out.push({
      kind: s.kind,
      x,
      z,
      y,
      // face a little back down the road, towards riders coming up to it
      rot: Math.atan2(face.x - x, face.z - z),
      r,
      d,
      seed: 1000 + i * 7919,
      ...(pond ? { size: s.size, level: y } : {}),
    });
  });
  return out;
}

/** Where a route's hot-air balloons float, before the wind moves them about. */
export function planBalloons(route: Route) {
  return SCENERY[route.id].balloons.map(({ d, l, up }) => {
    const p = routeAt(route, d);
    return { x: p.x - p.dz * l, y: p.y + up, z: p.z + p.dx * l };
  });
}

/** a poplar's branches reach this far (m) */
export const POPLAR_R = 1.3;

/** Where the poplars of a route's avenues stand, on both sides of the road by turns: how far along it, and how far to the side. */
export function avenueSpots(route: Route): { d: number; l: number }[] {
  const out: { d: number; l: number }[] = [];
  for (const [a, b] of SCENERY[route.id].avenues) for (let d = a; d <= b; d += 12) out.push({ d, l: -9 }, { d: d + 6, l: 9 });
  return out;
}

/** Is (x, z) inside a landmark's ground, give or take `margin`? (Trees and rocks keep out.) */
export function blocked(plan: Placed[], x: number, z: number, margin = 0) {
  return plan.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + margin) ** 2);
}

/**
 * Would a tree `l` metres to the side of the road at distance d stand between the road and a landmark, hiding it from
 * riders coming up to it?
 */
export function hidesLandmark(route: Route, plan: Placed[], d: number, l: number) {
  return plan.some((p) => {
    const ahead = lapPos(route, p.d - d);
    if (ahead > p.r + SIGHT_M && ahead < route.lengthM - p.r) return false;
    const at = routeAt(route, p.d);
    const off = (p.z - at.z) * at.dx - (p.x - at.x) * at.dz;
    return Math.sign(off) === Math.sign(l) && Math.abs(l) < Math.abs(off) + p.r;
  });
}

/** Stretches of road with cheering crowds and bunting: the start line, each climb's summit and each sprint's finish. */
export function crowdZones(route: Route): [number, number][] {
  return [
    [-45, 30] as [number, number],
    ...KIND_ORDER.flatMap((kind) => {
      const { beforeM, afterM } = SEGMENT_KINDS[kind].crowd;
      return segmentsOf(route, kind).map((s) => [s.endM - beforeM, s.endM + afterM] as [number, number]);
    }),
  ];
}
