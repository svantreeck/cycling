/**
 * Where each route's landmarks stand: farms, windmills, villages, ponds, fields of animals and flowers, cafés and the
 * rest (landmarks.ts builds them). Each loop has something new to look at every couple of hundred meters.
 *
 * Each route lists its landmarks by distance along the loop, side of the road and distance from it. The plan nudges
 * each one outwards or along the road until it fits: clear of every stretch of road (a loop can pass close by on
 * another side) and of the landmarks already placed. No three.js here, so the placement can be tested.
 */
import { BENDS, EMBER_AT, KM_BOARDS } from '../game/emberLoop';
import { LAKE_AT, LAKE_LINE } from '../game/lakeLoop';
import { LAND_DEFS, lapPos, routeAt, segmentsOf, type Route, type LandId } from '../game/routes';
import { KIND_ORDER, SEGMENT_KINDS } from '../game/segments';
import { PARK } from './lake/land';
import { inStation } from './rail';
import type { Terrain } from './terrain';

export type LandmarkKind =
  | 'farm'
  | 'windmill'
  | 'village'
  | 'pond'
  | 'turbine'
  | 'castle'
  | 'snowmobiles'
  | 'stones'
  | 'boulders'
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
  | 'sawmill'
  | 'waterpark';

export interface LandmarkSpec {
  kind: LandmarkKind;
  /** distance along the loop it stands beside */
  d: number;
  /** +1 right of the road, -1 left */
  side: 1 | -1;
  /** how far from the road center (m) */
  off: number;
  /** a pond's radius (m) */
  size?: number;
  /** its front is square to the road, like those of the hotels next to it */
  square?: boolean;
}

/**
 * How much ground each kind needs around its center (m): nothing else stands inside it, trees included. Buildings are
 * drawn larger than life (landmarks.ts SCALE), which these allow for.
 */
const RADIUS: Record<LandmarkKind, number> = {
  farm: 36,
  windmill: 9,
  village: 36,
  pond: 0,
  turbine: 12,
  castle: 24,
  snowmobiles: 31,
  stones: 13,
  boulders: 7,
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
  waterpark: 28,
};
/** the bank around a pond's water, where the ground eases back to its own height */
export const POND_BANK_M = 30;
/**
 * A pond's bank raises or lowers the ground, so it stays further from the road than the coarsest terrain mesh spacing:
 * no triangle reaching over the road can have a corner on it.
 */
const POND_ROAD_CLEAR_M = 30;

/** ponds left by a glacier lie at least this far below the road beside them (m) */
const KETTLE_M = 2;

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

