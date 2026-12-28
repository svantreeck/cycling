/**
 * Snow flurries, up on the mountain. The flakes are in a box of air ahead of the camera, and one that gets out of it on
 * one side comes in on the other. So there are never more of them, however far you ride, and still each stays where it is
 * in the world as you pass it. The graphics card works all that out from the time: nothing here goes through them one by one.
 */
import * as THREE from 'three/webgpu';
import type { Route } from '../game/routes';
import type { Gathering } from './clouds';
import { rng } from './kit';
import { snowfall, type SceneLook } from './looks';
import { extend } from './shaders';
import { forgetful } from './slim';
import { abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, cos, diffuseColor, Fn, fract, length, mat3, max, positionGeometry, select, shared, sin, smoothstep, varyingProperty, vec2, vec3, vec4, type Val } from './tsl';
import { DOWNWIND, gustOn } from './wind';

/** at most so many flakes, and on low graphics */
export const FLAKES = 8000;
const FEWER = 2000;
/** the box: how wide and deep it is, how tall, and how far ahead of the camera its middle is (m) */
const [WIDE_M, TALL_M, AHEAD_M] = [32, 20, 12];
/** a flake is this far across to each side (m): much more than in life, where you'd hardly see it */
const HALF_M = 0.014;
/** they're never drawn smaller than this to each side, but thinner instead, or they'd twinkle (pixels) */
const LEAST_PX = 0.65;
/** right in front of the camera they'd be blobs, so they come in from here to here (m) */
const CLEAR_M = [1.1, 3];
/** how fast they fall, and how fast the wind takes them along when it's still and in a gust (m/s) */
const FALL = 0.95;
const [CALM, GUST] = [0.5, 2.4];
/** they flutter this far to each side on the way (m) */
const FLUTTER_M = 0.14;
/** what goes by fast is drawn out into a streak, as far as it goes in this time (s) */
const STREAK_SEC = 0.011;
/** in between, there's this much left of what falls in the middle of a flurry, and it takes about this long from one to the next (s) */
const LEAST = 0.22;
const EVERY_SEC = 55;

/** the clouds it falls from cover this much more of the sky, all over the snowy part of the road, and thin out till this many times as far off */
const MORE_CLOUDS = 0.24;
const THIN_OUT = 2.4;

const climbed = ({ minY, maxY }: Pick<Route, 'minY' | 'maxY'>, y: number) => (y - minY) / (maxY - minY);

/** Where the clouds gather that it snows from: over the snowy part of the road. */
export function snowClouds(road: Route): Gathering {
  const all = Array.from(road.ys, (y, i) => ({ x: road.xs[i], z: road.zs[i], snows: snowfall(climbed(road, y)) > 0.05 })).filter((p) => p.snows);
  const [x, z] = (['x', 'z'] as const).map((k) => all.reduce((sum, p) => sum + p[k], 0) / all.length);
  const near = Math.max(...all.map((p) => Math.hypot(p.x - x, p.z - z)));
  return { x, z, near, far: near * THIN_OUT, more: MORE_CLOUDS };
}

/** How hard it snows at a time, 0…1, where it does: it comes and goes. */
export const flurryAt = (time: number) => {
  const t = (time / EVERY_SEC) * 2 * Math.PI;
  return LEAST + (1 - LEAST) * (0.5 + 0.5 * Math.sin(t + 1.3 * Math.sin(t * 0.37)));
};

/** Every flake as a square of two triangles, each corner with where it is on the flake and which come first when there are only a few (`position`), where that is in the box, and a number by which they differ (`spot`). */
function flakes() {
  const n = FLAKES;
  const rand = rng(4711);
  const [corners, spots, index] = [new Float32Array(n * 12), new Uint16Array(n * 16), new Uint16Array(n * 6)];
  for (let i = 0; i < n; i++) {
    const spot = [0, 0, 0, 0].map(() => rand() * 65_535);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, y], k) => {
      corners.set([x, y, i / n], (i * 4 + k) * 3);
      spots.set(spot, (i * 4 + k) * 4);
    });
    index.set([0, 1, 2, 1, 3, 2].map((k) => i * 4 + k), i * 6);
  }
  const g = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(index, 1));
  g.setAttribute('position', new THREE.BufferAttribute(corners, 3));
  g.setAttribute('spot', new THREE.BufferAttribute(spots, 4, true));
  // they go with the camera, so there's nothing to work out from the corners, which are soon forgotten here
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), WIDE_M);
  forgetful(g);
  return g;
}

/** Air is lit from all sides, and what's in it as well: the color of a flake up there, just short of white. */
function litUp(look: SceneLook) {
  const [sky, ground, sun] = [look.hemiSky, look.hemiGround, look.sun].map((c) => new THREE.Color(c));
  const light = sky.multiplyScalar(look.hemiI * 0.6).add(ground.multiplyScalar(look.hemiI * 0.4)).add(sun.multiplyScalar(look.sunI * 0.5));
  return light.multiplyScalar(0.95 / Math.max(light.r, light.g, light.b)).lerp(new THREE.Color(0.95, 0.95, 0.95), 0.35);
}

export class Flurries {
  readonly mesh: THREE.Mesh;
  /** which of them there are, 0…1 */
  private much = shared(0);
  private time = shared(0);
  /** where the box is between two spots that look the same, 0…1 each way, and where its middle is from the camera (m) */
  private shift = shared(new THREE.Vector3());
  private ahead = shared(new THREE.Vector3());
  /** how fast they go by (m/s) */
  private rush = shared(new THREE.Vector3());
  /** how big something 1 m away has to be to cover a pixel */
  private pixel = shared(0.001);
  /** where the wind has taken them so far (m) */
  private blown = new THREE.Vector3();
  private last = new THREE.Vector3();
  private to = new THREE.Vector3();
  /** how many there are of all at most, 0…1 */
  private most = 1;

