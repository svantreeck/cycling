/**
 * A ride through the world (roads.ts). Its roads fork, so where you are isn't just a distance along one loop. A trip is
 * where a ride began and the junctions where the rider chose the other way; `tripRoute` lays the roads that makes, one
 * after another, out as one long open route. Speed on hills, quests, the camera and the paint on the road then follow
 * it like any other, by the distance ridden.
 *
 * Doing nothing keeps you on your loop, so the road ahead is always known, as far as anyone looks. Choosing another way
 * makes it the loop you're on from there.
 */
import { WORLD_NAME, getRoute, linesOf, type Route, type RouteId, type SoloId } from '../routes';
import type { Segment } from '../segments';
import { HILLS_LINE_M, VALLEY_LINE_M, worldRoads, type Exit, type LoopId, type Road, type RoadId } from './roads';

/** what a rider goes round: one of the loops, or the hills with the beach and the town between their two ends */
export type RoundId = LoopId | 'hills';

/** A place on one of the roads, and what you go round from there if you leave every junction alone. */
interface Place {
  road: RoadId;
  d: number;
  round: RoundId;
}
export type StartId = 'town' | 'mountain' | 'valley' | 'hills' | 'jade';
export interface Start extends Place {
  name: string;
  /** what riding round from there is like, in a word or two */
  about: string;
  /** the route by itself that's most like it, if there is one */
  land?: SoloId;
}
/** Where a ride can begin: the line that's a little way ahead of you then (RUN_UP_M). */
export const STARTS: Record<StartId, Start> = {
  town: { name: 'Silvermere', about: 'Short climb', land: 'lake', road: 'lake', d: 0, round: 'lake' },
  mountain: { name: 'Emberpeak', about: 'Big climb', land: 'emberwood', road: 'mountain', d: 2500, round: 'mountain' },
  valley: { name: 'Willow Valley', about: 'Flat', land: 'valley', road: 'valley', d: VALLEY_LINE_M, round: 'valley' },
  hills: { name: 'Hollowbrook', about: 'Rolling hills', land: 'rolling', road: 'hills', d: HILLS_LINE_M, round: 'hills' },
  jade: { name: 'Jadewater', about: 'Flat & one hill', road: 'jade', d: 0, round: 'jade' },
};
export const START_IDS = Object.keys(STARTS) as StartId[];
export const startIn = (land: SoloId) => START_IDS.find((id) => STARTS[id].land === land)!;
export const isStartId = (x: unknown): x is StartId => typeof x === 'string' && x in STARTS;

export interface Trip {
  start: StartId;
  /** the junctions, counted from the start of the ride, where the rider went the way that leaves their round */
  switched: number[];
}

/** A stretch of a trip on one road. */
export interface Leg {
  road: RoadId;
  /** what the rider is going round meanwhile */
  round: RoundId;
  /** from here to here along the road (m) */
  from: number;
  to: number;
  /** the distance ridden at its start (m) */
  at: number;
}

/** A junction on a trip, with a way off. */
export interface Turn {
  /** counted from the start of the ride */
  nth: number;
  /** the distance ridden where the other road begins, which is still the same pavement (m) */
  at: number;
  /** and where the two part: until there the rider can still choose */
  parts: number;
  /** and where there's grass between them: from there they see which way they've gone */
  forks: number;
  exit: Exit;
  /** the trip goes off here */
  takes: boolean;
  /** and would if the rider left it alone */
  usually: boolean;
}

export interface TripRoute extends Route {
  legs: Leg[];
  turns: Turn[];
}

/** a ride begins this far before the place it starts from, so that you see the line and its arch from where you stand (m) */
export const RUN_UP_M = 15;
/** a trip is laid out this far ahead, and further once there's less than half of it left (m) */
const AHEAD_M = 40_000;
/** and has this much road behind its start, for the camera and whoever is catching up (m) */
const LEAD_M = 500;

/** which round a road belongs to; the links between them lead to the one they end in */
export function roundOf(id: RoadId): RoundId {
  const road = worldRoads().roads[id];
  return road.into ? (id === 'hills' ? 'hills' : roundOf(road.into.road)) : (id as LoopId);
}

