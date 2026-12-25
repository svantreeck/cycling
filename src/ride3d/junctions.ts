/**
 * The signposts before the world's junctions (game/world/roads.ts): one on the verge a little way before the roads part,
 * with an arm for each. They're part of the scenery: what there is to choose from is on the screen (JunctionCard.tsx).
 * No three.js here, so where they stand can be tested.
 */
import { routeAt, type Route } from '../game/routes';
import { worldRoads } from '../game/world/roads';
import { ROUND_NAMES, roundOf } from '../game/world/trip';

/** it stands this far before the junction, and this far from the middle of the road, on the side the other road goes off to (m) */
const BEFORE_M = 24;
const OUT_M = 5;

export interface JunctionSign {
  /** the distance along the road it's beside, and how far right of it (m) */
  d: number;
  l: number;
  x: number;
  y: number;
  z: number;
  /** its front looks this way: at the riders coming up to it */
  ry: number;
  arms: { name: string; /** 1 right, -1 left */ side: 1 | -1; /** does the road go straight on? */ on: boolean }[];
}

/** Those along one of the world's roads; no other route has any. */
export function junctionSigns(route: Route): JunctionSign[] {
  if (route.id !== 'world') return [];
  const { roads, exits } = worldRoads();
  return exits
    .filter((e) => roads[e.from].route === route)
    .map(({ from, to, d: at, side }) => {
      const [d, l] = [at - BEFORE_M, side * OUT_M];
      const p = routeAt(route, d);
      return {
        d,
        l,
        x: p.x - p.dz * l,
        y: p.y,
        z: p.z + p.dx * l,
        ry: Math.atan2(-p.dx, -p.dz),
        arms: [
          { name: ROUND_NAMES[roundOf(from)], side: side === 1 ? -1 : 1, on: true },
          { name: ROUND_NAMES[roundOf(to)], side, on: false },
        ],
      };
    });
}
