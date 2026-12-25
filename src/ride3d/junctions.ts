/**
 * The signs where the world's roads part (game/world/roads.ts): one post between the two, with an arm for each, pointing
 * the way it goes. No three.js here, so where they stand can be tested.
 */
import { routeAt, type Route } from '../game/routes';
import { worldRoads } from '../game/world/roads';
import { ROUND_NAMES, roundOf, type RoundId } from '../game/world/trip';

/** it stands this far from the middle of both roads: on the first of the grass between them (m) */
const CLEAR_M = 6.1;
/** no two roads run side by side for longer than this before they part (m) */
const LOOK_M = 220;

export interface JunctionSign {
  x: number;
  y: number;
  z: number;
  /** its front looks this way: at the riders coming up to it */
  ry: number;
  /** the distance along the road it's on where the other leaves (m) */
  d: number;
  arms: { round: RoundId; name: string; /** 1 right, -1 left */ side: 1 | -1 }[];
}

/** Those along one of the world's roads; no other route has any. */
export function junctionSigns(route: Route): JunctionSign[] {
  if (route.id !== 'world') return [];
  const { roads, exits } = worldRoads();
  return exits
    .filter((e) => roads[e.from].route === route)
    .map(({ from, to, d, side }) => {
      const off = roads[to].route;
      const start = routeAt(route, d);
      /** the middle between the two, `s` meters on, and how far it is from the middle of the nearer one */
      const between = (s: number) => {
        const [a, b] = [routeAt(route, d + s), routeAt(off, s)];
        const [x, z] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
        let clear = Infinity;
        for (let on = Math.max(0, s - 30); on < s + 30; on += 1) for (const p of [routeAt(route, d + on), routeAt(off, on)]) clear = Math.min(clear, Math.hypot(p.x - x, p.z - z));
        return { x, z, y: Math.min(a.y, b.y), clear };
      };
      let s = 0;
      while (s < LOOK_M && between(s).clear < CLEAR_M) s += 1;
      const { x, y, z } = between(s);
      const arm = (round: RoundId, to: 1 | -1) => ({ round, name: ROUND_NAMES[round], side: to });
      return { x, y, z, ry: Math.atan2(start.x - x, start.z - z), d, arms: [arm(roundOf(to), side), arm(roundOf(from), side === 1 ? -1 : 1)] };
    });
}
