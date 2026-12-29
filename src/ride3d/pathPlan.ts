/** Where the paths go, from the road to the doors of the buildings beside it. No three.js here. */
import { routeAt, type Route } from '../game/routes';

/**
 * What a path is made of: flagstones, cobbles, bricks or Jadewater's slabs with a curb, a village lane's cobbles without one,
 * two wheel ruts, or stepping stones along a trodden way.
 */
export type Paving = 'flags' | 'cobbles' | 'brick' | 'slabs' | 'lane' | 'track' | 'steps';

export interface Point {
  x: number;
  z: number;
}

/** a spot, and a way to go from it (a unit vector) */
export interface Spot extends Point {
  dx: number;
  dz: number;
}

/** what a path can have besides its paving */
interface Dress {
  /** half as wide as this, if not as wide as others of its paving (m) */
  half?: number;
  /** something to go in by, a few steps from the road: a red gate, or one with a small roof */
  gate?: 'torii' | 'roofed';
  /** a grand one has its lanterns two by two */
  grand?: boolean;
  /** the last of its lanterns is this far from the door, where there are some already (m) */
  dark?: number;
  /** drawn in one with the path before it, as they're always seen together */
  joined?: boolean;
  /** if its start and its end lie in the open, where they go into the ground: else it's the start of one from the road, and the end of a track */
  open?: [start: boolean, end: boolean];
}

/** a spot in front of a door, and the way out from it */
export interface Door extends Spot, Dress {
  paving: Paving;
  /** the path ends in a paved round this wide from its middle, such as a village's well (m) */
  round?: number;
  /** it goes straight on from here, or from the round, this far: through a farm's gate, or to the village church (m) */
  on?: number;
}

/** a way from one spot to another beside the road, both looking the way it goes: along a fence, or on round a corner */
export interface Walk extends Dress {
  from: Spot;
  to: Spot;
  paving: Paving;
}

/** likewise, but straight from corner to corner */
export interface Lane extends Dress {
  corners: Point[];
  /** how far before and after a corner it starts to turn and is done, at most (m) */
  bend: number;
  paving: Paving;
}

export interface DoorPath extends Dress {
  paving: Paving;
  /** dug through deep snow, with heaps along it */
  snow: boolean;
  /** a paved round at its end */
  round?: { x: number; z: number; r: number };
  /** it goes on from the round or from another path, not from the road */
  inner?: boolean;
  /** where it leaves the road, and on which side */
  d: number;
  side: 1 | -1;
  /** evenly spaced from the edge of the road to the door, with the way it goes there */
  line: Spot[];
  stepM: number;
  /** its start, from the middle of the road (m) */
  fromM: number;
  /** on a bank of earth it's this high at so far along it, wherever the ground isn't (railWays.ts) */
  up?: (s: number) => number;
  /** it goes over a railway on boards: where along that, and how far along the path (m) */
  over?: { s: number; at: number };
}

/** half as wide as this, with what's beside it (m) */
export const PATH_HALF_M = 2.2;
/** and beyond the paving of a wide one (m) */
const EDGE_M = 0.7;
/** no further from the road than this (m) */
const LONGEST_M = 115;
const POST_M = 5;
export const FROM_M = 3.9;
const STEP_M = 0.5;
/** it's dug through snow where the plowed banks are higher than this share of their full height */
const BANK_FROM = 0.25;
/** a door that looks along the road has its path leave from further along, up to this far (m) */
const ALONG_MAX_M = 14;

/** how far from a path's end its curve is still straight, as a share of how far apart its ends are */
const STRAIGHT = 0.42;

/** Spots evenly spaced along a line that's drawn finely, with the way it goes there, and how far apart those are. */
export function evenly(fine: Point[]) {
  const upTo = [0];
  for (let i = 1; i < fine.length; i++) upTo.push(upTo[i - 1] + Math.hypot(fine[i].x - fine[i - 1].x, fine[i].z - fine[i - 1].z));
  const last = fine.length - 1;
  const long = upTo[last];
  const n = Math.max(2, Math.round(long / STEP_M));
  let j = 1;
  const line = Array.from({ length: n + 1 }, (_, i): Spot => {
    const s = (long * i) / n;
    while (j < last && upTo[j] < s) j++;
    const [a, b, t] = [fine[j - 1], fine[j], Math.min(1, (s - upTo[j - 1]) / (upTo[j] - upTo[j - 1]))];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len };
  });
  return { line, stepM: long / n };
}

/** A smooth way from `a`, going as that looks, to `b`, coming in as that does, drawn finely. */
export function curve(a: Spot, b: Spot) {
  const reach = Math.hypot(b.x - a.x, b.z - a.z) * STRAIGHT;
  const by = [a, { x: a.x + a.dx * reach, z: a.z + a.dz * reach }, { x: b.x - b.dx * reach, z: b.z - b.dz * reach }, b];
  return Array.from({ length: 401 }, (_, i): Point => {
    const t = i / 400;
    const w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
    return { x: by.reduce((sum, c, i) => sum + c.x * w[i], 0), z: by.reduce((sum, c, i) => sum + c.z * w[i], 0) };
  });
}
const curved = (a: Spot, b: Spot) => evenly(curve(a, b));

