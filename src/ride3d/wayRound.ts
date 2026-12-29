/**
 * Tracks to the doors that no path can go to straight from the road, as a river or a railway lies between, or a neighbor:
 * from the nearest place where the land is open, or from another track, round what's in the way. No three.js here.
 */
import { routeAt, type Route } from '../game/routes';
import { FROM_M, nearestAlong, rounded, upToDoor, type Door, type DoorPath, type Point, type Spot } from './pathPlan';
import type { Steps } from './steps';

/** a landmark, the ground it keeps to itself, and its door */
export interface Remote {
  door: Door;
  x: number;
  z: number;
  r: number;
  /** roughly how far along the road it is */
  d: number;
}

/** what a track needs to know of the land */
export interface Country {
  /** can a track to `to` go there? Its own ground is always open */
  open: (x: number, z: number, to: Remote) => boolean;
  /** can one come out on the road at d? */
  comesOut: (d: number) => boolean;
  offRoad: (x: number, z: number) => number;
  heightAt: (x: number, z: number) => number;
}

/** a door further from the road than this is only there to be looked at (m) */
export const OUT_OF_REACH_M = 200;
/** no track leaves the road further along it than this, or costs more: as much as so many meters on the level (m) */
const ALONG_MAX_M = 700;
const COST_MAX_M = 900;
/** the road is searched in steps like these, and the land in squares like these (m) */
const ALONG_STEP_M = 10;
const STEP_M = 6;
/** so many of those are looked at before the page can draw */
const AT_ONCE = 200;
/** straight out from the road this far, and from there on no nearer to any (m) */
const OUT_M = 22;
const OFF_ROAD_M = 20;
/** no steeper than this between two squares, nor than this anywhere in the end; and what a slope adds to the cost, times how steep it is */
const STEEP = 0.16;
const STEEPEST = 0.26;
const STEEP_COST = 4;
/** it comes up to a landmark's ground this far outside it, and changes from a track into the door's own paving this far on, where there's room (m) */
const BESIDE_M = 2;
const PAVED_FROM_M = 6;
const PAVED_LEAST_M = 5;
/** where it turns in to the door, it may cut the corner by this much (m) */
const INTO_M = 6;
/** wide bends if they fit, or else tighter ones (m) */
const BENDS_M = [36, 18, 8, 4];
/** no cart goes dead straight: every so often a long stretch leans to one side, and then to the other (m) */
const SWAY_EVERY_M = 60;
const SWAY_M = 5;

/** where a track can begin: straight out from the road at d, or at a spot on another */
interface Start extends Point {
  d?: number;
}

const apart = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z);

/** Where the land first opens up along the road, both ways from a door, all the way out as far as that is. */
function startsBy(route: Route, { door, d }: Remote, open: (x: number, z: number) => boolean, { comesOut, offRoad }: Country): Start[] {
  const { d: by, l } = nearestAlong(route, door.x, door.z, d);
  const at = (d: number, out: number) => {
    const p = routeAt(route, d);
    return { x: p.x - p.dz * out * Math.sign(l), z: p.z + p.dx * out * Math.sign(l) };
  };
  const free = (d: number) => {
    if ((route.open && (d < OUT_M || d > route.lengthM - OUT_M)) || !comesOut(d)) return false;
    const out = at(d, OUT_M);
    if (offRoad(out.x, out.z) < OFF_ROAD_M) return false;
    for (let m = FROM_M + 2; m < Math.max(Math.abs(l), OUT_M); m += STEP_M) {
      const { x, z } = at(d, m);
      if (!open(x, z)) return false;
    }
    return true;
  };
  return [1, -1].flatMap((way) => {
    const starts: Start[] = [];
    let was = false;
    for (let m = 0; m <= ALONG_MAX_M; m += ALONG_STEP_M) {
      const is = free(by + way * m);
      if (is && !was) starts.push({ ...at(by + way * m, OUT_M), d: by + way * m });
      was = is;
    }
    return starts;
  });
}

/** a square the search has come to */
interface Stop extends Point {
  i: number;
  j: number;
  y: number;
  cost: number;
  /** the start that's nearest to it, and where it was come to from */
  start: Start;
  last?: Stop;
}
const ROUND = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => [i, j])).filter(([i, j]) => i || j);

