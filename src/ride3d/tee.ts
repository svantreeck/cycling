/**
 * Where a street leaves another round a corner, in a town (game/world/roads.ts), they meet in a T, straight as streets
 * are: with a curb round each of its two corners, a crosswalk over the mouth of the side street, and a line to stop at
 * behind that. The way you ride is only a bend across it. No three.js here, so its shape can be tested.
 */
import { routeAt, type Route } from '../game/routes';
import { worldRoads } from '../game/world/roads';
import { TUCK, type Spot, type Stripe } from './forks';
import { CROSSWALK_M, stripes } from './lake/crosswalks';
import { DASH, EDGE_LINE, ROAD_HALF } from './roadSurface';

/** the curb goes round a corner in a quarter of a circle this wide (m) */
const CORNER_M = 5.5;
/** so many pieces to that */
const ROUND = 20;
/** the pavement goes in under the curbs by this much (m): both are round, but not with their points in the same places */
const UNDER_CURB_M = 0.05;
/** dust gathers along them for so far (m), and between that on either side the pavement is in so many pieces */
const DUST_M = 0.5;
const ACROSS = 12;
/** straight on it has a row of points every so far (m) */
const ROW_M = 1.5;
/** the middle of the crosswalk is this far from the middle of the main street, in line with the sidewalk beside that (m) */
export const CROSSING_M = 7.7;
/** the line to stop at is this far behind the crosswalk, and this wide (m) */
const STOP_LINE = { off: 1.2, wide: 0.5 };

type At = { x: number; z: number };
/** a unit vector */
type Way = { dx: number; dz: number };
/** What a line through the town is like at a distance along it, as for a route. */
type On = Spot & Way;

/** One of the two corners: a line round it, as far from its curb as the middle of a road is, from the main street into the side street. */
export interface Corner {
  at: (s: number) => On;
  /** the side of the line its curb is on: 1 right, -1 left */
  g: 1 | -1;
  /** how long the line is, up to where the side street is as its route has it (m) */
  long: number;
  /** how far along the line the curb is `v` meters from the middle of the main street */
  sAt: (v: number) => number;
}
/** a point of the pavement: how far along the side street's route it is and how far right of that, and whether dust gathers there */
export type Paved = Spot & { d: number; l: number; dusty: boolean };
export interface Tee {
  /** the street that leaves the other one, and that */
  side: Route;
  main: Route;
  /** the side of the main street it's on: 1 right, -1 left */
  sgn: 1 | -1;
  /** the corners begin here along the main street and end there: it has no curb or line on that side in between (m) */
  from: number;
  to: number;
  /** from here on along its route the side street is as that has it, and that's so far from the middle of the main street (m) */
  own: number;
  deep: number;
  /** the middle of the side street, `v` meters from that of the main one, going away from it */
  street: (v: number) => On;
  corners: [Corner, Corner];
  /** the pavement between them, from just under the edge of the main street to just under the side street's own, row by row */
  rows: Paved[][];
  /** what's painted on it, and on the first of the side street */
  paint: Stripe[];
}

const cross = (a: Way, b: Way) => a.dx * b.dz - a.dz * b.dx;
const dot = (a: Way, b: Way) => a.dx * b.dx + a.dz * b.dz;
const back = ({ dx, dz }: Way): Way => ({ dx: -dx, dz: -dz });
const beside = ({ x, y, z, dx, dz }: On, l: number): Spot => ({ x: x - dz * l, y, z: z + dx * l });

/** Round a corner from the way `a` to the way `b`, whose lines cross at `p`, in part of a circle `r` wide. */
function round(p: Spot, a: Way, b: Way, r: number) {
  const turn = Math.acos(dot(a, b));
  const cut = r * Math.tan(turn / 2);
  // toward the middle of the circle
  const g = Math.sign(cross(a, b)) as 1 | -1;
  const n = { dx: -a.dz * g, dz: a.dx * g };
  const at = (s: number): On => {
    const past = s - r * turn;
    if (past > 0) return { x: p.x + b.dx * (cut + past), y: p.y, z: p.z + b.dz * (cut + past), ...b };
    const [sin, cos] = [Math.sin(s / r), Math.cos(s / r)];
    const [along, out] = [r * sin - cut, r * (1 - cos)];
    return { x: p.x + a.dx * along + n.dx * out, y: p.y, z: p.z + a.dz * along + n.dz * out, dx: a.dx * cos + n.dx * sin, dz: a.dz * cos + n.dz * sin };
  };
  return { at, g, cut, arc: r * turn };
}

/** how far along the first `until` meters of a route a spot is, and how far right of it */
function besideStart(route: Route, until: number, { x, z }: At) {
  let best = { off: Infinity, d: 0, l: 0 };
  const look = (from: number, to: number, step: number) => {
    for (let d = from; d <= to; d += step) {
      const p = routeAt(route, d);
      const off = Math.hypot(x - p.x, z - p.z);
      if (off < best.off) best = { off, d, l: off * Math.sign((z - p.z) * p.dx - (x - p.x) * p.dz) };
    }
  };
  look(0, until, 1);
  look(Math.max(0, best.d - 1), best.d + 1, 0.05);
  return best;
}

