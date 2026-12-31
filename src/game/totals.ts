/** Everything a rider has ridden, for good: the ride history keeps only the last couple of hundred rides. */
import type { RideSummary } from '../store/persistence';
import { climbedM, getRoute, isRouteId, isSoloId, LAND_DEFS, LAND_IDS, timesUnder, type LandId, type RouteId } from './routes';
import type { SegmentKind } from './segments';
import { worldId } from './world/roads';
import { routeOf } from './world/trip';

export interface Totals {
  distanceM: number;
  climbM: number;
  sprints: number;
  /** times to the top of Emberpeak */
  summits: number;
  /** lands ridden all the way around */
  lapped: LandId[];
}

const NONE: Totals = { distanceM: 0, climbM: 0, sprints: 0, summits: 0, lapped: [] };

interface RiddenRoute {
  id: RouteId;
  segments: { id: string; kind: SegmentKind }[];
}

/** Times to the top of Emberpeak on a ride: in the world, or on the route it had to itself. */
export function summitsOf({ id, segments }: RiddenRoute): number {
  const climbs = segments.filter((s) => s.kind === 'climb');
  return id === 'emberwood' ? climbs.length : climbs.filter((s) => s.id === worldId(getRoute('emberwood').segments[0].id)).length;
}

/** The lands a ride went all the way around. */
function lappedOn({ id, laps, segments }: RiddenRoute & { laps: number }): LandId[] {
  if (isSoloId(id)) return laps > 0 ? [id] : [];
  return LAND_IDS.filter((land) => segments.some((s) => s.kind === 'lap' && s.id.startsWith(worldId(`${timesUnder(LAND_DEFS[land])}:lap`))));
}
const union = (a: LandId[], b: LandId[]) => [...new Set([...a, ...b])];

/** How much a ride went uphill (m). */
export function climbOf({ route, distanceM: d = 0 }: Pick<RideSummary, 'route' | 'distanceM'>): number {
  return route && isRouteId(route.id) ? climbedM(routeOf({ routeId: route.id, trip: route.trip, routeD: d }), d) : 0;
}

/** The totals with one more ride. The simulator's don't count. */
export function addRide(t: Totals, r: RideSummary): Totals {
  if (r.simulated) return t;
  const distanceM = t.distanceM + (r.distanceM ?? 0);
  const { route } = r;
  if (!route || !isRouteId(route.id)) return { ...t, distanceM };
  const done = (kind: string) => route.segments.filter((s) => s.kind === kind).length;
  return {
    distanceM,
    climbM: t.climbM + climbOf(r),
    sprints: t.sprints + done('sprint'),
    summits: t.summits + summitsOf(route),
    lapped: union(t.lapped, lappedOn(route)),
  };
}

export const totalsOf = (rides: RideSummary[]): Totals => rides.reduce(addRide, NONE);

/** Laps and summits in the world didn't count at first. Those on the rides there still are do now. */
export function withWorld(t: Totals, rides: RideSummary[]): Totals {
  const ridden = rides.flatMap((r) => (r.simulated || !r.route || !isRouteId(r.route.id) ? [] : [r.route]));
  return { ...t, summits: Math.max(t.summits, ridden.reduce((n, r) => n + summitsOf(r), 0)), lapped: union(t.lapped, ridden.flatMap(lappedOn)) };
}
