/**
 * Willow Valley's river: out of a lake above the road, along beside it for nearly half the lap and into a second lake,
 * going under the road at three bridges on the way.
 *
 * No three.js here: the map on the ride screen draws it too, and the placement can be tested. terrain.ts digs its
 * channel, riverScene.ts builds the water, the bridges and what grows on the banks.
 */
import { perRoute, routeAt, type LandId, type Route } from '../game/routes';
import { worldRoads } from '../game/world/roads';
import { roadOn } from '../game/world/trip';
import { SidePath, sideOf } from './sidePath';

/** what carries the road over: a low timber bridge, or stone arches */
export type BridgeKind = 'timber' | 'stone' | 'red';
/** how far apart the piers of a stone one are, or as near to that as fits; and where the boats go through (m) */
export const ARCH_M = 11.5;
const BOAT_ARCH_M = 18;

interface LakeDef {
  /** where it lies, by distance along the loop, how far from the road, and its size (m) */
  d: number;
  off: number;
  r: number;
}

interface RiverDef {
  /** it runs from the middle of the first lake to the middle of the second, or out into a much bigger one that isn't its own */
  lakes: [LakeDef] | [LakeDef, LakeDef];
  /** how: leaving the road from here on, it's this far to the side of it at the end (m) */
  mouth?: { fromD: number; toD: number; off: number };
  /** the height of the water in each (m) */
  levels: [number, number];
  crossings: number[];
  bridges: BridgeKind[];
  /** the side it starts on: +1 right of the road, -1 left */
  side: 1 | -1;
}

const RIVERS: Partial<Record<LandId, RiverDef>> = {
  valley: {
    lakes: [
      { d: 2480, off: 118, r: 60 },
      { d: 7030, off: 112, r: 58 },
    ],
    levels: [39, 36.8],
    crossings: [3420, 4230, 5930],
    bridges: ['timber', 'stone', 'stone'],
    side: -1,
  },
};

/**
 * The world's (game/world/roads.ts): along the valley, then beside the road out of it, and under the lake's road into the
 * lake. It keeps left of the road until the mountain's has come in from the right.
 */
const WORLD_RIVER: RiverDef = {
  lakes: [{ d: 2480, off: 118, r: 60 }],
  mouth: { fromD: 6900, toD: 7082, off: 200 },
  levels: [197.7, 195.2],
  crossings: [4300, 5100, 5930],
  bridges: ['timber', 'stone', 'timber', 'stone'],
  side: -1,
};
/** it goes under the lake's road between these (m along that) */
const LAKE_ROAD_M = [8250, 8500];

/** how far the middle of the river keeps from the road (m): close enough to see the water */
const RIVER_OFF_M = 35;
/** where the road is high above the water it runs further out, for the bank to have room: this much per meter over DROP_M */
const OUT_PER_M = 4.2;
const DROP_M = 2.5;
/** it swings under the road over this distance (m) */
const SWING_M = 125;
/** and out to each lake over this one (m) */
const LAKE_SWING_M = 280;

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** the smaller of two, rounded off where they meet over about k */
export const softMin = (a: number, b: number, k: number) => {
  const h = Math.max(0, k - Math.abs(a - b)) / k;
  return Math.min(a, b) - (h * h * k) / 4;
};

export interface Lake {
  x: number;
  z: number;
  r: number;
  level: number;
}

export interface Water {
  /** how far from the water's edge: negative in the water (m) */
  edge: number;
  /** the height of the water there */
  level: number;
  /** does it run down a slope, so that it's higher a few steps on? */
  steep?: boolean;
}

/** How far from a lake's shore, which has bays in it: negative in the water (m). */
export function offLake(l: { x: number; z: number; r: number }, x: number, z: number) {
  const [dx, dz] = [x - l.x, z - l.z];
  const a = Math.atan2(dz, dx);
  return Math.hypot(dx, dz) - l.r * (1 + 0.09 * Math.sin(a * 2 + l.r) + 0.06 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 5));
}

export class River extends SidePath {
  readonly lakes: Lake[];
  /** where it goes under the road, by distance along the road (d) and the river (s) */
  readonly crossings: { d: number; s: number; x: number; z: number; kind: BridgeKind; /** which way it flows there */ flow: { dx: number; dz: number }; archM?: number; /** the road it's under there, if that's not its own route */ on?: Route }[];

