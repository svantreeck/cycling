/**
 * How far a rider leans over in a bend: the faster they go and the tighter it is the further, as on any bike. They lean
 * a little more than they'd have to when they're slow, or it would never show on a climb, and never as far as in a race.
 */
import { routeAt, type Route } from '../game/routes';

/** never further than this (radians) */
export const MOST_LEAN = (16 * Math.PI) / 180;
/** slower than this they lean as if they went faster than they do (m/s) */
const BRISK_MPS = 7;
/**
 * They begin to lean this long before a bend (s), or this far (m), whichever is further, and are upright again as much
 * after it, rolling over steadily all the while: at any spot it's the average of what the road asks for around it, what's
 * nearest most.
 */
const ROLL_SEC = 0.6;
const ROLL_M = 5;
/** the road is looked at in so many places each way */
const LOOKS = 4;
const GRAVITY = 9.81;

/** How far someone leans who rides at `mps` at distance d (radians), above 0 to the right. */
export function leanAt(route: Route, d: number, mps: number) {
  const as = mps < BRISK_MPS ? Math.sqrt(Math.max(0, mps) * BRISK_MPS) : mps;
  const every = Math.max(ROLL_M, mps * ROLL_SEC) / LOOKS;
  const way = Array.from({ length: LOOKS * 2 + 1 }, (_, i) => routeAt(route, d + (i - LOOKS) * every));
  let [sum, all] = [0, 0];
  for (let i = 1; i < way.length - 1; i++) {
    const [a, b] = [way[i - 1], way[i + 1]];
    // how sharply the road turns there, to the right (1/m), and how far over that takes them
    const bend = Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz) / (2 * every);
    const share = LOOKS - Math.abs(i - LOOKS);
    sum += share * Math.tanh(Math.atan((as * as * bend) / GRAVITY) / MOST_LEAN);
    all += share;
  }
  return (MOST_LEAN * sum) / all;
}