export const SCENERY: Record<LandId, RouteScenery> = {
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
      { kind: 'abbey', d: 4450, side: -1, off: 34 },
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
  // a glacier's leavings: ponds in the hollows where its ice melted, and boulders it carried here from far off. Sheep,
  // standing stones, a ruined castle and abbey, wind turbines on the ridges, and an observatory at the top of Stargazer
  // Hill and of Thornback Rise. The ponds are across the road from the railway
  rolling: {
    points: [
      { kind: 'cafe', d: 300, side: -1, off: 26 },
      { kind: 'pond', d: 620, side: -1, off: 92, size: 28 },
      { kind: 'village', d: 900, side: 1, off: 48 },
      { kind: 'vineyard', d: 1250, side: -1, off: 42 },
      { kind: 'boulders', d: 1420, side: -1, off: 18 },
      { kind: 'sheep', d: 1700, side: -1, off: 44 },
      { kind: 'cows', d: 2050, side: 1, off: 42 },
      { kind: 'pond', d: 2060, side: -1, off: 84, size: 22 },
      ...turbines([2400, 2520, 2640], -1, 190),
      { kind: 'pond', d: 2710, side: -1, off: 80, size: 18 },
      { kind: 'orchard', d: 2900, side: 1, off: 40 },
      { kind: 'chapel', d: 4260, side: 1, off: 26 },
      { kind: 'pond', d: 3930, side: 1, off: 86, size: 24 },
      { kind: 'boulders', d: 3830, side: 1, off: 18 },
      { kind: 'abbey', d: 4600, side: -1, off: 34 },
      { kind: 'castle', d: 5000, side: -1, off: 120 },
      { kind: 'pond', d: 5300, side: 1, off: 92, size: 30 },
      { kind: 'flowers', d: 5700, side: 1, off: 40 },
      { kind: 'windmill', d: 6300, side: 1, off: 24 },
      { kind: 'vineyard', d: 6850, side: -1, off: 42 },
      { kind: 'stones', d: 7120, side: -1, off: 30 },
      { kind: 'pond', d: 7380, side: -1, off: 84, size: 22 },
      { kind: 'cows', d: 7600, side: 1, off: 42 },
      { kind: 'pond', d: 8050, side: -1, off: 90, size: 28 },
      { kind: 'boulders', d: 7960, side: -1, off: 18 },
      { kind: 'stones', d: 8400, side: -1, off: 30 },
      ...turbines([9000, 9120, 9240, 9360], 1, 190),
      { kind: 'observatory', d: 9110, side: -1, off: 28 },
      { kind: 'pond', d: 9490, side: -1, off: 80, size: 18 },
      { kind: 'sheep', d: 9800, side: -1, off: 44 },
      { kind: 'village', d: 10_450, side: -1, off: 48 },
      { kind: 'pond', d: 10_420, side: 1, off: 90, size: 28 },
      { kind: 'farm', d: 11_000, side: 1, off: 42 },
      { kind: 'boulders', d: 11_260, side: 1, off: 18 },
      { kind: 'pond', d: 11_540, side: -1, off: 84, size: 22 },
      ...turbines([11_820, 11_940], -1, 190),
      { kind: 'sheep', d: 12_050, side: 1, off: 44 },
      { kind: 'pond', d: 12_210, side: -1, off: 90, size: 28 },
      { kind: 'abbey', d: 12_500, side: 1, off: 34 },
      { kind: 'pond', d: 12_820, side: 1, off: 84, size: 22 },
      { kind: 'boulders', d: 12_930, side: 1, off: 18 },
      { kind: 'pond', d: 13_540, side: -1, off: 84, size: 24 },
      { kind: 'observatory', d: 14_000, side: -1, off: 28 },
      { kind: 'cows', d: 14_650, side: -1, off: 42 },
      // between those, placed after them so they keep their spots
      { kind: 'orchard', d: 600, side: 1, off: 40 },
      { kind: 'windmill', d: 1500, side: 1, off: 24 },
      { kind: 'flowers', d: 1830, side: 1, off: 40 },
      { kind: 'horses', d: 2420, side: 1, off: 38 },
      { kind: 'boulders', d: 2560, side: -1, off: 18 },
      { kind: 'vineyard', d: 3080, side: -1, off: 42 },
      { kind: 'farm', d: 3300, side: 1, off: 42 },
      { kind: 'sheep', d: 3560, side: -1, off: 44 },
      { kind: 'horses', d: 4330, side: -1, off: 38 },
      { kind: 'windmill', d: 4480, side: 1, off: 24 },
      { kind: 'village', d: 4850, side: 1, off: 48 },
      { kind: 'farm', d: 5520, side: -1, off: 42 },
      { kind: 'boulders', d: 5480, side: 1, off: 18 },
      { kind: 'chapel', d: 6020, side: 1, off: 26 },
      { kind: 'orchard', d: 6200, side: -1, off: 40 },
      { kind: 'cows', d: 6600, side: 1, off: 42 },
      { kind: 'cafe', d: 7550, side: -1, off: 26 },
      { kind: 'horses', d: 7750, side: -1, off: 38 },
      { kind: 'orchard', d: 8650, side: 1, off: 40 },
      { kind: 'boulders', d: 8770, side: -1, off: 18 },
      { kind: 'cows', d: 9280, side: -1, off: 42 },
      { kind: 'campsite', d: 9750, side: 1, off: 32 },
      { kind: 'windmill', d: 10_120, side: -1, off: 24 },
      { kind: 'flowers', d: 10_700, side: 1, off: 40 },
      { kind: 'abbey', d: 10_900, side: -1, off: 34 },
      { kind: 'chapel', d: 11_500, side: 1, off: 26 },
      { kind: 'stones', d: 11_800, side: 1, off: 30 },
      { kind: 'farm', d: 12_480, side: -1, off: 42 },
      { kind: 'horses', d: 12_750, side: -1, off: 38 },
      { kind: 'flowers', d: 13_200, side: -1, off: 40 },
      { kind: 'vineyard', d: 13_350, side: 1, off: 42 },
      { kind: 'boulders', d: 13_800, side: 1, off: 18 },
      { kind: 'orchard', d: 14_150, side: 1, off: 40 },
      { kind: 'sheep', d: 14_320, side: -1, off: 44 },
      { kind: 'boulders', d: 14_560, side: 1, off: 18 },
      { kind: 'horses', d: 14_800, side: 1, off: 38 },
      { kind: 'farm', d: 14_940, side: -1, off: 42 },
    ],
    avenues: [
      [5600, 5900],
      [14_470, 14_770],
    ],
    lanterns: false,
    balloons: [{ d: 3000, l: -260, up: 180 }, { d: 11_200, l: 260, up: 170 }],
    flocks: 3,
  },
  // forest highlands: cabins, campsites, sawmills, deer and fire lookouts in the woods, a chapel and a shop that lets
  // snowmobiles above them, and lanterns up Emberpeak. The switchbacks, the gorge and the ski village have scenery of
  // their own (ember/scene.ts)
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
      { kind: 'snowmobiles', d: 10_050, side: -1, off: 44 },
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
      { kind: 'orchard', d: 8830, side: -1, off: 44 },
      { kind: 'orchard', d: 9170, side: -1, off: 42 },
      { kind: 'farm', d: 9350, side: -1, off: 44 },
      { kind: 'orchard', d: 10_170, side: -1, off: 44 },
      { kind: 'cafe', d: 10_450, side: -1, off: 28 },
      { kind: 'vineyard', d: 10_850, side: -1, off: 42 },
      // out of order, so that those after it keep their dice
      { kind: 'waterpark', d: LAKE_AT.beach + PARK.along, side: -1, off: PARK.out, square: true },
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
  // nearly all it has is its own (jade/scene.ts): only ponds and boulders besides
  jade: {
    points: [
      { kind: 'boulders', d: 760, side: -1, off: 18 },
      { kind: 'pond', d: 1960, side: 1, off: 92, size: 26 },
      { kind: 'boulders', d: 2560, side: 1, off: 18 },
      { kind: 'boulders', d: 3960, side: -1, off: 18 },
      { kind: 'boulders', d: 4760, side: 1, off: 18 },
      { kind: 'boulders', d: 8060, side: -1, off: 18 },
    ],
    avenues: [],
    lanterns: false,
    balloons: [],
    flocks: 3,
    sights: [[0, LAND_DEFS.jade.lengthM]],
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
  /** the hillside is leveled for it, at `y` */
  terrace?: boolean;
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
/**
 * What stands this near the road is meant to be seen from it. It gets a terrace where the lowest ground under it is
 * further below the road than this, or, for a building, where the ground rises more than this under it: it stands on the
 * lowest, so the hill would bury the rest (m)
 */
const NEAR_ROAD_M = 75;
const TOO_LOW_M = 2.5;
const TOO_STEEP_M = 1.8;
/** the terrace is as high as the ground in its middle, but no further below the road or above it than this, and this much wider than what's on it (m) */
const TERRACE_FROM_ROAD_M = [-1, 0.4];
const TERRACE_ROUND_M = 6;
const BUILT: LandmarkKind[] = ['farm', 'windmill', 'village', 'castle', 'snowmobiles', 'lookout', 'cabins', 'cafe', 'chapel', 'abbey', 'observatory', 'campsite', 'sawmill', 'stones'];
/** nothing of its own: the short roads between the world's lands */
const BARE: RouteScenery = { points: [], avenues: [], lanterns: false, balloons: [], flocks: 1 };
/** What stands along a route. */
export const sceneryOf = (route: Route): RouteScenery => (route.link ? BARE : SCENERY[route.land]);

/** stay this far inside the modeled ground, before it flattens into the plain (m) */
const EDGE_M = 700;

const footprint = (s: LandmarkSpec) => (s.kind === 'pond' ? (s.size ?? 30) + POND_BANK_M : RADIUS[s.kind]);

/** Place one route's landmarks on its terrain, clear of any `others` already there. Those that cannot fit are left out. */
export function planLandmarks(route: Route, terrain: Terrain, specs = sceneryOf(route).points, others: Placed[] = []): Placed[] {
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
    let best: { x: number; z: number; d: number; y: number; rise: number; cost: number } | null = null;
    search: for (const shift of shifts)
      for (const extra of offs) {
        const d = s.d + shift;
        const { x, z } = at(d, s.side * (s.off + extra));
        if (Math.min(x - terrain.minX, terrain.maxX - x, z - terrain.minZ, terrain.maxZ - z) < EDGE_M + r) continue;
        if (!terrain.clearOfRoad(x, z, r + (pond ? POND_ROAD_CLEAR_M : ROAD_CLEAR_M))) continue;
        if (terrain.rail && ((terrain.rail.nearest(x, z)?.dist ?? Infinity) < r + RAIL_CLEAR_M || inStation(terrain.rail, x, z, r))) continue;
        if ((terrain.water(x, z)?.edge ?? Infinity) < r + RIVER_CLEAR_M) continue;
        if (terrain.river && terrain.river.bridgeDist(x, z) < r + BRIDGE_CLEAR_M) continue;
        if (terrain.ember?.isKept(x, z, r) || terrain.ember?.isZigzag(x, z, r) || terrain.taken(x, z, r)) continue;
        if ([...out, ...others].some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 6)) continue;
        // the lowest ground under it; a pond's water sits at the middle height round its rim, for the least digging
        const ring: number[] = [];
        for (const k of pond ? [1, 1.4] : [0.4, 0.8])
          for (let a = 0; a < 16; a++) {
            const rr = (pond ? s.size! : r) * k;
            ring.push(terrain.heightAt(x + Math.cos((a / 16) * Math.PI * 2) * rr, z + Math.sin((a / 16) * Math.PI * 2) * rr));
          }
        ring.sort((a, b) => a - b);
        let y = pond ? ring[ring.length >> 1] : Math.min(terrain.heightAt(x, z), ring[0]);
        // where a glacier's ice melted they lie in hollows, below the road, so you look down on to the water
        if (pond && terrain.moraine) y = Math.min(y, routeAt(route, d).y - KETTLE_M);
        // the first spot that fits will do, but a pond looks for the flattest ground nearby, so its banks stay gentle; a
        // glacier's has its own hollow, and stays near enough to the road to be seen from it
        const cost = pond ? ring[ring.length - 1] - ring[0] + Math.abs(shift) * 0.02 + extra * (terrain.moraine ? 1 : 0.02) : 0;
        if (!best || cost < best.cost) best = { x, z, d, y, rise: ring[ring.length - 1] - ring[0], cost };
        if (!pond) break search;
      }
    if (!best) return;
    const { x, z, d } = best;
    const road = routeAt(route, d);
    const terrace = !pond && Math.hypot(x - road.x, z - road.z) < NEAR_ROAD_M && (road.y - best.y > TOO_LOW_M || (BUILT.includes(s.kind) && best.rise > TOO_STEEP_M));
    const [low, high] = TERRACE_FROM_ROAD_M.map((up) => road.y + up);
    const y = terrace ? Math.min(high, Math.max(low, terrain.heightAt(x, z))) : best.y;
    const face = s.square ? road : routeAt(route, d - 80);
    out.push({
      kind: s.kind,
      x,
      z,
      y,
      // most face a little back down the road, toward riders coming up to it
      rot: Math.atan2(face.x - x, face.z - z),
      r,
      d,
      seed: 1000 + i * 7919,
      ...(pond ? { size: s.size, level: y } : {}),
      ...(terrace ? { terrace } : {}),
    });
  });
  return out;
}

