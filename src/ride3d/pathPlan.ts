/** Where the paths go, from the road to the doors of the buildings beside it. No three.js here. */
import { routeAt, type Route } from '../game/routes';

/**
 * What a path is made of: flagstones, cobbles or bricks with a curb, two wheel ruts, or stepping stones along a trodden way.
 */
export type Paving = 'flags' | 'cobbles' | 'brick' | 'track' | 'steps';

/** a spot in front of a door, and the way out from it (a unit vector) */
export interface Door {
  x: number;
  z: number;
  dx: number;
  dz: number;
  paving: Paving;
  /** the path ends in a paved round this wide from its middle, such as a village's well (m) */
  round?: number;
  /** it goes straight on from here, or from the round, this far: through a farm's gate, or to the village church (m) */
  on?: number;
}

export interface DoorPath {
  paving: Paving;
  /** dug through deep snow, with heaps along it */
  snow: boolean;
  /** a paved round at its end */
  round?: { x: number; z: number; r: number };
  /** it goes on from the round, not from the road */
  inner?: boolean;
  /** where it leaves the road, and on which side */
  d: number;
  side: 1 | -1;
  /** evenly spaced from the edge of the road to the door, with the way it goes there */
  line: { x: number; z: number; dx: number; dz: number }[];
  stepM: number;
  /** its start, from the middle of the road (m) */
  fromM: number;
}

/** half as wide as this, with what's beside it (m) */
export const PATH_HALF_M = 2.2;
/** no further from the road than this (m) */
const LONGEST_M = 115;
const POST_M = 5;
const FROM_M = 3.9;
const STEP_M = 0.5;
/** it's dug through snow where the plowed banks are higher than this share of their full height */
const BANK_FROM = 0.25;
/** a door that looks along the road has its path leave from further along, up to this far (m) */
const ALONG_MAX_M = 14;

/** How far along the road the spot is, starting the search from `d`, and how far right of it. */
export function nearestAlong(route: Route, x: number, z: number, d: number) {
  let l = 0;
  for (let i = 0; i < 5; i++) {
    const p = routeAt(route, d);
    l = (z - p.z) * p.dx - (x - p.x) * p.dz;
    d += (x - p.x) * p.dx + (z - p.z) * p.dz;
  }
  return { d, l };
}

/**
 * `doors` come with roughly how far along the road they are; `bank` is how high the plowed snow is there, 0…1; and `open`
 * says whether a path can go by a spot. A door gets none if something is in the way. `posts` are where something stands on
 * both sides of the road: no path comes out there.
 */
export function planPaths(route: Route, doors: (Door & { d: number })[], bank: (d: number) => number = () => 0, open: (x: number, z: number, door: Door) => boolean = () => true, posts: number[] = []): DoorPath[] {
  return doors.flatMap((door) => {
    const { d: by, l } = nearestAlong(route, door.x, door.z, door.d);
    const side = l > 0 ? 1 : -1;
    const road = routeAt(route, by);
    const along = (door.dx * road.dx + door.dz * road.dz) * Math.abs(l) * 0.5;
    let d = by + Math.min(ALONG_MAX_M, Math.max(-ALONG_MAX_M, along));
    for (const post of posts) if (Math.abs(d - post) < POST_M) d = post + (d < post ? -POST_M : POST_M);
    if (Math.abs(l) > LONGEST_M) return [];
    // straight out from the door, and square to the road where it meets it
    const p = routeAt(route, d);
    const [ox, oz] = [-p.dz * side, p.dx * side];
    const start = { x: p.x + ox * FROM_M, z: p.z + oz * FROM_M };
    const reach = Math.hypot(door.x - start.x, door.z - start.z) * 0.42;
    const curve = [start, { x: start.x + ox * reach, z: start.z + oz * reach }, { x: door.x + door.dx * reach, z: door.z + door.dz * reach }, door];
    const at = (t: number) => {
      const w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
      return { x: curve.reduce((sum, c, i) => sum + c.x * w[i], 0), z: curve.reduce((sum, c, i) => sum + c.z * w[i], 0) };
    };
    const fine = Array.from({ length: 401 }, (_, i) => at(i / 400));
    const upTo = [0];
    for (let i = 1; i < fine.length; i++) upTo.push(upTo[i - 1] + Math.hypot(fine[i].x - fine[i - 1].x, fine[i].z - fine[i - 1].z));
    const long = upTo[400];
    const n = Math.max(2, Math.round(long / STEP_M));
    let j = 1;
    const line = Array.from({ length: n + 1 }, (_, i) => {
      const s = (long * i) / n;
      while (j < 400 && upTo[j] < s) j++;
      const [a, b, t] = [fine[j - 1], fine[j], Math.min(1, (s - upTo[j - 1]) / (upTo[j] - upTo[j - 1]))];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len };
    });
    if (door.on && !door.round) {
      const m = Math.round(door.on / STEP_M);
      for (let i = 1; i <= m; i++) line.push({ x: door.x - (door.dx * door.on * i) / m, z: door.z - (door.dz * door.on * i) / m, dx: -door.dx, dz: -door.dz });
    }
    if (line.some((p) => !open(p.x, p.z, door))) return [];
    const { paving, round, on } = door;
    const snow = bank(d) >= BANK_FROM;
    const path: DoorPath = { d, side, line, stepM: long / n, fromM: FROM_M, paving, snow };
    if (!round) return [path];
    path.round = { x: door.x - door.dx * round, z: door.z - door.dz * round, r: round };
    if (!on) return [path];
    const m = Math.round(on / STEP_M);
    const past = Array.from({ length: m + 1 }, (_, i) => {
      const s = round * 2 - 0.2 + (on * i) / m;
      return { x: door.x - door.dx * s, z: door.z - door.dz * s, dx: -door.dx, dz: -door.dz };
    });
    return [path, { d, side, line: past, stepM: on / m, fromM: FROM_M, paving, snow, inner: true }];
  });
}

/** Is it on one of the paths, or within `margin` of it? */
export function onPath(paths: DoorPath[], x: number, z: number, margin = 0) {
  const r = PATH_HALF_M + margin;
  return paths.some(({ line, stepM, round }) => {
    if (round && Math.hypot(x - round.x, z - round.z) < round.r + margin + 0.4) return true;
    const [{ x: sx, z: sz }] = line;
    if (Math.hypot(x - sx, z - sz) > line.length * stepM + r) return false;
    return line.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r);
  });
}
