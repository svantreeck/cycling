/**
 * Hollowbrook's railway: where the line runs, from the edge of Silvermere's town round to its beach. It keeps beside the road,
 * right next to it at the stations, and goes over it three times on a bridge in one of the dips.
 *
 * No three.js here: the map on the ride screen draws the line too, and the placement can be tested. railway.ts builds
 * it, trainRun.ts runs the train.
 */
import { HILLS_M } from '../game/rollers';
import { perRoute, routeAt, type Route } from '../game/routes';
import { HILLS_LINE_M, worldRoads } from '../game/world/roads';
import { SidePath, sideOf, type PathPoint } from './sidePath';

interface StationDef {
  /** beside the middle of the platform */
  d: number;
  name: string;
  /** the line is right next to the road from here to there */
  near: [number, number];
}
interface RailDef {
  /** where its two ends are, by distance along the road, or straight on past the end of that */
  fromD: number;
  toD: number;
  /** where it crosses over the road */
  crossings: number[];
  /** the side it starts on: +1 right of the road, -1 left */
  side: 1 | -1;
  stations: StationDef[];
}

const RAIL: RailDef = {
  fromD: 214,
  toD: HILLS_M + 100,
  crossings: [2660, 5654, 7738],
  side: 1,
  stations: [
    { d: 270, name: 'Silvermere', near: [214, 330] },
    // rides through the hills start at the near end of its platform
    { d: HILLS_LINE_M + 50, name: 'Hollowbrook', near: [HILLS_LINE_M - 30, HILLS_LINE_M + 130] },
    { d: HILLS_M + 44, name: 'Silvermere Beach', near: [HILLS_M - 380, HILLS_M + 100] },
  ],
};

/** how far the line keeps from the road (m): behind the small landmarks and in front of the big ones; and at a station */
export const RAIL_OFF_M = 55;
export const STATION_OFF_M = 24;
/** it takes this long to get from the one to the other (m) */
const NEARER_M = 190;
/** it swings across the road over this distance (m) */
const SWING_M = 240;
/** the rails' height over the road where they cross it (m) */
export const BRIDGE_M = 7.4;
/** the line irons out the road's ups and downs over this distance either way (m) */
const LEVEL_M = 280;
/** and rides a little higher, so the train shows over the ground beside the road (m) */
const LIFT_M = 1.6;
/** at a station it's level for so far either way, this much over the road there, and gets to that over so far (m) */
const PLATFORM_M = 62;
const PLATFORM_LIFT_M = 0.3;
const TO_PLATFORM_M = 170;
/** it climbs to each bridge, and comes back down, over this distance (m) */
const RAMP_M = 340;
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** how far right of the road it is, beside distance d (m) */
function lateral(def: RailDef, d: number) {
  const near = Math.max(...def.stations.map(({ near: [a, b] }) => 1 - smooth(Math.max(a - d, d - b) / NEARER_M)));
  return sideOf(def, d, SWING_M) * (RAIL_OFF_M + (STATION_OFF_M - RAIL_OFF_M) * near);
}

/** the height of its rails there */
function height(route: Route, def: RailDef, d: number) {
  const level = (at: number) => {
    let sum = 0;
    for (let i = -15; i <= 15; i++) sum += routeAt(route, at + (i / 15) * LEVEL_M).y;
    return sum / 31 + LIFT_M;
  };
  let y = level(d);
  for (const c of def.crossings) {
    const near = 1 - Math.abs(d - c) / RAMP_M;
    if (near > 0) y += (routeAt(route, c).y + BRIDGE_M - level(c)) * smooth(near);
  }
  for (const at of def.stations) y += (routeAt(route, at.d).y + PLATFORM_LIFT_M - y) * (1 - smooth((Math.abs(d - at.d) - PLATFORM_M) / TO_PLATFORM_M));
  return y;
}

/** a platform: half its length, its front and back edges from the middle of the track, and its height over the rails (m) */
export const PLATFORM = { half: 36, edge: 2.1, back: 14.4, top: 0.7 };

/** the ground a station takes up, from the middle of the platform, and from the line (m) */
const ROOM_M = 52;
const ROOM_DEEP_M = 24;
/**
 * The way to a platform from the road (railWays.ts), from the middle of it: over the rails by the signal box, or round the
 * end of the line where that's no further off than so much. And the ground it takes up, to each side of its middle (m).
 */
const WAY = { over: 52, round: 69, endBy: 62, half: 2.6 };

export interface StationAt {
  d: number;
  s: number;
  side: 1 | -1;
  name: string;
  /** the end of the line that's right by it: before the platform, past it, or neither */
  end: -1 | 0 | 1;
  /** where the way to it comes over from the road's side of the line: past that end, or on boards over the rails */
  way: number;
}

export class Rail extends SidePath {
  /** where it crosses the road, by distance along the road (d) and the line (s) */
  readonly crossings: { d: number; s: number }[];
  /** the middle of each station's platform, and the side of the line it's on: across it from the road */
  readonly stations: StationAt[];

  constructor(
    route: Route,
    private def: RailDef,
  ) {
    super(route, { fromD: def.fromD, toD: def.toD, lateral: (d) => lateral(def, d), height: (d) => height(route, def, d) });
    this.crossings = def.crossings.map((d) => ({ d, s: this.sAt(d) }));
    this.stations = def.stations.map(({ d, name }) => {
      const s = this.sAt(d);
      const end = s < WAY.endBy ? -1 : this.lengthM - s < WAY.endBy ? 1 : 0;
      return { d, name, s, side: this.sideAt(d) > 0 ? 1 : -1, end, way: s + (end ? end * WAY.round : WAY.over) };
    });
  }

  /** The point `s` meters along the line, which goes straight on past its ends. */
  onward(s: number): PathPoint {
    const p = this.at(s);
    const past = Math.min(0, s) + Math.max(0, s - this.lengthM);
    return past ? { ...p, x: p.x + p.dx * past, z: p.z + p.dz * past } : p;
  }

  /** which side of the road it's on beside distance d: 1 right, -1 left, in between while it swings across */
  sideAt(d: number, swingM = SWING_M) {
    return sideOf(this.def, d, swingM);
  }
}

/** Is this where a station stands, or the way to it from the road, or within `margin` of them? Nothing else goes there. */
export function inStation(rail: Rail, x: number, z: number, margin: number) {
  const near = rail.nearest(x, z);
  if (!near) return false;
  const p = rail.at(near.s);
  const l = (x - p.x) * -p.dz + (z - p.z) * p.dx;
  // past the end of the line it goes straight on
  const s = near.s + (x - p.x) * p.dx + (z - p.z) * p.dz;
  if (Math.abs(l) > ROOM_DEEP_M + margin) return false;
  return rail.stations.some((o) => {
    if (Math.abs(s - o.way) < WAY.half + margin) return true;
    // where the way goes round the end of the line, as far as that
    const at = (s - o.s) * (o.end || 1);
    return l * o.side > 0 && at > -ROOM_M - margin && at < (o.end ? WAY.round : ROOM_M) + margin;
  });
}

/** The road's railway: only the world's through the hills has one. */
export const railFor = perRoute((route) => (route === worldRoads().roads.hills.route ? new Rail(route, RAIL) : null));

/** Where the train's engine is along the line now, for the map; the 3D scene keeps it up to date. */
export const trainNow: { s: number | null } = { s: null };
