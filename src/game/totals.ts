/** Everything a rider has ridden, for good: the ride history keeps only the last couple of hundred rides. */
import type { RideSummary } from '../store/persistence';
import { climbedM, isRouteId, isSoloId, type SoloId } from './routes';
import { routeOf } from './world/trip';

export interface Totals {
  distanceM: number;
  climbM: number;
  sprints: number;
  /** times to the top of Emberwood Peaks */
  summits: number;
  /** routes ridden all the way around */
  lapped: SoloId[];
}

const NONE: Totals = { distanceM: 0, climbM: 0, sprints: 0, summits: 0, lapped: [] };

/** The totals with one more ride. The simulator's don't count. */
export function addRide(t: Totals, r: RideSummary): Totals {
  if (r.simulated) return t;
  const d = r.distanceM ?? 0;
  const distanceM = t.distanceM + d;
  const { route } = r;
  if (!route || !isRouteId(route.id)) return { ...t, distanceM };
  const done = (kind: string) => route.segments.filter((s) => s.kind === kind).length;
  return {
    distanceM,
    climbM: t.climbM + climbedM(routeOf({ routeId: route.id, trip: route.trip, routeD: d }), d),
    sprints: t.sprints + done('sprint'),
    summits: t.summits + (route.id === 'emberwood' ? done('climb') : 0),
    lapped: isSoloId(route.id) && route.laps > 0 && !t.lapped.includes(route.id) ? [...t.lapped, route.id] : t.lapped,
  };
}

export const totalsOf = (rides: RideSummary[]): Totals => rides.reduce(addRide, NONE);
