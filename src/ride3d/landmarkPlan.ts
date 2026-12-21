/**
 * Where each route's landmarks stand: farms, windmills, villages, ponds, fields of animals and flowers, cafés and the
 * rest (landmarks.ts builds them). Each loop has something new to look at every few hundred metres.
 *
 * Each route lists its landmarks by distance along the loop, side of the road and distance from it. The plan nudges
 * each one outwards or along the road until it fits: clear of every stretch of road (a loop can pass close by on
 * another side) and of the landmarks already placed. No three.js here, so the placement can be tested.
 */
import { routeAt, segmentsOf, type Route, type RouteId } from '../game/routes';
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
  balloons: number;
  flocks: number;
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
      { kind: 'pond', d: 2700, side: -1, off: 100, size: 45 },
      { kind: 'horses', d: 3150, side: 1, off: 38 },
      { kind: 'village', d: 3700, side: -1, off: 48 },
      { kind: 'chapel', d: 4150, side: 1, off: 26 },
      { kind: 'windmill', d: 4500, side: 1, off: 26 },
      { kind: 'windmill', d: 4640, side: 1, off: 60 },
      { kind: 'flowers', d: 5000, side: -1, off: 40 },
      { kind: 'farm', d: 5500, side: -1, off: 42 },
      { kind: 'orchard', d: 5950, side: 1, off: 40 },
      { kind: 'pond', d: 6400, side: -1, off: 92, size: 38 },
      { kind: 'cows', d: 6700, side: 1, off: 42 },
      { kind: 'sheep', d: 7050, side: -1, off: 44 },
      { kind: 'windmill', d: 7400, side: 1, off: 24 },
      { kind: 'cafe', d: 7750, side: -1, off: 26 },
      { kind: 'village', d: 8200, side: 1, off: 48 },
      { kind: 'horses', d: 8650, side: -1, off: 38 },
      { kind: 'flowers', d: 8950, side: 1, off: 40 },
      { kind: 'pond', d: 9300, side: -1, off: 115, size: 60 },
      { kind: 'chapel', d: 9700, side: 1, off: 26 },
    ],
    avenues: [
      [1950, 2350],
      [8800, 9100],
    ],
    lanterns: false,
    balloons: 6,
    flocks: 3,
  },
  // chalk downs: sheep, standing stones, a ruined castle and abbey, vineyards, wind turbines on the ridges and an
  // observatory near the top of Thornback Hill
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
      { kind: 'observatory', d: 8500, side: -1, off: 28 },
      ...turbines([9000, 9120, 9240, 9360], 1, 190),
      { kind: 'flowers', d: 9400, side: -1, off: 40 },
      { kind: 'sheep', d: 9800, side: -1, off: 44 },
      { kind: 'chapel', d: 10_150, side: 1, off: 26 },
      { kind: 'village', d: 10_500, side: -1, off: 48 },
      { kind: 'farm', d: 11_000, side: 1, off: 42 },
      { kind: 'vineyard', d: 11_450, side: -1, off: 42 },
      { kind: 'sheep', d: 12_100, side: 1, off: 44 },
      { kind: 'observatory', d: 12_450, side: -1, off: 28 },
      { kind: 'abbey', d: 13_000, side: 1, off: 34 },
      { kind: 'windmill', d: 13_600, side: -1, off: 24 },
      { kind: 'orchard', d: 14_000, side: 1, off: 40 },
      { kind: 'cows', d: 14_650, side: -1, off: 42 },
    ],
    avenues: [
      [5600, 5900],
      [14_200, 14_500],
    ],
    lanterns: false,
    balloons: 5,
    flocks: 3,
  },
  // forest highlands: cabins, campsites, sawmills, deer, fire lookouts, lakes, a keep near the summit and lanterns up
  // Emberpeak
  emberwood: {
    points: [
      { kind: 'cafe', d: 350, side: -1, off: 26 },
      { kind: 'cabins', d: 900, side: 1, off: 32 },
      { kind: 'deer', d: 1300, side: -1, off: 38 },
      { kind: 'pond', d: 1700, side: -1, off: 95, size: 42 },
      { kind: 'sawmill', d: 2150, side: 1, off: 34 },
      { kind: 'lookout', d: 2600, side: 1, off: 20 },
      { kind: 'village', d: 3150, side: -1, off: 48 },
      { kind: 'campsite', d: 3750, side: 1, off: 32 },
      { kind: 'cabins', d: 4300, side: 1, off: 32 },
      { kind: 'deer', d: 4900, side: -1, off: 38 },
      { kind: 'lookout', d: 5500, side: -1, off: 20 },
      { kind: 'observatory', d: 6150, side: 1, off: 28 },
      { kind: 'chapel', d: 6550, side: -1, off: 26 },
      { kind: 'castle', d: 7150, side: 1, off: 60 },
      { kind: 'sawmill', d: 7700, side: -1, off: 34 },
      { kind: 'pond', d: 8200, side: -1, off: 105, size: 52 },
      { kind: 'campsite', d: 8700, side: 1, off: 32 },
      { kind: 'cabins', d: 9300, side: 1, off: 32 },
      { kind: 'deer', d: 9800, side: -1, off: 38 },
      { kind: 'stones', d: 10_300, side: -1, off: 30 },
      { kind: 'chapel', d: 10_750, side: 1, off: 26 },
      { kind: 'lookout', d: 11_200, side: 1, off: 20 },
      { kind: 'campsite', d: 11_650, side: -1, off: 32 },
      { kind: 'pond', d: 12_000, side: 1, off: 85, size: 34 },
      { kind: 'deer', d: 12_500, side: -1, off: 38 },
      { kind: 'cabins', d: 13_000, side: -1, off: 32 },
      { kind: 'cafe', d: 13_400, side: 1, off: 26 },
      { kind: 'sawmill', d: 13_850, side: -1, off: 34 },
    ],
    avenues: [],
    lanterns: true,
    balloons: 3,
    flocks: 4,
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

/** Is (x, z) inside a landmark's ground, give or take `margin`? (Trees and rocks keep out.) */
export function blocked(plan: Placed[], x: number, z: number, margin = 0) {
  return plan.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + margin) ** 2);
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
