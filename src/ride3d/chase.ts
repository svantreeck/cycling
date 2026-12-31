/**
 * Where the camera sits and what it looks at. There's one view, from behind the rider, and it can be eased away from there
 * (moments.ts): higher, to look over a junction, or closer and round the rider, while they're standing still.
 *
 * It's framed by the screen: the rider's wheels stand just above the numbers at its bottom, wherever those begin, and stay
 * there uphill, downhill and round every corner.
 */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';

/**
 * So far behind the rider and over the road (m), taking in so much from top to bottom (degrees): as near as it can be and
 * still see past them what's painted on the road. It turns toward the road so far ahead (m).
 */
const RIDING = { back: 8.5, up: 3.3, fov: 64, on: 30 };
/** over a junction it's so much higher (m) */
const RISE_UP_M = 3.6;
/**
 * Round the rider it stays over the road they stand on, whose edges are 3.5 m from its middle: walls, houses, crowds and
 * trees are all past those, and there's always room under a bridge. So it goes along an ellipse, so far behind and ahead of
 * them and so far to each side (m), lower in front of them than behind.
 */
const ROUND = { long: 5.4, side: 3.15, up: 1.55, lower: 0.45, fov: 50 };
/** from the side there's to be this much room for the bike, end to end (m) */
const BIKE_ROOM_M = 2.3;

/** the wheel that's nearer is so far from the middle of the bike (m), and stands this far above the numbers, as a share of the screen's height */
const WHEEL_M = 0.52;
const ABOVE = 0.01;
/** behind the rider, the view turns toward the road ahead by up to this much, however tight the corner (radians) */
const MAX_LEAD = 0.1;
/**
 * And it tips toward where the road falls away or begins to climb, by this share of that, but no more than so much
 * (radians): hardly upward, as that brings the rider down to the numbers.
 */
const TIPS = { share: 0.6, down: 0.06, up: 0.012 };
/** never closer to the ground than this, or than that beside the rider (m) */
const CLEAR_M = 1.5;
const CLEAR_BY_M = 0.6;

/** What a screen leaves for the rider: places on it go from its top (0) to its bottom (1). */
export interface Room {
  /** where the numbers at its bottom begin */
  numbers: number;
  /** how low the rider may come between those over a junction: no lower than that where they fill the width */
  between: number;
}
/** an iPad's, held sideways */
export const ROOM: Room = { numbers: 0.78, between: 0.85 };

export interface Shot {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

/** What eases the camera away from its place behind the rider; all 0 is right there. */
export interface Away {
  /** risen over a junction, 0…1 */
  rise: number;
  /** how close it has come to go round the rider, 0…1, and how far round it is: the angle from behind them, to their right (radians) */
  close: number;
  round: number;
}
export const STAYS: Away = { rise: 0, close: 0, round: 0 };

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** as much as it says at first, but never more than `most` */
const upTo = (most: number, x: number) => most * Math.tanh(x / most);
const RAD = Math.PI / 180;

/**
 * Which way to look from `cam`: at `rider`, turned a little toward `ahead`. On a gentle bend that's all but `ahead` itself;
 * in a tight one the rider stays in the middle of the view.
 */
export function follow(cam: THREE.Vector3, rider: THREE.Vector3, ahead: THREE.Vector3, lead = MAX_LEAD): number {
  const yaw = (p: THREE.Vector3) => Math.atan2(p.x - cam.x, p.z - cam.z);
  return yaw(rider) + (lead && upTo(lead, wrap(yaw(ahead) - yaw(rider))));
}

/** `aspect`: how wide the screen is for its height. */
export function shotFor(route: Route, heightAt: (x: number, z: number) => number, d: number, aspect: number, { numbers, between }: Room = ROOM, { rise, close, round }: Away = STAYS): Shot {
  /** the spot `l` meters right of the road at `dd`, on it */
  const on = (dd: number, l = 0) => {
    const p = routeAt(route, dd);
    return new THREE.Vector3(p.x - p.dz * l, p.y, p.z + p.dx * l);
  };
  const far = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
  const rider = on(d);
  const before = on(d - RIDING.back);
  // up to `on` meters ahead: less round a tight corner, where that's off to the side
  const straight = far(before, on(d + RIDING.on)) / (RIDING.back + RIDING.on);
  const ahead = on(d + RIDING.on * Math.max(0.3, 1 - (1 - straight) * 2.2));

  const pos = on(d - mix(RIDING.back, ROUND.long, close) * Math.cos(round), ROUND.side * Math.sin(round));
  const high = mix(RIDING.up + RISE_UP_M * rise, ROUND.up + ROUND.lower * Math.cos(round), close);
  // never inside a hill
  pos.y = Math.max(pos.y + high, heightAt(pos.x, pos.z) + mix(CLEAR_M, CLEAR_BY_M, close));

  const roundFov = Math.max(ROUND.fov, (2 * Math.atan(BIKE_ROOM_M / 2 / ROUND.side / aspect)) / RAD);
  const fov = mix(RIDING.fov, roundFov, close);
  const yaw = follow(pos, rider, ahead, MAX_LEAD * (1 - close));
  // how far down the wheels are from level, less how far they're to be from the middle of the screen
  const wheels = mix(numbers - ABOVE, between, rise);
  const slope = (a: THREE.Vector3, b: THREE.Vector3) => Math.atan2(b.y - a.y, far(a, b));
  const down = -slope(pos, on(d - WHEEL_M * Math.cos(round))) - Math.atan((2 * wheels - 1) * Math.tan((fov * RAD) / 2));
  const bends = (slope(rider, ahead) - slope(before, rider)) * TIPS.share * (1 - close);
  const pitch = upTo(bends > 0 ? TIPS.up : TIPS.down, bends) - down;
  const reach = RIDING.back + RIDING.on;
  return { pos, look: new THREE.Vector3(pos.x + Math.sin(yaw) * reach, pos.y + Math.tan(pitch) * reach, pos.z + Math.cos(yaw) * reach), fov };
}