function teeOf(side: Route, main: Route, d: number): Tee {
  // its route goes along the main street and round the corner: this is where it's straight again
  const { stepM } = side;
  const first = routeAt(side, 0);
  let i = 0;
  while (dot(first, routeAt(side, i * stepM)) > 0.5 || dot(routeAt(side, i * stepM), routeAt(side, (i + 4) * stepM)) < 1 - 1e-7) i++;
  const own = i * stepM;
  const [on, off] = [routeAt(main, d), routeAt(side, own)];
  const [a, b] = [on, off].map(({ dx, dz }): Way => ({ dx, dz }));
  const between = { dx: off.x - on.x, dz: off.z - on.z };
  /** how far from there back to the middle of the main street, and where along that */
  const deep = cross(between, a) / cross(b, a);
  const at = d + cross(between, b) / cross(a, b);
  const p = { x: off.x - b.dx * deep, y: on.y, z: off.z - b.dz * deep };
  const sgn = Math.sign(cross(a, b)) as 1 | -1;
  const street = (v: number): On => ({ x: p.x + b.dx * v, y: p.y, z: p.z + b.dz * v, ...b });

  const turns = [a, back(a)].map((way) => round(p, way, b, CORNER_M + ROAD_HALF));
  const corners = turns.map(({ at, g, cut, arc }): Corner => ({
    at,
    g,
    long: arc + deep - cut,
    sAt: (v) => (v > cut ? arc + v - cut : (CORNER_M + ROAD_HALF) * Math.acos(Math.min(1, (cut - v) / CORNER_M))),
  })) as Tee['corners'];

  /** a row of points of the pavement from edge to edge */
  const row = ([from, to]: Spot[], down = 0): Paved[] => {
    const wide = Math.hypot(to.x - from.x, to.z - from.z);
    const inner = Array.from({ length: ACROSS + 1 }, (_, j) => (DUST_M + ((wide - 2 * DUST_M) * j) / ACROSS) / wide);
    return [0, ...inner, 1].map((t, j, all) => {
      const spot = { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
      const { d, l } = besideStart(side, own + 1, spot);
      return { ...spot, y: routeAt(side, d).y - down, d, l, dusty: !down && (!j || j === all.length - 1) };
    });
  };
  /** both edges a share of the way round the corners, or so far past them */
  const edges = (share: number, past = 0) => corners.map(({ at, g }, k) => beside(at(turns[k].arc * share + past), g * (ROAD_HALF + UNDER_CURB_M)));
  const straight = deep - Math.max(...turns.map((t) => t.cut));
  const n = Math.ceil(straight / ROW_M);
  const rows = [
    row(corners.map((c) => beside(c.at(0), c.g * (ROAD_HALF - TUCK.in))), TUCK.down),
    ...Array.from({ length: ROUND + 1 }, (_, j) => row(edges(j / ROUND))),
    ...Array.from({ length: n }, (_, j) => row(edges(1, (straight * (j + 1)) / n))),
    row(corners.map((c) => beside(street(deep + TUCK.in), c.g * ROAD_HALF)), TUCK.down),
  ];

  /** a piece of paint on the side street: from `from` to `to` away from the main one, and from `left` to `right` of its middle */
  const patch = (from: number, to: number, left: number, right: number): Stripe => ({ d: own, sides: [left, right].map((l) => [from, to].map((v) => beside(street(v), l))) as Stripe['sides'] });
  const stop = CROSSING_M + CROSSWALK_M / 2 + STOP_LINE.off;
  // the dash down its middle that ends past where it's as its route has it: those after that are the route's own
  const dash = Math.floor(own / DASH.every) * DASH.every - own + deep;
  const paint = [
    // the lines along the edges of both streets go on round the corners
    ...corners.map(({ at, g, long }, k): Stripe => {
      const ss = [...Array.from({ length: ROUND + 1 }, (_, j) => (turns[k].arc * j) / ROUND), long];
      return { d: own, sides: EDGE_LINE.map((l) => ss.map((s) => beside(at(s), g * l))) as Stripe['sides'] };
    }),
    ...stripes({ d: CROSSING_M }).map(({ from, to, left, right }) => patch(from, to, left, right)),
    // on the half for whoever comes out of the side street, who keep right
    patch(stop, stop + STOP_LINE.wide, -EDGE_LINE[0], -DASH.half),
    patch(Math.max(dash, stop + STOP_LINE.wide), dash + DASH.long, -DASH.half, DASH.half),
  ];
  return { side, main, sgn, from: at - turns[0].cut, to: at + turns[1].cut, own, deep, street, corners, rows, paint };
}

let made: Tee[] | undefined;
/** All of them. Cached: they never change. */
export function tees(): Tee[] {
  if (made) return made;
  const { roads, exits } = worldRoads();
  return (made = exits.filter((e) => e.corner).map((e) => teeOf(roads[e.to].route, roads[e.from].route, e.d)));
}

/** The one along a road, if there is one. */
export const teeOn = (route: Route) => (route.id === 'world' ? tees().find((t) => t.side === route || t.main === route) : undefined);

/** Is a spot on the pavement between its corners, or within `margin` of that? */
export function onTee({ street, deep }: Tee, x: number, z: number, margin = 0) {
  const { x: px, z: pz, dx, dz } = street(0);
  // how far away from the main street, and to either side of the other
  const [v, u] = [(x - px) * dx + (z - pz) * dz, Math.abs((z - pz) * dx - (x - px) * dz)];
  if (v < 0 || v > deep) return false;
  const cut = CORNER_M + ROAD_HALF;
  return u < ROAD_HALF + margin || (v < cut && u < cut && Math.hypot(cut - v, cut - u) > CORNER_M - margin);
}