/** The roads and junctions from somewhere on, going the other way at those `switched`, up to at least `untilM`. */
function plan(from: Place, switched: number[], untilM: number) {
  const { roads, exits } = worldRoads();
  const legs: Leg[] = [];
  const turns: Turn[] = [];
  let { road, d, round } = from;
  let at = 0;
  while (at < untilM) {
    const here: Road = roads[road];
    // the next way off, or the end of the road; a loop's first one again, if there's none before it comes round to its beginning
    const after = (e: Exit) => (here.into ? e.d - d : (e.d - d + here.route.lengthM) % here.route.lengthM || here.route.lengthM);
    const exit = exits.filter((e) => e.from === road && after(e) > 0).sort((a, b) => after(a) - after(b))[0] as Exit | undefined;
    const left = exit ? after(exit) : here.into ? here.route.lengthM - d : here.route.lengthM;
    // where a loop begins again ends a leg too, so that none goes past it
    const run = here.into ? left : Math.min(left, here.route.lengthM - d);
    legs.push({ road, round, from: d, to: d + run, at });
    at += run;
    d += run;
    if (exit && run === left) {
      const nth = turns.length;
      const usually = round === 'hills' && exit.to === 'hills';
      const takes = usually !== switched.includes(nth);
      turns.push({ nth, at, parts: at + exit.partsM, forks: at + exit.forksM, exit, takes, usually });
      if (takes) [road, d, round] = [exit.to, 0, roundOf(exit.to)];
      else if (usually) round = 'lake';
    } else if (here.into) ({ road, d } = here.into);
    else d = 0;
  }
  return { legs, turns };
}

/**
 * Everywhere a trip crosses a start line, and the laps: from one round to the same one again. Going round by the hills you
 * come past the town's line and theirs, so there are laps from both, one overlapping the next.
 */
function lapsOf(legs: Leg[]) {
  const { roads } = worldRoads();
  const lines: { at: number; road: RoadId; leg: number }[] = [];
  legs.forEach((l, i) => {
    for (const d of linesOf(roads[l.road].route)) if (d >= l.from && d < l.to) lines.push({ at: l.at + d - l.from, road: l.road, leg: i });
  });
  const laps: Segment[] = [];
  lines.forEach((a, i) => {
    const b = lines.slice(i + 1).find((l) => l.road === a.road);
    if (!b) return;
    const via = legs.slice(a.leg, b.leg + 1);
    const by = via.some((l) => l.at < b.at && l.road === 'hills') ? 'hills' : roundOf(a.road);
    // not by way of anywhere else, nor twice round something on the way
    if (Math.abs(b.at - a.at - roundFacts(by).lengthM) < 1) laps.push({ ...roads[by].route.lap, startM: a.at, endM: b.at });
  });
  return { laps, lines: lines.map((l) => l.at) };
}

function layOut(start: Place, switched: number[], untilM: number): TripRoute {
  const { roads } = worldRoads();
  const { legs, turns } = plan(start, switched, untilM);
  const { stepM } = roads.lake.route;
  const lead = LEAD_M / stepM;
  const n = legs.reduce((sum, l) => sum + Math.round((l.to - l.from) / stepM), lead);
  const [xs, zs, ys, grades] = Array.from({ length: 4 }, () => new Float32Array(n + 1));
  let i = 0;
  const copy = ({ route }: Road, from: number, count: number) => {
    const round = route.open ? Infinity : route.xs.length;
    for (let k = 0; k < count; k++, i++) {
      const j = (from + k + (route.open ? 0 : round)) % round;
      [xs[i], zs[i], ys[i], grades[i]] = [route.xs[j], route.zs[j], route.ys[j], route.grades[j]];
    }
  };
  copy(roads[start.road], Math.round(start.d / stepM) - lead, lead);
  legs.forEach((l) => copy(roads[l.road], Math.round(l.from / stepM), Math.round((l.to - l.from) / stepM)));
  const last = legs[legs.length - 1];
  copy(roads[last.road], Math.round(last.to / stepM), 1);

  const segments: Segment[] = [];
  const waystones: number[] = [];
  for (const l of legs) {
    const { route } = roads[l.road];
    const by = l.at - l.from;
    for (const s of route.segments) if (s.startM >= l.from && s.endM <= l.to) segments.push({ ...s, startM: s.startM + by, endM: s.endM + by });
    for (const w of route.waystones) if (w >= l.from && w < l.to) waystones.push(w + by);
  }
  let [minY, maxY, ascentM] = [Infinity, -Infinity, 0];
  for (let k = lead; k <= n; k++) {
    minY = Math.min(minY, ys[k]);
    maxY = Math.max(maxY, ys[k]);
    if (k < n) ascentM += Math.max(0, (grades[k] / 100) * stepM);
  }
  const { route } = roads[start.road];
  const lengthM = (n - lead) * stepM;
  const { laps, lines } = lapsOf(legs);
  segments.sort((a, b) => a.startM - b.startM);
  return {
    def: route.def, id: 'world', land: route.land, open: true, leadM: LEAD_M, name: WORLD_NAME, region: route.region, lengthM, stepM, segments, lap: route.lap, laps, lines, waystones, xs, zs, ys, grades, minY, maxY, ascentM, legs, turns,
  };
}

