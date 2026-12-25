/** Where the ways through the snow go, from the road to the doors of the buildings beside it. No three.js here. */
import { routeAt, type Route } from '../../game/routes';

/** a spot in front of a door, and the way out from it (a unit vector) */
export interface Door {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

export interface SnowPath {
  /** where it leaves the road, and on which side */
  d: number;
  side: 1 | -1;
  /** evenly spaced from the edge of the road to the door, with the way it goes there */
  line: { x: number; z: number; dx: number; dz: number }[];
  stepM: number;
  /** its start, from the middle of the road (m) */
  fromM: number;
}

/** half as wide as this, with the snow heaped up beside it (m) */
export const PATH_HALF_M = 2.2;
const FROM_M = 3.9;
const STEP_M = 0.5;
/** the plowed banks aren't dug through where they're lower than this share of their height */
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

/** `doors` come with roughly how far along the road they are; `bank` is how high the plowed snow is there, 0…1. */
export function planPaths(route: Route, doors: (Door & { d: number })[], bank: (d: number) => number): SnowPath[] {
  return doors.flatMap((door) => {
    const { d: by, l } = nearestAlong(route, door.x, door.z, door.d);
    const side = l > 0 ? 1 : -1;
    const road = routeAt(route, by);
    const along = (door.dx * road.dx + door.dz * road.dz) * Math.abs(l) * 0.5;
    const d = by + Math.min(ALONG_MAX_M, Math.max(-ALONG_MAX_M, along));
    if (bank(d) < BANK_FROM) return [];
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
    return [{ d, side, line, stepM: long / n, fromM: FROM_M } satisfies SnowPath];
  });
}

/** Is it on one of the paths, or within `margin` of it? */
export function onPath(paths: SnowPath[], x: number, z: number, margin = 0) {
  const r = PATH_HALF_M + margin;
  return paths.some(({ line, stepM }) => {
    const [{ x: sx, z: sz }] = line;
    if (Math.hypot(x - sx, z - sz) > line.length * stepM + r) return false;
    return line.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < r * r);
  });
}
