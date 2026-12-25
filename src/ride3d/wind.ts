/** A light wind: gusts cross the land the way the clouds go, and the trees and the grass bend as they pass. */
import * as THREE from 'three/webgpu';
import { extend } from './shaders';
import { dot, Fn, positionGeometry, positionLocal, referenceAttribute, sin, shared, vec2, type Val } from './tsl';

/** how far a treetop leans in a gust, for each meter of its crown's height, and the tip of a tuft of grass (m) */
const TREE_LEAN = 0.05;
const GRASS_LEAN_M = 0.2;
/** the height of a tuft of grass, or a flower (m) */
const GRASS_M = 0.6;

/** which way things lean at a spot, and how far, up to 1 */
const breeze = (at: Val, time: Val) => {
  const to = vec2(-0.94, -0.34);
  const along: Val = dot(at, to);
  const gust = sin(along.mul(0.045).sub(time.mul(0.62)).add(sin(dot(at, to.yx).mul(0.021)).mul(1.6))).mul(0.5).add(0.5);
  const rock = sin(along.mul(0.37).add(at.y.mul(0.6)).sub(time.mul(2.3)));
  return to.mul(gust.mul(0.8).add(0.2)).mul(rock.mul(0.38).add(0.62));
};

export class Wind {
  /** off on low graphics */
  readonly live = { on: true };
  private time = shared(0);
  private strength = shared(1);

  // three.js puts each copy of a shape in its place first, so these move it about in the world
  private treetop = this.bent((own) => own.element(1).xyz.length().mul(TREE_LEAN));
  private tuft = this.bent(() => GRASS_LEAN_M / GRASS_M ** 2);

  update(time: number) {
    this.time.value = time;
    this.strength.value = this.live.on ? 1 : 0;
  }

  /** a treetop, modeled 0…1 high: its foot stays where it is */
  tree<M extends THREE.Material>(mat: M) {
    return extend(mat, 'wind tree', { placed: this.treetop });
  }

  grass<M extends THREE.Material>(mat: M) {
    return extend(mat, 'wind grass', { placed: this.tuft });
  }

  /** `lean` is how many meters the top of an instanced shape 1 high goes when the breeze is 1 */
  private bent(lean: (own: Val) => Val) {
    return Fn(() => {
      const own = referenceAttribute('instanceMatrix', 'mat4');
      const p = positionLocal.toVar();
      p.xz.addAssign(breeze(own.element(3).xz, this.time).mul(positionGeometry.y.mul(positionGeometry.y).mul(this.strength).mul(lean(own))));
      return p;
    })();
  }
}
