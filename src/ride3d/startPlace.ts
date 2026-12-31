/**
 * What there is to see from where a ride begins. The pictures of the starts (startPictures.ts) are kept with a note of
 * this: once it's something else, they're out of date.
 */
import { routeAt } from '../game/routes';
import { RUN_UP_M, tripRoute, type StartId } from '../game/world/trip';
import { startShot } from './chase';
import type { Along } from './lands';
import { PICTURE_ASPECT } from './screen';

/** the road is noted every so far, for this far (m) */
const EVERY_M = 25;
const ROAD_M = 300;
/** and what stands within this of the rider (m) */
const NEAR_M = 250;

export const startRoad = (start: StartId) => tripRoute({ start, switched: [] });

/** The camera, a rider's place at each meter mark of the road ahead, and the landmarks nearby. `along`: the world's roads (lands.ts). */
export function seenFrom(start: StartId, along: Along[]) {
  const route = startRoad(start);
  const at = routeAt(route, -RUN_UP_M);
  const { pos, look, fov } = startShot(at);
  const spot = ({ x, y, z }: { x: number; y: number; z: number }) => [x, y, z].map((v) => v.toFixed(1)).join(' ');
  return {
    camera: `${spot(pos)} to ${spot(look)}, ${fov.toFixed(1)}° at ${PICTURE_ASPECT}`,
    road: Array.from({ length: ROAD_M / EVERY_M + 1 }, (_, i) => spot(routeAt(route, i * EVERY_M - RUN_UP_M))),
    landmarks: along
      .flatMap((a) => a.plan)
      .filter((o) => Math.hypot(o.x - at.x, o.z - at.z) - o.r < NEAR_M)
      .map((o) => `${o.kind} ${spot(o)}`)
      .sort(),
  };
}
export type Seen = Record<StartId, ReturnType<typeof seenFrom>>;