/** The best way over open land to `from` from whichever start is handiest: the squares it goes by, that start first. */
function* search(from: Point, starts: Start[], open: (x: number, z: number) => boolean, heightAt: Country['heightAt']): Steps<[Start, ...Point[]] | null> {
  const nearest = (p: Point) => starts.reduce((best, s) => (apart(p, s) < apart(p, best) ? s : best));
  /** the least it costs to get to each square, or nothing where it can't be; and those still to go on from, by what the whole way would come to */
  const least = new Map<number, number>();
  const queue: Stop[][] = [];
  const wait = (s: Omit<Stop, 'start'>) => {
    const start = nearest(s);
    (queue[Math.floor(s.cost + apart(s, start))] ??= []).push({ ...s, start });
  };
  wait({ ...from, i: 0, j: 0, y: heightAt(from.x, from.z), cost: 0 });
  let been = 0;
  for (let all = 0; all < COST_MAX_M; all++)
    for (let s; (s = queue[all]?.pop()); ) {
      if (++been % AT_ONCE === 0) yield;
      const { start } = s;
      if (apart(s, start) < STEP_M) {
        const way: [Start, ...Point[]] = [start];
        for (let p: Stop | undefined = s; p; p = p.last) way.push({ x: p.x, z: p.z });
        return way;
      }
      if (s.cost > (least.get(key(s.i, s.j)) ?? 0)) continue;
      for (const [di, dj] of ROUND) {
        const [i, j] = [s.i + di, s.j + dj];
        const had = least.get(key(i, j));
        const long = Math.hypot(di, dj) * STEP_M;
        if (had !== undefined && s.cost + long >= had) continue;
        const [x, z] = [from.x + i * STEP_M, from.z + j * STEP_M];
        if (had === undefined && !open(x, z)) {
          least.set(key(i, j), 0);
          continue;
        }
        const y = heightAt(x, z);
        const steep = Math.abs(y - s.y) / long;
        const cost = s.cost + long * (1 + steep * STEEP_COST);
        if (steep > STEEP || (had !== undefined && cost >= had)) continue;
        least.set(key(i, j), cost);
        wait({ i, j, x, z, y, cost, last: s });
      }
    }
  return null;
}
const key = (i: number, j: number) => (i + 5000) * 10_007 + j + 5000;

/** Only the corners it needs: from each, straight on for as long as nothing's in the way and it isn't steep. */
function corners<P extends Point>(way: P[], open: (x: number, z: number) => boolean, heightAt: Country['heightAt']): P[] {
  const clear = (a: Point, b: Point) => {
    const n = Math.ceil(apart(a, b) / STEP_M);
    let was = heightAt(a.x, a.z);
    for (let i = 1; i <= n; i++) {
      const [x, z] = [a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n];
      const y = heightAt(x, z);
      if (Math.abs(y - was) / (apart(a, b) / n) > STEEP || !open(x, z)) return false;
      was = y;
    }
    return true;
  };
  const out = [way[0]];
  for (let i = 0; i < way.length - 1; ) {
    let j = i + 1;
    for (const hop of [8, 2, 1]) while (j + hop < way.length && clear(way[i], way[j + hop])) j += hop;
    out.push(way[(i = j)]);
  }
  return out;
}

const swaying = (corners: Point[]) =>
  corners.flatMap((b, i) => {
    if (!i) return [b];
    const a = corners[i - 1];
    const long = apart(a, b);
    const n = Math.floor(long / SWAY_EVERY_M);
    const between = Array.from({ length: Math.max(0, n - 1) }, (_, k) => {
      const [t, off] = [(k + 1) / n, ((k % 2 ? -1 : 1) * SWAY_M) / long];
      return { x: a.x + (b.x - a.x) * t - (b.z - a.z) * off, z: a.z + (b.z - a.z) * t + (b.x - a.x) * off };
    });
    return [...between, b];
  });