  constructor(
    route: Route,
    private def: RiverDef,
    /** another road it goes under on the way to its mouth */
    last?: Route,
  ) {
    const [a] = def.lakes;
    const { mouth } = def;
    const b = def.lakes[1] ?? { d: mouth!.toD, off: mouth!.off, r: 0 };
    const swing = mouth ? mouth.toD - mouth.fromD : LAKE_SWING_M;
    const level = (d: number) => {
      // the lakes are flat: all the fall is between them
      const t = Math.min(1, Math.max(0, (d - a.d - LAKE_SWING_M / 2) / (b.d - a.d - LAKE_SWING_M)));
      return def.levels[0] + (def.levels[1] - def.levels[0]) * t;
    };
    const lateral = (d: number) => {
      let road = 0;
      for (let i = -10; i <= 10; i++) road += routeAt(route, d + i * 14).y / 21;
      const off = RIVER_OFF_M + OUT_PER_M * Math.max(0, road - level(d) - DROP_M);
      // straight under the bridges, winding a little elsewhere
      const calm = Math.min(...def.crossings.map((c) => smooth((Math.abs(d - c) - 60) / 120)));
      const wind = calm * (5 * Math.sin(d / 88) + 2.5 * Math.sin(d / 37 + 1));
      const [toA, toB] = [1 - smooth((d - a.d) / LAKE_SWING_M), 1 - smooth((b.d - d) / swing)];
      return sideOf(def, d, SWING_M) * (off + (a.off - off) * toA + (b.off - off) * toB + wind * (1 - toA) * (1 - toB));
    };
    super(route, { fromD: a.d, toD: b.d, lateral, height: level });
    this.crossings = def.crossings.map((d, i) => {
      const { x, z } = routeAt(route, d);
      const s = this.sAt(d);
      return { d, s, x, z, kind: def.bridges[i], flow: this.at(s) };
    });
    const under = last && this.under(last);
    if (under) this.crossings.push({ ...under, flow: this.at(under.s), on: last, kind: def.bridges[def.crossings.length], archM: BOAT_ARCH_M });
    this.lakes = def.lakes.map((_, i) => (i ? this.lengthM : 0)).map((s, i) => {
      const { x, z } = this.at(s);
      return { x, z, r: def.lakes[i].r, level: def.levels[i] };
    });
  }

  /** Where it goes under another road. */
  private under(road: Route) {
    let best = { off: Infinity, d: 0, s: 0, x: 0, z: 0 };
    for (let d = LAKE_ROAD_M[0]; d < LAKE_ROAD_M[1]; d += 1) {
      const { x, z } = routeAt(road, d);
      const near = this.nearest(x, z);
      if (near && near.dist < best.off) best = { off: near.dist, d, s: near.s, x, z };
    }
    return best;
  }

  /** which side of the road it's on beside distance d: 1 right, -1 left, in between while it goes under */
  sideAt(d: number, swingM = SWING_M) {
    return sideOf(this.def, d, swingM);
  }

  /** half its width `s` meters along it (m) */
  half(s: number) {
    return 12.4 + 1.6 * Math.sin(s / 71) + 0.8 * Math.sin(s / 29);
  }

  /** The nearest water: null far from any. */
  water(x: number, z: number): Water | null {
    const near = this.nearest(x, z);
    if (!near) return null;
    let edge = near.dist - this.half(near.s);
    for (const l of this.lakes) edge = softMin(edge, offLake(l, x, z), 16);
    return { edge, level: near.y };
  }

  /** How far from the road the middle of the river is, where it's nearest to this spot. */
  offRoad(x: number, z: number, road: { nearest: (x: number, z: number) => { dist: number } }) {
    const p = this.at(this.nearest(x, z)?.s ?? 0);
    return road.nearest(p.x, p.z).dist;
  }

  /** How far this spot is from the middle of the nearest bridge. */
  bridgeDist(x: number, z: number) {
    return Math.min(...this.crossings.map((c) => Math.hypot(c.x - x, c.z - z)));
  }
}

/** The route's river, if it has one. */
export const riverFor = perRoute((route) => {
  if (route.link || !RIVERS[route.land]) return null;
  if (route.id !== 'world') return new River(route, RIVERS[route.land]!);
  // round the valley as far as the way out of it, and along that
  return new River(roadOn({ road: 'valley', d: 0, round: 'valley' }, [0]), WORLD_RIVER, worldRoads().roads.lake.route);
});