const laid = new WeakMap<Trip, TripRoute>();
/** The road of a trip, laid out well past `d`. The same trip gives the same route until it has to go further. */
export function tripRoute(trip: Trip, d = 0): TripRoute {
  let r = laid.get(trip);
  if (!r || r.lengthM < d + AHEAD_M / 2) laid.set(trip, (r = layOut(STARTS[trip.start], trip.switched, d + AHEAD_M)));
  return r;
}
/** The same from any place, which stays there when a start is moved: for what's laid out beside the road. */
export const roadOn = (from: Place, switched: number[]): TripRoute => layOut(from, switched, AHEAD_M);
export const isTrip = (r: Route): r is TripRoute => 'legs' in r;

const FIRST: Trip = { start: 'town', switched: [] };
/** The road someone is on, whatever they ride. */
export const routeOf = ({ routeId, trip, routeD = 0 }: { routeId: RouteId; trip?: Trip; routeD?: number }): Route => (routeId === 'world' ? tripRoute(trip ?? FIRST, routeD) : getRoute(routeId));

/** Which leg of the trip d is on. */
export const legAt = (r: TripRoute, d: number): Leg => {
  let i = r.legs.length - 1;
  while (i > 0 && r.legs[i].at > d) i--;
  return r.legs[i];
};

/** The road under someone at d, and how far along it they are. */
export const roadAt = (r: TripRoute, d: number) => {
  const leg = legAt(r, d);
  const at = leg.from + d - leg.at;
  // the run-up to a loop's beginning is the end of it
  return { road: leg.road, d: at < 0 ? at + worldRoads().roads[leg.road].route.lengthM : at };
};

/** The next junction where it isn't too late to choose. */
export const nextTurn = (r: TripRoute, d: number): Turn | undefined => r.turns.find((t) => t.parts > d);

/** The trip with the other way taken at its `nth` junction; what was ahead of that is as it would be from there. */
export function switchTurn(trip: Trip, nth: number): Trip {
  const before = trip.switched.filter((n) => n < nth);
  return { ...trip, switched: trip.switched.includes(nth) ? before : [...before, nth] };
}

/** The road that isn't taken at a junction, and how far along that one the junction is. */
export function leftAside({ exit, takes }: Turn): { route: Route; at: number } {
  const { roads } = worldRoads();
  return takes ? { route: roads[exit.from].route, at: exit.d } : { route: roads[exit.to].route, at: 0 };
}

/** One of the two ways at a junction: what it's called, and how much of it there is and how much of that goes up. */
export interface Way {
  name: string;
  /** you turn right (1) or left (-1) for it, or go straight on */
  side: 1 | 0 | -1;
  lengthM: number;
  climbM: number;
}
/** what each round is called on a sign, and a way into it */
export const ROUND_NAMES: Record<RoundId, string> = { lake: 'Silvermere', mountain: 'Emberpeak', valley: 'Willow Valley', hills: 'Hollowbrook', jade: 'Jadewater' };

const climbing = (r: Route, from: number, to: number) => {
  let up = 0;
  for (let i = Math.round(from / r.stepM); i < Math.round(to / r.stepM); i++) up += Math.max(0, r.grades[i % r.grades.length] / 100) * r.stepM;
  return up;
};