/** The track to a landmark from whichever of the `starts` is handiest, and what's paved of it, if there's a way. */
function* trackTo(route: Route, to: Remote, land: Country, starts: Start[]): Steps<DoorPath[] | null> {
  const { door } = to;
  const { heightAt } = land;
  // straight out from the door as far as the edge of its ground, and round that
  const from = (m: number) => ({ x: door.x + door.dx * m, z: door.z + door.dz * m });
  let out = 0;
  while (apart(from(out), to) < to.r + BESIDE_M) out++;
  const open = (x: number, z: number) => land.open(x, z, to) && apart({ x, z }, to) > to.r && land.offRoad(x, z) > OFF_ROAD_M;
  const way = starts.length ? yield* search(from(out), starts, open, heightAt) : null;
  if (!way) return null;
  yield;
  const { d } = way[0];
  const paved = door.paving !== 'track' && out - PAVED_FROM_M >= PAVED_LEAST_M ? out - PAVED_FROM_M : 0;
  // a track that goes on through a gate is straight from the door on
  const by = [...corners(way, open, heightAt), from(paved), ...(!paved && door.on && !door.round ? [from(-door.on)] : [])];
  if (d !== undefined) {
    const road = routeAt(route, d);
    const side = Math.sign((by[0].z - road.z) * road.dx - (by[0].x - road.x) * road.dz);
    by.unshift({ x: road.x - road.dz * FROM_M * side, z: road.z + road.dx * FROM_M * side });
  }
  // on its own ground it only goes straight to the door
  const astray = (p: Point) => apart(p, to) < to.r - 0.5 && Math.abs((p.x - door.x) * door.dz - (p.z - door.z) * door.dx) > INTO_M;
  const steep = (line: Spot[], stepM: number) => line.some((p, i) => i >= 8 && Math.abs(heightAt(p.x, p.z) - heightAt(line[i - 8].x, line[i - 8].z)) > STEEPEST * 8 * stepM);
  for (const turns of [swaying(by), by])
    for (const bend of BENDS_M) {
      const { line, stepM } = rounded(turns, bend);
      if (steep(line, stepM) || line.some((p, i) => i % 4 === 0 && (astray(p) || !land.open(p.x, p.z, to)))) continue;
      const { l } = nearestAlong(route, line[0].x, line[0].z, d ?? to.d);
      const track: DoorPath = { d: d ?? to.d, side: l > 0 ? 1 : -1, line, stepM, fromM: Math.abs(l), paving: 'track', snow: false, inner: d === undefined, open: [d !== undefined, !paved] };
      if (!paved) return upToDoor(door, track);
      const n = Math.round(paved / 0.5);
      const straight = Array.from({ length: n + 1 }, (_, i): Spot => ({ ...from(paved * (1 - i / n)), dx: -door.dx, dz: -door.dz }));
      return [track, ...upToDoor(door, { ...track, line: straight, stepM: paved / n, paving: door.paving, inner: true, open: undefined })];
    }
  return null;
}

/** Tracks to as many of these as there's a way to. */
export function* planTracks(route: Route, remotes: Remote[], land: Country): Steps<DoorPath[]> {
  const tracks: DoorPath[] = [];
  let left: { to: Remote; starts: Start[]; off: number }[] = [];
  for (const to of remotes) {
    if (Math.abs(nearestAlong(route, to.door.x, to.door.z, to.d).l) > OUT_OF_REACH_M) continue;
    const starts = startsBy(route, to, (x, z) => land.open(x, z, to), land);
    left.push({ to, starts, off: Math.min(...starts.map((s) => apart(s, to))) });
    yield;
  }
  // the nearest to a start first: the others may join its track
  left.sort((a, b) => a.off - b.off || 0);
  for (let had = -1; had < tracks.length; ) {
    had = tracks.length;
    const without: typeof left = [];
    for (const it of left) {
      const others = tracks.filter((t) => t.paving === 'track').flatMap(({ line }) => line.filter((p, i) => i % 20 === 0 && apart(p, it.to) < COST_MAX_M));
      const found = yield* trackTo(route, it.to, land, [...it.starts, ...others]);
      if (found) tracks.push(...found);
      else without.push(it);
    }
    left = without;
  }
  return tracks;
}
