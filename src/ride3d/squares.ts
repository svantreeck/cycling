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
  private ball = new THREE.Sphere();
  private level: number | null = null;

  /** `level` is the height of water that shows reflections, if any */
  look(camera: THREE.PerspectiveCamera, level: number | null) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.level = level;
  }

  /** Is any of what's inside `ball` in the picture? Or of its shadow, all the way to `shadow` (shadowEnd), if it casts one. */
  sees(ball: THREE.Sphere, shadow: THREE.Vector3 | null) {
    const { center, radius } = ball;
    // written out: it's asked of every wood there is, for every frame
    let seen = true;
    for (const p of this.frustum.planes) if (p.distanceToPoint(center) < -radius && !(shadow && p.distanceToPoint(shadow) >= -radius)) {
      seen = false;
      break;
    }
    if (seen) return true;
    if (this.level === null) return false;
    // what water shows of a thing is where the thing would be upside down below it
    const b = this.ball.copy(ball);
    b.center.y = 2 * this.level - center.y;
    return this.frustum.intersectsSphere(b);
  }
}
