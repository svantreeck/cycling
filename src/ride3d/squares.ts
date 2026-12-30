/** The land in squares, and which of them the camera can see: what stands in the others needn't be drawn. */
import * as THREE from 'three/webgpu';

/** Things sorted by the square of land they stand on, `wide` across (m). */
export function bySquare<T extends { x: number; z: number }>(things: T[], wide: number): T[][] {
  const squares = new Map<string, T[]>();
  for (const t of things) {
    const key = `${Math.floor(t.x / wide)},${Math.floor(t.z / wide)}`;
    const here = squares.get(key);
    if (here) here.push(t);
    else squares.set(key, [t]);
  }
  return [...squares.values()];
}

/** a shadow is followed no further than this (m): the ones further off than world.ts SHADOW_FAR_M aren't drawn */
const SHADOW_MOST_M = 320;
const SHADOW_STEP_M = 8;

/**
 * Where the shadow of what's inside `ball` ends on the land: at the far end of it, `ball` would sit there. On a hillside at
 * dusk that's a long way down. `sun` is the way to it, 1 long.
 */
export function shadowEnd(ball: THREE.Sphere, sun: THREE.Vector3, ground: (x: number, z: number) => number) {
  const flat = Math.hypot(sun.x, sun.z) || 1;
  const top = ball.center.y + ball.radius;
  let far = 0;
  // the land may lie lower on one side than on the other
  for (const side of [-1, 0, 1]) {
    const [x, z] = [ball.center.x - (sun.z / flat) * side * ball.radius, ball.center.z + (sun.x / flat) * side * ball.radius];
    let t = 0;
    while (t < SHADOW_MOST_M && top - sun.y * t > ground(x - sun.x * t, z - sun.z * t)) t += SHADOW_STEP_M;
    far = Math.max(far, t);
  }
  return ball.center.clone().addScaledVector(sun, -far);
}

/** What a camera sees, in the picture itself, by its shadow, or mirrored in water. */
export class View {
  private frustum = new THREE.Frustum();
  private m = new THREE.Matrix4();
  /** its six sides, four numbers each: written out, as it's asked of every wood there is, for every frame */
  private sides = new Float64Array(24);
  private level: number | null = null;

  /** `level` is the height of water that shows reflections, if any */
  look(camera: THREE.PerspectiveCamera, level: number | null) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.frustum.planes.forEach(({ normal: { x, y, z }, constant }, i) => this.sides.set([x, y, z, constant], i * 4));
    this.level = level;
  }

  /** Is any of a ball there in the picture, or in the water? */
  holds(x: number, y: number, z: number, r: number) {
    // what water shows of a thing is where the thing would be upside down below it
    return this.within(x, y, z, r) || (this.level !== null && this.within(x, 2 * this.level - y, z, r));
  }
  private within(x: number, y: number, z: number, r: number) {
    const { sides: s } = this;
    for (let i = 0; i < 24; i += 4) if (s[i] * x + s[i + 1] * y + s[i + 2] * z + s[i + 3] < -r) return false;
    return true;
  }

  /** Is any of what's inside `ball` in the picture or in the water? Or, in the picture, of its shadow, all the way to `shadow` (shadowEnd), if it casts one. */
  sees({ center: { x, y, z }, radius: r }: THREE.Sphere, shadow?: THREE.Vector3 | null) {
    if (this.holds(x, y, z, r)) return true;
    if (!shadow) return false;
    const { sides: s } = this;
    for (let i = 0; i < 24; i += 4) {
      const [a, b, c, d] = [s[i], s[i + 1], s[i + 2], s[i + 3]];
      if (a * x + b * y + c * z + d < -r && a * shadow.x + b * shadow.y + c * shadow.z + d < -r) return false;
    }
    return true;
  }
}
