/**
 * The paths that have to do with Hollowbrook's railway: from the road to its platforms, round the buffers where the line
 * ends there, and over the rails, on boards, to what lies behind it. No three.js here.
 */
import { routeAt, type Route } from '../game/routes';
import { curve, evenly, FROM_M, nearestAlong, rounded, type Door, type DoorPath, type Point } from './pathPlan';
import { PLATFORM, type Rail, type StationAt } from './rail';

/** half the way over the rails that's boards, from the middle of the track (m) */
export const BOARDS_M = 2.3;
/** the way round the end of the line comes to the platform this far from the track, clear of the signal box; and how wide its bend is (m) */
export const ROUND_OUT_M = 11.4;
const ROUND_BEND_M = 8;
/** how steep the banks are that take a path up to a platform, and up to the rails */
const TO_PLATFORM = 0.1;
const TO_RAILS = 0.14;
/** past the rails it goes straight on this far, off the line's own bank, and a door is at least so much further (m) */
const OFF_BANK_M = 8;
const DOOR_FROM_M = 14;
/** it goes over right by the door, or a little to one side of that if something stands there (m) */
const ASIDE_M = [0, 5, -5, 10, -10, 16, -16, 22, -22];

/** where a way that crosses the line at s leaves the road, square to that */
function edgeBy(route: Route, { x, z }: Point, by: number) {
  const { d, l } = nearestAlong(route, x, z, by);
  const side: 1 | -1 = l > 0 ? 1 : -1;
  const p = routeAt(route, d);
  return { d, side, y: p.y, edge: { x: p.x - p.dz * side * FROM_M, z: p.z + p.dx * side * FROM_M } };
}

/** From the road to a platform: over the rails by the end of it, or round the end of the line and up its other end. */
function wayTo(route: Route, rail: Rail, o: StationAt): DoorPath {
  const at = (s: number, out: number) => {
    const p = rail.onward(s);
    return { x: p.x - p.dz * o.side * out, y: p.y, z: p.z + p.dx * o.side * out };
  };
  const { d, side, y, edge } = edgeBy(route, at(o.way, 0), o.d + o.way - o.s);
  const own = { d, side, fromM: FROM_M, paving: 'brick' as const, snow: false, open: [true, false] as [boolean, boolean] };
  if (!o.end) {
    // level all the way, on a bank between the two
    const { line, stepM } = evenly([edge, at(o.way, -BOARDS_M)]);
    const long = (line.length - 1) * stepM;
    const { y: rails } = at(o.way, 0);
    return { ...own, line, stepM, up: line.map((_, i) => y + ((rails - y) * i * stepM) / long), over: { s: o.way, at: long + BOARDS_M } };
  }
  const top = at(o.s + o.end * PLATFORM.half, ROUND_OUT_M);
  const { line, stepM } = rounded([edge, at(o.way, ROUND_OUT_M), top], ROUND_BEND_M);
  const long = (line.length - 1) * stepM;
  return { ...own, line, stepM, up: line.map((_, i) => top.y + PLATFORM.top - (long - i * stepM) * TO_PLATFORM) };
}
export const waysToStations = (route: Route, rail: Rail) => rail.stations.map((o) => wayTo(route, rail, o));

/**
 * From the road over the line to a door behind that, if it's behind it and there's a place to go over near it. `free` says
 * whether one can at s along the line, and `open` whether a path can go by a spot.
 */
export function wayOver(route: Route, rail: Rail, door: Door & { d: number }, free: (s: number) => boolean, open: (x: number, z: number) => boolean): DoorPath | null {
  const { d: by, l } = nearestAlong(route, door.x, door.z, door.d);
  for (const aside of ASIDE_M) {
    const s = rail.sAt(by) + aside;
    const track = rail.at(s);
    const { d, side, edge } = edgeBy(route, track, by);
    const off = Math.hypot(track.x - edge.x, track.z - edge.z);
    if (side * l < off + FROM_M + DOOR_FROM_M || !free(s)) continue;
    // straight on across the line until it's off the bank of that
    const out = { dx: (track.x - edge.x) / off, dz: (track.z - edge.z) / off };
    const from = { x: track.x + out.dx * OFF_BANK_M, z: track.z + out.dz * OFF_BANK_M, ...out };
    const { line, stepM } = evenly([edge, ...curve(from, { x: door.x, z: door.z, dx: -door.dx, dz: -door.dz })]);
    if (!line.every((p) => open(p.x, p.z))) continue;
    const { paving, half, gate, grand, dark } = door;
    const up = line.map((_, i) => track.y - Math.max(0, Math.abs(i * stepM - off) - BOARDS_M) * TO_RAILS);
    return { d, side, line, stepM, fromM: FROM_M, paving, snow: false, half, gate, grand, dark, up, over: { s, at: off } };
  }
  return null;
}
