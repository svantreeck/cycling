/**
 * Hollowbrook's railway: where the line runs. It keeps beside the road for most of the lap, crossing over it on a
 * bridge in two of the dips and at the foot of a hill, and goes under the last run of hills in a tunnel, coming out again just before the start line.
 *
 * No three.js here: the map on the ride screen draws the line too, and the placement can be tested. railway.ts builds
 * it, trainRun.ts runs the train.
 */
import { lapPos, routeAt, type Route, type RouteId } from '../game/routes';
import { SidePath, sideOf } from './sidePath';

interface RailDef {
  /** the tunnel mouths, by distance along the loop; the first is before the start line */
  fromD: number;
  toD: number;
  /** where it crosses over the road */
  crossings: number[];
  /** the side it starts on: +1 right of the road, -1 left */
  side: 1 | -1;
  /** where the station is */
  station: number;
}

const RAILS: Partial<Record<RouteId, RailDef>> = {
  rolling: { fromD: -380, toD: 11_080, crossings: [3330, 6720, 10_130], side: 1, station: 345 },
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

export class Rail extends SidePath {
  /** the tunnel mouths, by distance along the line: the open line is between them */
  readonly mouths: [number, number];
  /** where it crosses the road, by distance along the road (d) and the line (s) */
  readonly crossings: { d: number; s: number }[];
  /** the middle of the station's platform, and the side of the line it's on: across it from the road */
  readonly station: { s: number; side: 1 | -1 };

  constructor(
    private route: Route,
    private def: RailDef,
  ) {
    super(route, { fromD: def.fromD - TUNNEL_M, toD: def.toD + TUNNEL_M, lateral: (d) => lateral(def, d), height: (d) => height(route, def, d) });
    this.mouths = [this.sAt(def.fromD), this.sAt(def.toD)];
    this.crossings = def.crossings.map((d) => ({ d, s: this.sAt(d) }));
    this.station = { s: this.sAt(def.station), side: this.sideAt(def.station) > 0 ? 1 : -1 };
  }

  /** which side of the road it's on beside distance d: 1 right, -1 left, in between while it swings across */
  sideAt(d: number, swingM = SWING_M) {
    return sideOf(this.def, d, swingM);
  }

  /** The same as sAt for a rider anywhere on the loop, any lap: null where the line is in its tunnel. */
  beside(d: number): number | null {
    const at = lapPos(this.route, d);
    const s = this.sAt(at > this.def.toD + TUNNEL_M ? at - this.route.lengthM : at);
    return s > 0 && s < this.lengthM ? s : null;
  }
}

const cache = new Map<RouteId, Rail | null>();
/** The route's railway, if it has one. Cached: it never changes. */
export function railFor(route: Route): Rail | null {
  let r = cache.get(route.id);
  if (r === undefined) {
    const def = RAILS[route.id];
    cache.set(route.id, (r = def ? new Rail(route, def) : null));
  }
  return r;
}

/** Where the train's engine is along the line now, for the map; the 3D scene keeps it up to date. */
export const trainNow: { s: number | null } = { s: null };
