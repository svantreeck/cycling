/** A light wind: gusts cross the land the way the clouds go, and the trees and the grass bend as they pass. */
import * as THREE from 'three/webgpu';
import { extend } from './shaders';
import { attribute, distance, dot, Fn, positionGeometry, positionLocal, referenceAttribute, sin, shared, smoothstep, vec2, vec4, type Val } from './tsl';

/** how far a treetop leans in a gust, for each meter of its crown's height, and the tip of a tuft of grass (m) */
const TREE_LEAN = 0.05;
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
const breeze = (at: Val, time: Val) => {
  const to = downwind();
  const along: Val = dot(at, to);
  const gust = gustAt(at, time);
  const rock = sin(along.mul(0.37).add(at.y.mul(0.6)).sub(time.mul(2.3)));
  return to.mul(gust.mul(0.8).add(0.2)).mul(rock.mul(0.38).add(0.62));
};

/** how far a treetop goes, by where the tree is */
const treetop = (own: Val) => own.element(1).xyz.length().mul(TREE_LEAN);

export class Wind {
  /** off on low graphics */
  readonly live = { on: true };
  private time = shared(0);
  private strength = shared(1);
  private from = shared(new THREE.Vector2());

  // three.js puts each copy of a shape in its place first, so these move it about in the world
  private treetop = this.bent(treetop);
  private tuft = this.bent(() => GRASS_LEAN_M / GRASS_M ** 2);

  /** `from` is where you see it all from */
  update(time: number, from?: THREE.Vector3) {
    if (from) this.from.value.set(from.x, from.z);
    this.time.value = time;
    this.strength.value = this.live.on ? 1 : 0;
  }

  /** a treetop, modeled 0…1 high: its foot stays where it is */
  tree<M extends THREE.Material>(mat: M) {
    return extend(mat, 'wind tree', { placed: this.treetop });
  }

  /** The same for one with an attribute `folded`, where each of its corners is from the second distance on; in between they move to their own (m). */
  unfolding<M extends THREE.Material>(mat: M, [near, far]: readonly [number, number]) {
    const by = (own: Val) => own.mul(vec4(attribute('folded', 'vec3').sub(positionGeometry).mul(smoothstep(near, far, distance(own.element(3).xz, this.from))), 0)).xyz;
    const placed = this.bent(treetop, by);
    return extend(mat, `wind unfolding ${near} ${far}`, { placed });
  }

  grass<M extends THREE.Material>(mat: M) {
    return extend(mat, 'wind grass', { placed: this.tuft });
  }

  /** `lean` is how many meters the top of an instanced shape 1 high goes when the breeze is 1, and `also` how much further a point goes anyway */
  private bent(lean: (own: Val) => Val, also?: (own: Val) => Val) {
    return Fn(() => {
      // each time it's asked for takes four of the sixteen things a corner can have
      const own = referenceAttribute('instanceMatrix', 'mat4');
      const p = positionLocal.toVar();
      p.xz.addAssign(breeze(own.element(3).xz, this.time).mul(positionGeometry.y.mul(positionGeometry.y).mul(this.strength).mul(lean(own))));
      if (also) p.addAssign(also(own));
      return p;
    })();
  }
}
