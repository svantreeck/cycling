/**
 * What the small maps show besides the roads: the railway with its stations and its train, the rivers, and the lakes they
 * come from. What runs right beside a road is drawn a little way off it: to scale, it would be hidden under it.
 */
import { routeAt, type Route } from '../../game/routes';
import { worldRoads } from '../../game/world/roads';
import { jadeFor } from '../../ride3d/jade/land';
import { lakeFor } from '../../ride3d/lake/land';
import { nearestAlong } from '../../ride3d/pathPlan';
import { railFor } from '../../ride3d/rail';
import { offLake, riverFor } from '../../ride3d/river';
import type { SidePath } from '../../ride3d/sidePath';

export interface Spot {
  x: number;
  z: number;
}

/** lines have a point this often (m), and a lake's shore so many */
const STEP_M = 30;
const ROUND = 28;
/** a line that's further from its road than this is drawn as far off as any can be; nearer, it's on its way across (m) */
const BESIDE_M = 24;
/** which it is over about this much either way, for it to go across at a slant (m) */
const ACROSS_M = 150;

/** no lakes smaller than this are on the map (m), and the least size of one, as a share of how far things are drawn from a road */
const POOL_M = 50;
const LAKE_LEAST = 0.62;

/** How far right of the road something is drawn that's `l` meters right of it: at least `gap` meters off. */
const shownOff = (l: number, gap: number) => Math.sign(l) * Math.max(Math.abs(l), Math.min(1, Math.abs(l) / BESIDE_M) * gap);

/** Where a line beside a road is drawn at s along it: at least `gap` meters from that. */
export function drawnAt(line: SidePath, s: number, gap: number): Spot {
  const off = (at: number) => {
    const [p, q] = [routeAt(line.route, line.dAt(at)), line.at(at)];
    return shownOff((q.z - p.z) * p.dx - (q.x - p.x) * p.dz, gap);
  };
  let out = 0;
  for (let i = -3; i <= 3; i++) out += off(Math.min(line.lengthM, Math.max(0, s + (i * ACROSS_M) / 3))) / 7;
  const p = routeAt(line.route, line.dAt(s));
  return { x: p.x - p.dz * out, z: p.z + p.dx * out };
}

const along = (line: SidePath, gap: number) => Array.from({ length: Math.ceil(line.lengthM / STEP_M) + 1 }, (_, i) => drawnAt(line, Math.min(line.lengthM, i * STEP_M), gap));

/** the same for a spot that's somewhere near d along a road */
function drawnBy(route: Route, { x, z }: Spot, by: number, gap: number): Spot {
  const { d, l } = nearestAlong(route, x, z, by);
  const [p, out] = [routeAt(route, d), shownOff(l, gap)];
  return { x: p.x - p.dz * out, z: p.z + p.dx * out };
}

/** a small lake's shore, with its bays, and at least `least` meters from its middle, or it wouldn't be seen */
function shore(l: { x: number; z: number; r: number }, least: number): Spot[] {
  const r = Math.max(l.r, least);
  return Array.from({ length: ROUND }, (_, i) => {
    const a = (i / ROUND) * Math.PI * 2;
    const [cos, sin] = [Math.cos(a), Math.sin(a)];
    const out = ((l.r - offLake(l, l.x + cos * l.r, l.z + sin * l.r)) / l.r) * r;
    return { x: l.x + cos * out, z: l.z + sin * out };
  });
}

/** Hollowbrook's railway */
export const mapRail = () => railFor(worldRoads().roads.hills.route)!;

/** All of it, with what runs beside a road at least `gap` meters from that. */
export function mapLines(gap: number) {
  const { roads } = worldRoads();
  const rail = mapRail();
  const river = riverFor(roads.valley.route)!;
  const jade = jadeFor(roads.jade.route)!;
  const lake = lakeFor(roads.lake.route)!;
  const ups = Array.from({ length: Math.ceil(lake.riverM / STEP_M) + 1 }, (_, i) => Math.min(lake.riverM, i * STEP_M));
  const moved = <P extends Spot>(p: P): P => ({ ...p, ...drawnBy(jade.route, p, jade.bridgeD, gap) });
  return {
    rail: along(rail, gap),
    stations: rail.stations.map((o) => drawnAt(rail, o.s, gap)),
    rivers: [along(river, gap), ups.map((up) => lake.upstreamAt(up)), jade.course.map(moved)],
    lakes: [lake.shoreline.map(([x, z]) => ({ x, z })), ...[river.lakes[0], lake.tarn!, ...jade.pools.filter((p) => p.r > POOL_M).map(moved)].map((l) => shore(l, gap * LAKE_LEAST))],
  };
}

/** The smallest circle that has all of them in it, or near enough: it moves toward whichever is furthest, by less and less. */
export function circleRound(pts: (readonly [number, number])[]) {
  let [x, y] = pts[0];
  const furthest = () => pts.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - y) > Math.hypot(a[0] - x, a[1] - y) ? b : a));
  for (let i = 1; i < 400; i++) {
    const [fx, fy] = furthest();
    x += (fx - x) / (i + 1);
    y += (fy - y) / (i + 1);
  }
  const [fx, fy] = furthest();
  return { x, y, r: Math.hypot(fx - x, fy - y) };
}
