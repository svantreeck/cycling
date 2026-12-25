/**
 * Hollowbrook's railway: where the line runs. It keeps beside the road for most of the lap, crossing over it on a
 * bridge in two of the dips and at the foot of a hill, and goes under the last run of hills in a tunnel, coming out again just before the start line.
 *
 * No three.js here: the map on the ride screen draws the line too, and the placement can be tested. railway.ts builds
 * it, trainRun.ts runs the train.
 */
import { lapPos, perRoute, routeAt, type LandId, type Route } from '../game/routes';
import { SidePath, sideOf } from './sidePath';

interface RailDef {
  /** the tunnel mouths, by distance along the loop; the first is before the start line */
  fromD: number;
  toD: number;
  /** where it crosses over the road */
  crossings: number[];
  /** the side it starts on: +1 right of the road, -1 left */
  side: 1 | -1;
  /** where its stations are, and what they're called */
  stations: { d: number; name: string }[];
}

const RAILS: Partial<Record<LandId, RailDef>> = {
  rolling: { fromD: -380, toD: 11_080, crossings: [3330, 6720, 10_130], side: 1, stations: [{ d: 345, name: 'Hollowbrook' }] },
};
/** The world's (game/world/roads.ts): out of the town, along the back of the hills, and down to the beach. */
const WORLD_RAIL: RailDef = {
  fromD: 215,
  toD: 14_640,
  crossings: [3330, 6720, 10_130],
  side: 1,
  stations: [{ d: 520, name: 'Silvermere' }, { d: 5980, name: 'Hollowbrook' }, { d: 14_030, name: 'Silvermere Beach' }],
};

/** how far the line keeps from the road (m): behind the small landmarks and in front of the big ones */
export const RAIL_OFF_M = 55;
/** it swings across the road over this distance (m) */
const SWING_M = 240;
/** how far out the tunnels are, up on the hillside, and how long the line takes to get there (m) */
const TUNNEL_OFF_M = 88;
const TUNNEL_SWING_M = 330;
/** the rails' height over the road where they cross it (m) */
export const BRIDGE_M = 7.4;
/** the line irons out the road's ups and downs over this distance either way (m) */
const LEVEL_M = 280;
/** and rides a little higher, so the train shows over the ground beside the road (m) */
const LIFT_M = 1.6;
/** it climbs to each bridge, and comes back down, over this distance (m) */
const RAMP_M = 340;
/** the line carries on this far into each tunnel (m) */
export const TUNNEL_M = 70;
const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** how far right of the road it is, beside distance d (m) */
function lateral(def: RailDef, d: number) {
  const { fromD, toD } = def;
  const out = Math.max(smooth((fromD + TUNNEL_SWING_M - d) / TUNNEL_SWING_M), smooth((d - toD + TUNNEL_SWING_M) / TUNNEL_SWING_M));
  return sideOf(def, d, SWING_M) * (RAIL_OFF_M + (TUNNEL_OFF_M - RAIL_OFF_M) * out);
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
  return y;
}

/** the ground a station takes up, from the middle of the platform, and from the line (m) */
const ROOM_M = 52;
const ROOM_DEEP_M = 24;

export interface StationAt {
  d: number;
  s: number;
  side: 1 | -1;
  name: string;
}

export class Rail extends SidePath {
  /** the tunnel mouths, by distance along the line: the open line is between them */
  readonly mouths: [number, number];
  /** where it crosses the road, by distance along the road (d) and the line (s) */
  readonly crossings: { d: number; s: number }[];
  /** the middle of each station's platform, and the side of the line it's on: across it from the road */
  readonly stations: StationAt[];

  constructor(
    private route: Route,
    private def: RailDef,
  ) {
    super(route, { fromD: def.fromD - TUNNEL_M, toD: def.toD + TUNNEL_M, lateral: (d) => lateral(def, d), height: (d) => height(route, def, d) });
    this.mouths = [this.sAt(def.fromD), this.sAt(def.toD)];
    this.crossings = def.crossings.map((d) => ({ d, s: this.sAt(d) }));
    this.stations = def.stations.map(({ d, name }) => ({ d, name, s: this.sAt(d), side: this.sideAt(d) > 0 ? 1 : -1 }));
  }

  /** which side of the road it's on beside distance d: 1 right, -1 left, in between while it swings across */
  sideAt(d: number, swingM = SWING_M) {
    return sideOf(this.def, d, swingM);
  }

  /** The same as sAt for a rider anywhere on the loop, any lap: null where the line is in its tunnel. */
  beside(d: number): number | null {
    const at = lapPos(this.route, d);
    const s = this.sAt(!this.route.open && at > this.def.toD + TUNNEL_M ? at - this.route.lengthM : at);
    return s > 0 && s < this.lengthM ? s : null;
  }
}

/** Is this where a station stands, or within `margin` of it? Nothing else goes there. */
export function inStation(rail: Rail, x: number, z: number, margin: number) {
  const near = rail.nearest(x, z);
  if (!near) return false;
  const p = rail.at(near.s);
  const l = (x - p.x) * -p.dz + (z - p.z) * p.dx;
  return rail.stations.some((o) => Math.abs(near.s - o.s) < ROOM_M + margin && l * o.side > 0 && Math.abs(l) < ROOM_DEEP_M + margin);
}

/** The route's railway, if it has one. */
export const railFor = perRoute((route) => {
  const def = route.id === 'world' && route.land === 'rolling' ? WORLD_RAIL : RAILS[route.land];
  return def && !route.link ? new Rail(route, def) : null;
});

/** Where the train's engine is along the line now, for the map; the 3D scene keeps it up to date. */
export const trainNow: { s: number | null } = { s: null };