  /** `road` is the one over the mountain, and `look` that of its land. */
  constructor(
    private road: Pick<Route, 'minY' | 'maxY'>,
    look: SceneLook,
  ) {
    this.mesh = new THREE.Mesh(flakes(), this.material(look));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    // over all else that can be seen through
    this.mesh.renderOrder = 4;
  }

  /** Fewer of them, for low graphics. */
  calm() {
    this.most = FEWER / FLAKES;
    this.mesh.geometry.setDrawRange(0, FEWER * 6);
  }

  private material(look: SceneLook) {
    /** across the flake, in halves of its width; how long the straight part of a streak is, likewise; and how much of it shows */
    const drawn = varyingProperty('vec4', 'flake');
    const mat = new THREE.MeshBasicMaterial({
      color: litUp(look),
      transparent: true,
      depthWrite: false,
      fog: false,
      // the alpha of what's behind tells the effects something (effects.ts)
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    const vertexNode = Fn(() => {
      const spot = attribute('spot', 'vec4');
      const box = vec3(WIDE_M, TALL_M, WIDE_M);
      const pace = spot.w.mul(0.5).add(0.75);
      // from the middle of the box, -0.5…0.5 each way
      const place = fract(spot.xyz.add(this.shift).sub(vec3(0, this.time.mul(pace).mul(FALL / TALL_M), 0))).sub(0.5).toVar();
      const swing = this.time.mul(spot.w.add(1.1)).add(spot.x.mul(40)).toVar();
      const flutter = vec3(sin(swing), 0, cos(swing.mul(0.8))).mul(FLUTTER_M);
      const toView = mat3(cameraViewMatrix);
      const at = toView.mul(place.mul(box).add(this.ahead).add(flutter)).toVar();
      const away = max(at.z.negate(), 0.01).toVar();

      // where it was a moment ago, to see which way it goes across the picture
      const was = at.sub(toView.mul(this.rush).mul(STREAK_SEC)).toVar();
      const streak = at.xy.sub(was.xy.mul(away).div(max(was.z.negate(), away.mul(0.5)))).toVar();
      const long = length(streak).toVar();
      const along = select(long.greaterThan(1e-5), streak.div(max(long, 1e-5)), vec2(1, 0)).toVar();

      const size = spot.w.mul(spot.w).mul(0.9).add(0.65).mul(HALF_M).toVar();
      const half = max(size, this.pixel.mul(away).mul(LEAST_PX)).toVar();
      const edge = max(max(abs(place.x), abs(place.z)), abs(place.y)).mul(2);
      const shows = smoothstep(CLEAR_M[0], CLEAR_M[1], away)
        .mul(smoothstep(0.78, 1, edge).oneMinus())
        // as many as it snows hard, each coming in by and by
        .mul(clamp(this.much.mul(1.1).sub(positionGeometry.z).mul(10), 0, 1))
        // it takes no more of the light for being drawn bigger, or longer
        .mul(size.div(half).mul(size.div(half)))
        .mul(half.div(half.add(long.mul(0.55))))
        .toVar();
      const straight = long.mul(0.5).toVar();
      // those that don't show aren't drawn
      const out = positionGeometry.xy.mul(vec2(half.add(straight), half)).mul(select(shows.greaterThan(0.004), 1, 0)).toVar();
      drawn.assign(vec4(out.div(half), straight.div(half), shows));
      const corner = at.xy.sub(streak.mul(0.5)).add(along.mul(out.x)).add(vec2(along.y.negate(), along.x).mul(out.y));
      return cameraProjectionMatrix.mul(vec4(corner, at.z, 1));
    })();
    Object.assign(mat, { vertexNode });
    return extend(mat, 'flakes', {
      colored() {
        const out: Val = length(vec2(max(abs(drawn.x).sub(drawn.z), 0), drawn.y));
        diffuseColor.a.mulAssign(drawn.w.mul(smoothstep(0.15, 1, out).oneMinus()));
      },
    });
  }

  /** Before each frame. How much of the land round the camera is the mountain's, 0…1, and how big is something 1 m away that covers a pixel? */
  update(dt: number, time: number, camera: THREE.PerspectiveCamera, share: number, pixel: number) {
    const at = camera.position;
    this.much.value = flurryAt(time) * share * snowfall(climbed(this.road, at.y)) * this.most;
    this.mesh.visible = this.much.value > 0.002;
    if (!this.mesh.visible) return void this.last.copy(at);
    const speed = CALM + GUST * gustOn(at.x, at.z, time);
    const [x, z] = [DOWNWIND[0] * speed, DOWNWIND[1] * speed];
    this.blown.x += x * dt;
    this.blown.z += z * dt;
    if (dt > 0) {
      // someone put somewhere else altogether didn't ride there
      this.to.subVectors(this.last, at).divideScalar(dt).clampLength(0, 25);
      this.to.x += x;
      this.to.y -= FALL;
      this.to.z += z;
      this.rush.value.lerp(this.to, 1 - Math.exp(-dt * 8));
    }
    this.last.copy(at);
    this.time.value = time;
    this.pixel.value = pixel;
    const ahead = camera.getWorldDirection(this.ahead.value).multiplyScalar(AHEAD_M);
    const part = (blown: number, from: number, size: number) => ((((blown - from) / size) % 1) + 1) % 1;
    this.shift.value.set(part(this.blown.x, at.x + ahead.x, WIDE_M), part(0, at.y + ahead.y, TALL_M), part(this.blown.z, at.z + ahead.z, WIDE_M));
  }
}
