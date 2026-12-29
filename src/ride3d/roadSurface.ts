/**
 * What a road's surface is like close up, for all that lies on it: how high it is, how thick its paint, and where its
 * pieces are flat. It's drawn from point to point of its route, a few meters at a time.
 */
import { routeAt, type Route } from '../game/routes';

/** it's this wide, from its middle (m) */
export const ROAD_HALF = 3.5;
/** the white line along each edge goes from here to here (m from the middle) */
export const EDGE_LINE = [3.1, 3.25] as const;
/** a dash down its middle every so far, how long each is, and half as wide as it is (m) */
export const DASH = { every: 12, long: 5, half: 0.07 };
/** the surface lies this far over the points of its route (m) */
export const ROAD_UP_M = 0.05;
/**
 * What's painted on it lies this far over that (m), one on top of the other: its lines, those down the middle, the paint
 * of a sprint, and what's painted for you as you ride. It's no thicker than wheels can roll over without sinking in, so
 * all of it has to be drawn a little nearer than it is, or it would flicker from afar: see `onTop`.
 */
export const PAINT_M = { edge: 0.008, middle: 0.01, sprint: 0.014, ride: 0.02 };
/**
 * For a material that's painted on: it goes on top of what lies `layers` below it. It's drawn nearer by a small part of what
 * a pixel spans: for a road seen almost edge-on that's many meters, and by a whole pixel it showed through the trees before it.
 */
export const onTop = (layers: number) => ({ polygonOffset: true, polygonOffsetFactor: -0.05 * layers, polygonOffsetUnits: -4 * layers });

/** pieces that would miss the middle of the road by more than this are in two halves, left and right (m) */
const WARP_M = 0.003;

/** Where the road turns and climbs at once a flat piece doesn't fit it. Would one from `from` to `to`, and so wide, miss its middle? */
export function warps(route: Route, from: number, to: number, wide: number) {
  const [a, b] = [routeAt(route, from), routeAt(route, to)];
  return ((Math.abs(b.y - a.y) / (to - from)) * wide * Math.hypot(b.dx - a.dx, b.dz - a.dz)) / 4 > WARP_M;
}

/** the points of a road where it gets steeper or less steep by so little needn't be followed: what's painted on it is off by less than this (m) */
const DENT_M = 0.0015;

/**
 * `from`, `to` and the points of the road between them: what's painted from each to the next lies flat on it. A `short`
 * line keeps straight in a bend, and only goes up and down with the road.
 */
export function pointsAlong(route: Route, from: number, to: number, short = false) {
  const { stepM } = route;
  const up = (i: number) => routeAt(route, i * stepM).y;
  const ds = [from];
  for (let i = Math.floor(from / stepM + 1.001); i * stepM < to - 0.001; i++) if (!short || Math.abs(up(i - 1) + up(i + 1) - 2 * up(i)) / 2 > DENT_M) ds.push(i * stepM);
  return [...ds, to];
}

/** Where between `from` and `to`, either way round, something stops or starts to be so. */
export function turnsAt(so: (x: number) => boolean, from: number, to: number, halvings = 9) {
  const first = so(from);
  for (let i = 0; i < halvings; i++) {
    const mid = (from + to) / 2;
    if (so(mid) === first) from = mid;
    else to = mid;
  }
  return to;
}
