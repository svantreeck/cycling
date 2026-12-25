/** Where the camera sits and what it looks at, for each camera view. */
import * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';
import type { CameraMode } from '../settings';

/** behind the rider, the view turns toward the road ahead by up to this much, however tight the corner (radians) */
const MAX_LEAD = 0.1;
/** never closer to the ground than this (m) */
const CLEAR_M = 1.5;

export interface Shot {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * What to look at from `cam`, at the height of `ahead`: past `rider`, turned a little toward `ahead`. On a gentle bend
 * that's all but `ahead` itself; in a tight one the rider stays in the middle of the view.
 */
export function follow(cam: THREE.Vector3, rider: THREE.Vector3, ahead: THREE.Vector3) {
  const yaw = (p: THREE.Vector3) => Math.atan2(p.x - cam.x, p.z - cam.z);
  const to = yaw(rider) + MAX_LEAD * Math.tanh(wrap(yaw(ahead) - yaw(rider)) / MAX_LEAD);
  const dist = Math.hypot(ahead.x - cam.x, ahead.z - cam.z);
  return new THREE.Vector3(cam.x + Math.sin(to) * dist, ahead.y, cam.z + Math.cos(to) * dist);
}

export function shotFor(mode: CameraMode, route: Route, heightAt: (x: number, z: number) => number, d: number): Shot {
  /** the spot `l` meters right of the road at `dd`, `up` above it */
  const pt = (dd: number, l: number, up: number) => {
    const p = routeAt(route, dd);
    const [x, z] = [p.x - p.dz * l, p.z + p.dx * l];
    // never inside a hill
    return new THREE.Vector3(x, Math.max(p.y + up, heightAt(x, z) + CLEAR_M), z);
  };
  /** from behind the rider, looking up to `on` meters ahead: less round a tight corner, where that's off to the side */
  const behind = (back: number, l: number, up: number, on: number, lookUp: number, fov: number): Shot => {
    const [a, b] = [routeAt(route, d - back), routeAt(route, d + on)];
    const straight = Math.hypot(a.x - b.x, a.z - b.z) / (back + on);
    const ahead = pt(d + on * Math.max(0.3, 1 - (1 - straight) * 2.2), 0, lookUp);
    const pos = pt(d - back, l, up);
    return { pos, look: follow(pos, pt(d, l, 0), ahead), fov };
  };
  switch (mode) {
    case 'flow':
      // a little higher and further back than 'low', so the power blocks behind the rider stay in view
      return behind(11, 0, 2.3, 30, 1.4, 64);
    case 'low':
      return behind(5.5, 0.35, 1.35, 45, 1.1, 68);
    case 'heli':
      return { pos: pt(d - 26, 18, 22), look: pt(d + 8, 0, 0), fov: 50 };
  }
}