/** Shape the ground for the landmarks: hollows for the ponds, and terraces on the hillsides. */
export function makeRoom(terrain: Terrain, plan: Placed[]) {
  for (const { kind, x, z, y, r, size, level, terrace } of plan) {
    if (kind === 'pond') terrain.addBasin({ x, z, r: size!, level: level!, bank: POND_BANK_M, open: !!terrain.moraine });
    if (terrace) terrain.addTerrace({ x, z, r: r + TERRACE_ROUND_M, y });
  }
}

/** Where a route's hot-air balloons float, before the wind moves them about. */
export function planBalloons(route: Route) {
  return sceneryOf(route).balloons.map(({ d, l, up }) => {
    const p = routeAt(route, d);
    return { x: p.x - p.dz * l, y: p.y + up, z: p.z + p.dx * l };
  });
}

/** a poplar's branches reach this far (m) */
export const POPLAR_R = 1.3;

/** Where the poplars of a route's avenues stand, on both sides of the road by turns: how far along it, and how far to the side. */
export function avenueSpots(route: Route): { d: number; l: number }[] {
  const out: { d: number; l: number }[] = [];
  for (const [a, b] of sceneryOf(route).avenues) for (let d = a; d <= b; d += 12) out.push({ d, l: -9 }, { d: d + 6, l: 9 });
  return out;
}

