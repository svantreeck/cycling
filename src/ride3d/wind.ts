/** A light wind: gusts cross the land the way the clouds go, and the trees and the grass bend as they pass. */
import * as THREE from 'three/webgpu';
import { extend } from './shaders';
import { dot, Fn, positionGeometry, positionLocal, referenceAttribute, sin, shared, vec2, type Val } from './tsl';

/** how far the tip of a tuft of grass leans in a gust (m) */
const GRASS_LEAN_M = 0.2;
/** the height of a tuft of grass, or a flower (m) */
const GRASS_M = 0.6;

/** which way the wind goes, x and z */
export const DOWNWIND = [-0.94, -0.34] as const;
const downwind = () => vec2(...DOWNWIND);
/** how hard it blows at a spot, 0…1 */
export const gustAt = (at: Val, time: Val): Val => {
  const to = downwind();
  return sin(dot(at, to).mul(0.045).sub(time.mul(0.62)).add(sin(dot(at, to.yx).mul(0.021)).mul(1.6))).mul(0.5).add(0.5);
};
/** the same, for whatever the graphics card doesn't work out itself */
export const gustOn = (x: number, z: number, time: number) => {
  const [a, b] = DOWNWIND;
  return Math.sin((x * a + z * b) * 0.045 - time * 0.62 + Math.sin((x * b + z * a) * 0.021) * 1.6) * 0.5 + 0.5;
};
/** which way things lean at a spot, and how far, up to 1 */
export const breeze = (at: Val, time: Val): Val => {
  const to = downwind();
  const along: Val = dot(at, to);
  const gust = gustAt(at, time);
  const rock = sin(along.mul(0.37).add(at.y.mul(0.6)).sub(time.mul(2.3)));
  return to.mul(gust.mul(0.8).add(0.2)).mul(rock.mul(0.38).add(0.62));
};

export class Wind {
  /** off on low graphics */
  readonly live = { on: true };
  readonly time = shared(0);
  readonly strength = shared(1);
  /** where you see it all from, x and z */
  readonly from = shared(new THREE.Vector2());

  /** a tuft of grass, bent in the world once three.js has put it in its place: its foot stays where it is */
  private tuft = Fn(() => {
    // each time it's asked for takes four of the sixteen things a corner can have
    const own = referenceAttribute('instanceMatrix', 'mat4');
    const p = positionLocal.toVar();
    p.xz.addAssign(breeze(own.element(3).xz, this.time).mul(positionGeometry.y.mul(positionGeometry.y).mul(this.strength).mul(GRASS_LEAN_M / GRASS_M ** 2)));
    return p;
  })();

  update(time: number, from?: THREE.Vector3) {
    if (from) this.from.value.set(from.x, from.z);
    this.time.value = time;
    this.strength.value = this.live.on ? 1 : 0;
  }

  grass<M extends THREE.Material>(mat: M) {
    return extend(mat, 'wind grass', { placed: this.tuft });
  }
}
