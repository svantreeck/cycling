/**
 * Fires: a few tongues of flame that lick upward and lean with the wind, and sparks that fly up from them. Like smoke
 * (smoke.ts), they're squares that turn toward you, with the clouds' billows running up them, and all drawn in one go.
 */
import * as THREE from 'three/webgpu';
import { billowsAt } from './clouds';
import { asLight } from './lights';
import { extend } from './shaders';
import { ownOf, SEEN_THROUGH, Swarm } from './swarm';
import { abs, attribute, cameraPosition, cameraWorldMatrix, clamp, cos, diffuseColor, distance, dot, float, Fn, fract, max, mix, normalize, paint, positionGeometry, pow, select, sin, smoothstep, sqrt, varyingProperty, vec3, vec4, type Val } from './tsl';
import { DOWNWIND } from './wind';

/** What kind of fire it is. */
export interface Flame {
  /** how wide it is all together, and how high the tallest tongue of it (m) */
  wide: number;
  tall: number;
  tongues: number;
  sparks: number;
}
export interface Fire extends Flame {
  /** its foot */
  at: THREE.Vector3;
}
export const LOG_FIRE: Flame = { wide: 1.15, tall: 1.75, tongues: 6, sparks: 8 };
/** under something that's cooked on it */
export const COOKING: Flame = { wide: 1.1, tall: 0.85, tongues: 6, sparks: 4 };
export const TORCH: Flame = { wide: 0.42, tall: 0.85, tongues: 3, sparks: 2 };

/** a fire is seen up to here (m), and its sparks up to there */
const SEEN_M = 700;
const SPARKS_M = [35, 60];
const MOST = 320;
/** from its edge to its heart, and where in between each is */
const [EDGE, ORANGE, YELLOW, HEART] = ['#d8381a', '#ff7d1e', '#ffc040', '#fff0b4'];

/** each tongue, and then each spark: where its foot is and a number of its own; half its width, its height, and whether it's a spark; how large the fire is */
function* squares({ at, wide, tall, tongues, sparks }: Fire) {
  const own = ownOf(at);
  for (let i = 0; i < tongues + sparks; i++) {
    const seed = (own + i * 0.618) % 1;
    const spark = i >= tongues;
    // the first is the tallest, in the middle
    const [turn, out] = [own * 6 + i * 2.4, i && !spark ? wide * 0.3 : 0];
    const size = i ? 0.42 + seed * 0.34 : 1;
    yield [at.x + Math.cos(turn) * out, at.y, at.z + Math.sin(turn) * out, seed, wide * (i ? 0.26 : 0.4), tall * (spark ? 1 : size), spark ? 1 : 0, wide, 0, 0, 0, 0];
  }
}

export class Flames {
  private swarm: Swarm<Fire>;

  /** `time` is a `shared` value (s) */
  constructor(private time: Val) {
    this.swarm = new Swarm(this.material(), { name: 'fires', scaled: (f, by) => ({ ...f, wide: f.wide * by, tall: f.tall * by }), squares, count: (f) => f.tongues + f.sparks, most: MOST, seenM: SEEN_M });
    // over the water and the light on the ground, but the smoke is over them
    this.mesh.renderOrder = 2;
  }

  get mesh() {
    return this.swarm.mesh;
  }
  /** Note what burns on what's in `o`: see `Kit.burns`. */
  take(o: THREE.Object3D) {
    this.swarm.take(o);
  }
  update(from: THREE.Vector3) {
    this.swarm.update(from);
  }

  private material() {
    /** across it, -1…1, and up, 0…1; a number of its own; and for a spark how much of it is left, 0…1, or for a flame how fast it runs up it, below 0 */
    const drawn = varyingProperty('vec4', 'flame');
    const { time } = this;
    const placed = Fn(() => {
      const [a, b] = ['a', 'b'].map((name) => attribute(name, 'vec4'));
      const [at, seed, half, tall, wide] = [a.xyz, a.w, b.x, b.y, b.w];
      const { x } = positionGeometry;
      const up = positionGeometry.y.mul(0.5).add(0.5);
      const downwind = vec3(DOWNWIND[0], 0, DOWNWIND[1]);
      // a tongue stands up, and turns round its foot toward you
      const to = cameraPosition.sub(at);
      const across = normalize(vec3(to.z, 0, to.x.negate()));
      const lean = sin(time.mul(1.7).add(seed.mul(30))).mul(0.09).add(0.12);
      const tongue = at.add(across.mul(x.mul(half))).add(vec3(0, up.mul(tall), 0)).add(downwind.mul(up.mul(up).mul(tall).mul(lean)));
      // a spark flies up out of it, round and round
      const u = fract(time.div(seed.mul(1.1).add(1)).add(seed.mul(7)));
      const turn = seed.mul(40).add(u.mul(5));
      const swirl = vec3(cos(turn), 0, sin(turn)).mul(u.mul(0.5).add(0.12).mul(wide));
      const mid = at.add(vec3(0, tall.mul(u.mul(1.9).add(0.35)), 0)).add(swirl).add(downwind.mul(u.mul(u).mul(tall).mul(0.8)));
      const left = u.oneMinus().mul(smoothstep(0, 0.12, u)).mul(smoothstep(SPARKS_M[0], SPARKS_M[1], distance(cameraPosition, at)).oneMinus());
      const size = sqrt(wide).mul(0.024).mul(left.mul(0.5).add(0.5)).mul(select(left.greaterThan(0.01), 1, 0));
      const spark = mid.add(cameraWorldMatrix.mul(vec4(positionGeometry.xy.mul(size), 0, 0)).xyz);
      const flies = b.z.greaterThan(0.5);
      drawn.assign(vec4(x, select(flies, positionGeometry.y, up), seed, select(flies, left, float(-1.9).div(sqrt(tall)))));
      return select(flies, spark, tongue);
    })();
    const mat = asLight(new THREE.MeshBasicMaterial({ ...SEEN_THROUGH }));
    return extend(mat, 'flames', {
      placed,
      colored() {
        const [x, y, seed, left] = [drawn.x, drawn.y, drawn.z, drawn.w];
        const run = time.mul(left).toVar();
        const lumps = (across: Val, up: number, by: number): Val => billowsAt(vec3(across.add(seed.mul(5.3)), y.mul(up).add(run.mul(up * by)), seed.mul(3.1).add(time.mul(0.05))));
        const sways = lumps(float(0), 0.17, 0.8).sub(0.5).mul(y).mul(1.3);
        const wide = pow(max(y.oneMinus(), 0), 0.8).mul(smoothstep(0, 0.22, y).mul(0.42).add(0.58));
        const body = abs(x.add(sways)).div(max(wide, 0.001)).oneMinus().sub(lumps(x.mul(0.16), 0.24, 1).oneMinus().mul(y.mul(0.95).add(0.2))).toVar();
        const heat = body.mul(1.15).add(y.oneMinus().mul(0.3)).toVar();
        const color = mix(mix(paint(EDGE), paint(ORANGE), smoothstep(0.02, 0.3, heat)), mix(paint(YELLOW), paint(HEART), smoothstep(0.62, 0.95, heat)), smoothstep(0.28, 0.62, heat));
        const flies = left.greaterThan(0);
        const dot2 = smoothstep(0.2, 1, dot(drawn.xy, drawn.xy)).oneMinus();
        diffuseColor.rgb.mulAssign(select(flies, paint(ORANGE), color));
        diffuseColor.a.mulAssign(select(flies, dot2.mul(clamp(left.mul(2), 0, 1)), smoothstep(0, 0.14, body)));
      },
    });
  }
}
