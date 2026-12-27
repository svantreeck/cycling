/**
 * The haze that far-off things fade into. Looking toward the sun it's lit up, as the sky is there: it takes on the color of
 * the horizon and of the sun, and is a little thicker. That's worked out from where a pixel is, with a few sums and nothing
 * to look up.
 */
import * as THREE from 'three/webgpu';
import { cameraViewMatrix, dot, exp, fog, Fn, mix, normalize, positionView, shared, smoothstep, vec3, vec4 } from './tsl';

/** how closely the light in it keeps to the sun: at 3, there's half of it left about 40 degrees off */
const CLOSE = 3;
/** how much thicker it is that way: 1 is as if you saw through it twice */
const THICKER = 0.5;
/** how much of the horizon's color it takes on that way, and then of the sun's: any more and far mountains are brighter than the sky behind them */
const [OF_HORIZON, OF_SUN] = [0.65, 0.12];

export class Haze {
  /** away from the sun, and right under it */
  readonly color = new THREE.Color();
  private lit = new THREE.Color();
  private range = new THREE.Vector2();
  /** for `scene.fogNode` */
  readonly node: unknown;

  constructor({ x, y, z }: THREE.Vector3) {
    const [color, lit, range] = [shared(this.color), shared(this.lit), shared(this.range)];
    this.node = Fn(() => {
      const sun = cameraViewMatrix.mul(vec4(vec3(x, y, z), 0)).xyz;
      const toward = exp(dot(normalize(positionView), sun).sub(1).mul(CLOSE)).toVar();
      const thick = smoothstep(range.x, range.y, positionView.z.negate()).toVar();
      return fog(mix(color, lit, toward), thick.add(thick.mul(thick.oneMinus()).mul(toward).mul(THICKER)));
    })();
  }

  /** nothing's left to see of what's further than this (m) */
  get far() {
    return this.range.y;
  }

  /** Once its color is set: what it's lit up with, and from where to where it thickens (m). */
  set(horizon: THREE.Color, sun: THREE.Color, near: number, far: number) {
    this.lit.copy(this.color).lerp(horizon, OF_HORIZON).lerp(sun, OF_SUN);
    this.range.set(near, far);
  }
}