/** of the stretch before a corner, and of the one after, this much can be in the bend: the last may turn right up to a gate */
const BENT = 0.5;
const BENT_LAST = 0.8;

/** A way from corner to corner, with those rounded off. */
export function rounded(corners: Point[], bend: number) {
  const last = corners.length - 1;
  const fine = [corners[0]];
  for (let i = 1; i < last; i++) {
    const [a, b, c] = [corners[i - 1], corners[i], corners[i + 1]];
    const [before, after] = [a, c].map((o) => Math.hypot(o.x - b.x, o.z - b.z));
    const r = Math.min(bend, before * BENT, after * (i + 1 === last ? BENT_LAST : BENT));
    const [from, to] = [[a, r / before] as const, [c, r / after] as const].map(([o, t]) => ({ x: b.x + (o.x - b.x) * t, z: b.z + (o.z - b.z) * t }));
    for (let k = 0; k <= 16; k++) {
      const t = k / 16;
      const w = [(1 - t) ** 2, 2 * t * (1 - t), t * t];
      fine.push({ x: from.x * w[0] + b.x * w[1] + to.x * w[2], z: from.z * w[0] + b.z * w[1] + to.z * w[2] });
    }
  }
  return evenly([...fine, corners[last]]);
}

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
    const { line, stepM } = curved({ x: p.x + ox * FROM_M, z: p.z + oz * FROM_M, dx: ox, dz: oz }, { x: door.x, z: door.z, dx: -door.dx, dz: -door.dz });
    if (door.on && !door.round) {
      const m = Math.round(door.on / STEP_M);
      for (let i = 1; i <= m; i++) line.push({ x: door.x - (door.dx * door.on * i) / m, z: door.z - (door.dz * door.on * i) / m, dx: -door.dx, dz: -door.dz });
    }
    if (line.some((p) => !open(p.x, p.z, door))) return [];
    const { paving, half, gate, grand, dark, open: ends } = door;
    return upToDoor(door, { d, side, line, stepM, fromM: FROM_M, paving, snow: bank(d) >= BANK_FROM, half, gate, grand, dark, open: ends });
  });
}

/** The path that ends at a door, with the round there, if it has one, and what goes on from that. */
export function upToDoor({ x, z, dx, dz, round, on }: Door, path: DoorPath): DoorPath[] {
  if (!round) return [path];
  const whole = { ...path, round: { x: x - dx * round, z: z - dz * round, r: round } };
  if (!on) return [whole];
  const m = Math.round(on / STEP_M);
  const past = Array.from({ length: m + 1 }, (_, i) => {
    const s = round * 2 - 0.2 + (on * i) / m;
    return { x: x - dx * s, z: z - dz * s, dx: -dx, dz: -dz };
  });
  const { d, side, fromM, paving, snow } = path;
  return [whole, { d, side, line: past, stepM: on / m, fromM, paving, snow, inner: true }];
}

/** The ways between spots beside the road at d, which don't come out on it. */
export function planWalks(route: Route, walks: (Walk & { d: number })[]): DoorPath[] {
  return walks.map(({ from, to, d, ...dress }) => {
    const { l } = nearestAlong(route, from.x, from.z, d);
    return { d, side: l > 0 ? 1 : -1, ...curved(from, to), fromM: Math.abs(l), snow: false, inner: true, ...dress };
  });
}

/** Likewise those that go from corner to corner. */
export function planLanes(route: Route, lanes: (Lane & { d: number })[]): DoorPath[] {
  return lanes.map(({ corners, bend, d, ...dress }) => {
    const { l } = nearestAlong(route, corners[0].x, corners[0].z, d);
    return { d, side: l > 0 ? 1 : -1, ...rounded(corners, bend), fromM: Math.abs(l), snow: false, inner: true, ...dress };
  });
}

/** no two spots of a line that follow each other are further apart than this (m) */
const SPACED_M = 0.65;

/** Is it on one of the paths, or within `margin` of it? */
export function onPath(paths: DoorPath[], x: number, z: number, margin = 0) {
  return paths.some(({ line, round, half = 0 }) => {
    const r = Math.max(PATH_HALF_M, half + EDGE_M) + margin;
    if (round && Math.hypot(x - round.x, z - round.z) < round.r + margin + 0.4) return true;
    // from a spot that's far off, none of the next ones can be near
    for (let i = 0; i < line.length; ) {
      const off = Math.sqrt((line[i].x - x) ** 2 + (line[i].z - z) ** 2);
      if (off < r) return true;
      i += Math.max(1, Math.floor((off - r) / SPACED_M));
    }
    return false;
  });
}
