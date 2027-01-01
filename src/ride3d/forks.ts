/**
 * Where two of the world's roads part, or one runs into another (game/world/roads.ts), they're one piece of pavement at
 * first. This is what lies between them from where their edges part: more pavement, with chevrons painted on it, up to the
 * grass, which begins with a rounded nose. No three.js here, so its shape can be tested.
 */
import { smooth } from '../game/ease';
import { routeAt, type Route } from '../game/routes';
import { ROAD_IDS, worldRoads } from '../game/world/roads';
import { nearestAlong } from './pathPlan';
import { EDGE_LINE, ROAD_HALF, turnsAt } from './roadSurface';
import { Once } from './steps';

/** the nose is part of a circle this wide, from its middle, that touches both roads (m) */
export const NOSE_M = 1.5;
/** so many pieces to each half of it */
const ROUND = 9;
/** there's a rib across the pavement at least every so far, and also this near the grass, where grit gathers (m) */
const RIB_M = 1.25;
const NEAR_GRASS_M = [0.7, 0.3];
const GRIT_M = 0.6;
/** the edge of a surface that meets another's goes this far in under it, and this far down (m): no more, as wheels go over it */
export const TUCK = { in: 0.07, down: 0.004 };
/** on a slope two roads that part don't lie quite the same: until it's this far from the other's edge, that of the one that leaves is as high as that, by and by (m) */
const ALIKE_M = 3.5;
/** how much so, `out` meters from the other's edge */
export const alike = (out: number) => 1 - smooth(out / ALIKE_M);
/** how far it is from one chevron to the next, how much of that is paint, how much room there is on either side of the first, and how far the last keeps off the grass (m) */
const CHEVRON = { every: 2.6, wide: 0.6, room: 0.6, off: 0.35 };

export interface Spot {
  x: number;
  /** as high as the points of a route: the surface lies a little over them */
  y: number;
  z: number;
}
/** One of a fork's two roads. How far along it the two are one, their edges part, the grass between them begins, and that has reached this one's edge. */
export interface Arm {
  route: Route;
  /** the side of it the other is on: 1 right, -1 left */
  sgn: 1 | -1;
  start: number;
  tip: number;
  nose: number;
  end: number;
}
/** A line across the pavement from under the edge of a road, `d` along that: to halfway, or to the grass. */
export interface Rib {
  d: number;
  from: Spot;
  to: Spot;
  /** how much grit there is at both ends: 1 beside the grass */
  grit: [number, number];
  atGrass: boolean;
}
/** Half a chevron: two sides of it, point by point from the middle outward, and how far along the road that leaves or joins it is. Other paint can be told the same way. */
export interface Stripe {
  d: number;
  sides: [Spot[], Spot[]];
}
export interface Fork {
  /** the road that leaves the other or joins it, and the other */
  arms: [Arm, Arm];
  /** the middle of the nose, and how far that is from where the edges part (m) */
  nose: { x: number; z: number };
  longM: number;
  /** the pavement beside each of the two */
  ribs: [Rib[], Rib[]];
  stripes: Stripe[];
}

type At = { x: number; z: number };
const beside = (route: Route, d: number, l: number): Spot => {
  const p = routeAt(route, d);
  return { x: p.x - p.dz * l, y: p.y, z: p.z + p.dx * l };
};
const apart = (a: At, b: At) => Math.hypot(a.x - b.x, a.z - b.z);