/** The rows those poplars make, as places this far apart (m): other trees keep off them, between the poplars too. */
export const ROW_STEP_M = 3;
export function avenueRows(route: Route): { d: number; l: number }[] {
  const out: { d: number; l: number }[] = [];
  for (const [a, b] of sceneryOf(route).avenues) for (let d = a; d <= b + 6; d += ROW_STEP_M) out.push({ d, l: -9 }, { d, l: 9 });
  return out;
}

/** Is (x, z) inside a landmark's ground, give or take `margin`? (Trees and rocks keep out.) */
export function blocked(plan: readonly Placed[], x: number, z: number, margin = 0) {
  return plan.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + margin) ** 2);
}

/**
 * Would a tree `l` meters to the side of the road at distance d stand between the road and a landmark, hiding it from
 * riders coming up to it?
 */
export function hidesLandmark(route: Route, plan: Placed[], d: number, l: number) {
  return plan.some((p) => {
    const ahead = lapPos(route, p.d - d);
    if (ahead > p.r + SIGHT_M && ahead < route.lengthM - p.r) return false;
    if (ahead < -p.r) return false;
    const at = routeAt(route, p.d);
    const off = (p.z - at.z) * at.dx - (p.x - at.x) * at.dz;
    return Math.sign(off) === Math.sign(l) && Math.abs(l) < Math.abs(off) + p.r;
  });
}

/** Is d between a and b along a route? On a loop b may be past the start line, and a before it. */
export const within = (route: Route, d: number, a: number, b: number) => {
  const at = lapPos(route, d - a);
  return at >= 0 && at < b - a;
};

/** Stretches of road with cheering crowds and bunting: the start line, each climb's summit and each sprint's finish. */
export function crowdZones(route: Route): [number, number][] {
  return [
    // an open road has no start line
    ...(route.open ? [] : [[-45, 30] as [number, number]]),
    ...KIND_ORDER.flatMap((kind) => {
      const { beforeM, afterM } = SEGMENT_KINDS[kind].crowd;
      return segmentsOf(route, kind).map((s) => [s.endM - beforeM, s.endM + afterM] as [number, number]);
    }),
  ];
}