/** How far it is once round, and how much of that is up. */
export function roundFacts(id: RoundId): { lengthM: number; climbM: number } {
  const { roads } = worldRoads();
  if (id !== 'hills') return { lengthM: roads[id].route.lengthM, climbM: roads[id].route.ascentM };
  const { route, into } = roads.hills;
  const leaves = worldRoads().exits.find((e) => e.to === 'hills')!.d;
  const lake = roads.lake.route;
  return { lengthM: route.lengthM + lake.lengthM - into!.d + leaves, climbM: route.ascentM + climbing(lake, into!.d, lake.lengthM) + climbing(lake, 0, leaves) };
}

/** Both ways at a junction: along your round, and off it. Which is the one that turns depends on the round. */
export function waysAt(route: TripRoute, turn: Turn): { stay: Way; off: Way } {
  const { roads } = worldRoads();
  // what the rider goes round on the way there
  const { round } = legAt(route, turn.at - 1);
  const other = turn.usually ? 'lake' : roundOf(turn.exit.to);
  const link = roads[turn.exit.to].route;
  const over = turn.usually || turn.exit.to === 'hills' ? 0 : link.lengthM;
  const [a, b] = [roundFacts(round), roundFacts(other)];
  const { side } = turn.exit;
  return {
    stay: { name: ROUND_NAMES[round], side: turn.usually ? side : 0, ...a },
    off: { name: ROUND_NAMES[other], side: turn.usually ? 0 : side, lengthM: b.lengthM + over, climbM: b.climbM + (over ? link.ascentM : 0) },
  };
}

/** What's timed on a round: the climbs and sprints on its road, and once around it. */
export function timedOn(id: RoundId): { segments: Segment[]; lap: Segment } {
  const { route } = worldRoads().roads[id];
  return { segments: route.segments, lap: { ...route.lap, name: `Lap: ${ROUND_NAMES[id]}`, startM: 0, endM: roundFacts(id).lengthM } };
}

/** What a route is called and what's timed on it: all there is, wherever a ride went. */
export function placeOf(id: RouteId): { name: string; region: string; segments: Segment[]; laps: Segment[] } {
  if (id !== 'world') {
    const { name, region, segments, lap } = getRoute(id);
    return { name, region, segments, laps: [lap] };
  }
  const rounds = START_IDS.map((start) => timedOn(STARTS[start].round));
  return { name: WORLD_NAME, region: 'All five lands', segments: rounds.flatMap((r) => r.segments), laps: rounds.map((r) => r.lap) };
}

/** the quests offered are those this far ahead on a trip (m) */
const OFFERED_M = 18_000;
/**
 * A route as it is around someone at d. On a trip that's the road they're on, with the climbs and sprints they're on or
 * come to next, each once; any other is the same all the way.
 */
export function aroundHere(route: Route, d: number): Route {
  if (!isTrip(route)) return route;
  const leg = legAt(route, d);
  const here = worldRoads().roads[leg.road].route;
  const seen = new Set<string>();
  const segments = route.segments.filter((s) => s.endM > d && s.startM < d + OFFERED_M && !seen.has(s.id) && seen.add(s.id));
  return { ...route, name: here.name, region: here.region, segments };
}

/** you're asked which way to go this long before the roads part (s), and at least this far (m) */
const NOTICE_SEC = 20;
const NOTICE_M = 130;
/** and for so long after that you're told which way you're going (s), or until you see it */
const TOLD_SEC = 5;

/** The junction to choose at now, if one is near enough, at `mps`. */
export function turnToChoose(route: Route, d: number, mps: number): Turn | null {
  if (!isTrip(route)) return null;
  const t = nextTurn(route, d);
  return t && t.parts - d <= Math.max(NOTICE_M, mps * NOTICE_SEC) ? t : null;
}

/** The junction where it has just become too late to choose, until you're past the fork. */
export function turnTaken(route: Route, d: number, mps: number): Turn | null {
  if (!isTrip(route) || turnToChoose(route, d, mps)) return null;
  const next = route.turns.findIndex((t) => t.parts > d);
  const t: Turn | undefined = route.turns[(next < 0 ? route.turns.length : next) - 1];
  return t && d < Math.max(t.forks, t.parts + mps * TOLD_SEC) ? t : null;
}