/** The one where `link` starts (`way` 1) or ends (-1), `at` meters along `main`. */
function forkOf(link: Route, main: Route, at: number, way: 1 | -1): Fork {
  // places are found by how far along the link they are from there
  const dOf = (s: number) => (way > 0 ? s : link.lengthM - s);
  const onLink = (p: At, s: number) => nearestAlong(link, p.x, p.z, dOf(s));
  const onMain = (p: At, s: number) => nearestAlong(main, p.x, p.z, at + way * s);
  let far = 0;
  while (Math.abs(onMain(beside(link, dOf(far), 0), far).l) < 2 * (ROAD_HALF + NOSE_M) + 0.5) far++;
  const there = onMain(beside(link, dOf(far), 0), far);
  const sgn = Math.sign(onLink(beside(main, there.d, 0), far).l) as 1 | -1;
  const roads = [{ route: link, sgn, on: onLink }, { route: main, sgn: Math.sign(there.l) as 1 | -1, on: onMain }] as const;
  /** how far off the edge of either road a spot is: less than nothing on it */
  const off = (k: 0 | 1, p: At, s: number) => roads[k].on(p, s).l * roads[k].sgn - ROAD_HALF;

  const gap = (s: number) => off(1, beside(link, dOf(s), sgn * ROAD_HALF), s);
  let near = far;
  while (gap(near) > 0) near--;
  const tip = turnsAt((s) => gap(s) > 0, near, near + 1, 14);
  /** as far from one edge as from the other, and how far that is */
  const halfway = (s: number) => {
    const at = (out: number) => beside(link, dOf(s), sgn * (ROAD_HALF + out));
    const out = turnsAt((o) => off(1, at(o), s) > o, 0, Math.max(0, gap(s)), 16);
    return { ...at(out), out };
  };
  const middle = turnsAt((s) => halfway(s).out < NOSE_M, tip, far, 16);
  const nose = halfway(middle);
  const grass = turnsAt((s) => apart(halfway(s), nose) > NOSE_M, tip, middle, 16);

  /** the edge of either road where the other is, d along it: `l` meters from its middle */
  const edgeOf = (k: 0 | 1, d: number, l = roads[k].sgn * ROAD_HALF): Spot => {
    const p = beside(roads[k].route, d, l);
    if (k) return p;
    const s = dOf(d);
    return { ...p, y: p.y + (routeAt(main, onMain(p, s).d).y - p.y) * alike(off(1, p, s)) };
  };
  /** how high it is between the two: as high as either at its edge */
  const laid = (p: At, s: number): Spot => {
    const [a, b] = ([0, 1] as const).map((k) => ({ out: Math.max(0, off(k, p, s)), y: edgeOf(k, roads[k].on(p, s).d).y }));
    return { x: p.x, y: a.out + b.out ? (a.y * b.out + b.y * a.out) / (a.out + b.out) : (a.y + b.y) / 2, z: p.z };
  };
  const gritAt = (p: At) => 1 - Math.min(1, Math.max(0, (apart(p, nose) - NOSE_M) / GRIT_M));
  const rib = (k: 0 | 1, p: At, s: number, atGrass: boolean): Rib => {
    const { d } = roads[k].on(p, s);
    const edge = edgeOf(k, d, roads[k].sgn * (ROAD_HALF - TUCK.in));
    return { d, from: { ...edge, y: edge.y - TUCK.down }, to: laid(p, s), grit: [gritAt(edge), gritAt(p)], atGrass };
  };
  const long = grass - tip - NEAR_GRASS_M[0];
  const n = Math.ceil(long / RIB_M);
  const ss = [...Array.from({ length: n }, (_, i) => tip + (long * i) / n), ...NEAR_GRASS_M.map((m) => grass - m)];
  const first = halfway(grass);
  const from = Math.atan2(first.z - nose.z, first.x - nose.x);
  const ribs = ([0, 1] as const).map((k) => {
    // round the nose to where it touches this road
    const { route, sgn: g, on } = roads[k];
    const edge = beside(route, on(nose, middle).d, g * ROAD_HALF);
    const by = Math.atan2(edge.z - nose.z, edge.x - nose.x) - from;
    const turn = by - Math.round(by / (2 * Math.PI)) * 2 * Math.PI;
    const round = Array.from({ length: ROUND + 1 }, (_, i) => from + (turn * i) / ROUND);
    return [...ss.map((s) => rib(k, halfway(s), s, false)), ...round.map((a) => rib(k, { x: nose.x + Math.cos(a) * NOSE_M, z: nose.z + Math.sin(a) * NOSE_M }, middle, true))];
  }) as Fork['ribs'];

  const arms = ([0, 1] as const).map((k): Arm => ({ route: roads[k].route, sgn: roads[k].sgn, start: k ? at : dOf(0), tip: ribs[k][0].d, nose: ribs[k].find((r) => r.atGrass)!.d, end: ribs[k].at(-1)!.d })) as Fork['arms'];

  const stripes: Stripe[] = [];
  const line = EDGE_LINE[1] - ROAD_HALF;
  let s = turnsAt((x) => halfway(x).out - line > CHEVRON.room, tip, grass, 14);
  for (; ; s += CHEVRON.every) {
    const [a, b] = [halfway(s), halfway(s + CHEVRON.wide)];
    const [ux, uz] = [(b.x - a.x) / apart(a, b), (b.z - a.z) / apart(a, b)];
    const halves = ([0, 1] as const).map((k): Stripe => {
      // aslant from the middle, the way you ride, out to that road's line: its point faces whoever comes
      const { x, z } = beside(roads[k].route, roads[k].on(a, s).d, 0);
      const g = Math.sign((x - a.x) * -uz + (z - a.z) * ux);
      const [vx, vz] = [(ux * way - uz * g) * Math.SQRT1_2, (uz * way + ux * g) * Math.SQRT1_2];
      const sides = [a, b].map((p) => {
        const to = (m: number) => ({ x: p.x + vx * m, z: p.z + vz * m });
        const long = turnsAt((m) => off(k, to(m), s) > line, 0, 12, 14);
        return [0, 1, 2, 3].map((i) => laid(to((long * i) / 3), s));
      });
      return { d: onLink(a, s).d, sides: sides as Stripe['sides'] };
    });
    if (s > grass || halves.some((h) => h.sides[1].some((p) => apart(p, nose) < NOSE_M + CHEVRON.off))) break;
    stripes.push(...halves);
  }
  return { arms, nose, longM: apart(halfway(tip), nose), ribs, stripes };
}

/** All of them, but where a street leaves another round a corner (tee.ts): they never change. */
export const allForks = new Once<Fork[]>(function* () {
  const { roads, exits } = worldRoads();
  const all: Fork[] = [];
  for (const e of exits) {
    if (e.corner) continue;
    all.push(forkOf(roads[e.to].route, roads[e.from].route, e.d, 1));
    yield;
  }
  for (const id of ROAD_IDS) {
    const { route, into } = roads[id];
    if (!into) continue;
    all.push(forkOf(route, roads[into.road].route, into.d, -1));
    yield;
  }
  return all;
});
export const forks = () => allForks.now;

/** Those along a road, each with which of its arms that is. */
export const forksOn = (route: Route) => (route.id === 'world' ? forks().flatMap((fork) => fork.arms.flatMap((arm, k) => (arm.route === route ? [{ fork, arm, k }] : []))) : []);

/** Is a spot on the pavement between the two roads, or within `margin` of that? */
export function onFork({ arms, nose, longM, ribs }: Fork, x: number, z: number, margin = 0) {
  const [ox, oz] = [x - nose.x, z - nose.z];
  const out = Math.hypot(ox, oz);
  if (out < NOSE_M - margin || out > longM + margin) return false;
  // on the same side of the nose as where the roads meet
  const tip = ribs[0][0].to;
  if (ox * (tip.x - nose.x) + oz * (tip.z - nose.z) < 0) return false;
  return arms.every((a) => nearestAlong(a.route, x, z, a.nose).l * a.sgn > ROAD_HALF - margin);
}
