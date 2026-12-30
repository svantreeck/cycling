/**
 * The haze that far-off things fade into. It's the light of the air in between, so it has the color of the sky that's seen the
 * same way: pale down at the horizon and bluer above it, and a mountain is never lighter than the sky behind it. Toward the
 * sun it's lit up, as the sky is there, and a little thicker. That's worked out from where a pixel is, with a few sums and
 * nothing to look up.
 *
 * The land and the mountains beyond it keep a hint of their own color, however far off they are. What stands on the land is
 * left out where the haze is at its thickest, so that takes on the color of the ground instead, and is gone before it goes.
 */
import * as THREE from 'three/webgpu';
import { cameraViewMatrix, dot, exp, fog, Fn, max, mix, normalize, positionView, shared, smoothstep, vec3, vec4, type Val } from './tsl';

/** how closely the light in it keeps to the sun: at 3, there's half of it left about 40 degrees off */
const CLOSE = 3;
/** how much thicker it is that way: 1 is as if you saw through it twice */
const THICKER = 0.5;
/** how much of the horizon's color it takes on that way, and then of the sun's */
const [OF_HORIZON, OF_SUN] = [0.65, 0.12];
/** where the sky goes from its color at the horizon to that in the middle, as in sky.ts: sines of -2 and 17 degrees */
const [LOW, MIDDLE] = [-0.035, 0.292];
/** how much is left of the land's own color where the haze is thickest: this much, but for how far off it is (m) */
const [KEEPS, REACH_M] = [0.34, 18_000];
/** how light the ground is on the whole, in the sun and the light of the sky */
const GROUND_LIT = 0.75;

/** What to put over the land instead of a scene's haze (`scene.fogNode`): shaders.ts asks for it. */
export const landHaze = new WeakMap<object, Val>();

export class Haze {
  /** its color low down and away from the sun, the sky's further up, and the ground's: set these before anything else */
  readonly color = new THREE.Color();
  readonly mid = new THREE.Color();
  readonly ground = new THREE.Color();
  /** right under the sun */
  private lit = new THREE.Color();
  private range = new THREE.Vector2();
  /** for `scene.fogNode` */
  readonly node: object;

  constructor({ x, y, z }: THREE.Vector3) {
    const [color, lit, mid, ground, range] = [this.color, this.lit, this.mid, this.ground, this.range].map((v) => shared(v));
    /** how a way in the world goes for the camera */
    const seen = (x: number, y: number, z: number) => cameraViewMatrix.mul(vec4(vec3(x, y, z), 0)).xyz;
    const over = (land: boolean) =>
      Fn(() => {
        const way = normalize(positionView).toVar();
        // past a thing's edge it can lie behind you: see MOST_LIGHT in shaders.ts
        const away = max(positionView.z.negate(), 0).toVar();
        const toward = exp(dot(way, seen(x, y, z)).sub(1).mul(CLOSE)).toVar();
        const air = mix(mix(color, lit, toward), mid, smoothstep(LOW, MIDDLE, dot(way, seen(0, 1, 0))));
        const thick = smoothstep(range.x, range.y, away).toVar();
        const hides = thick.add(thick.mul(thick.oneMinus()).mul(toward).mul(THICKER));
        const kept = exp(away.div(-REACH_M)).mul(KEEPS);
        return land ? fog(air, hides.mul(kept.oneMinus())) : fog(mix(air, ground.mul(GROUND_LIT), kept), hides);
      })();
    this.node = over(false);
    landHaze.set(this.node, over(true));
  }

  /** nothing's left to see beyond this but the land (m) */
  get far() {
    return this.range.y;
  }

  /** What it's lit up with, and from where to where it thickens (m). */
  set(horizon: THREE.Color, sun: THREE.Color, near: number, far: number) {
    this.lit.copy(this.color).lerp(horizon, OF_HORIZON).lerp(sun, OF_SUN);
    this.range.set(near, far);
  }
}
