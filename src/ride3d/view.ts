/** What a camera sees, or the shadow of: all the rest needn't be drawn. */
import * as THREE from 'three/webgpu';

type At = Pick<THREE.Vector3, 'x' | 'y' | 'z'>;

/** a box, by its middle, and how far it goes from there each way (m) */
export interface Block extends At {
  hx: number;
  hy: number;
  hz: number;
}

/** How far a spot is from a box (m), 0 inside it. */
export function awayFrom({ x, y, z, hx, hy, hz }: Block, at: At) {
  const dx = Math.max(0, Math.abs(at.x - x) - hx);
  const dy = Math.max(0, Math.abs(at.y - y) - hy);
  const dz = Math.max(0, Math.abs(at.z - z) - hz);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** a shadow is followed no further than this (m): the ones further off than world.ts SHADOW_FAR_M aren't drawn */
const SHADOW_MOST_M = 320;
const SHADOW_STEP_M = 8;

/**
 * How far the shadow of what's inside a ball reaches (m): that far on, away from the sun, the ball would sit where it ends
 * on the land. On a hillside at dusk that's a long way down. `sun` is the way to it, 1 long.
 */
export function shadowReach(x: number, y: number, z: number, r: number, sun: THREE.Vector3, ground: (x: number, z: number) => number) {
  const flat = Math.hypot(sun.x, sun.z) || 1;
  const top = y + r;
  let far = 0;
  // the land may lie lower on one side than on the other
  for (const side of [-1, 0, 1]) {
    const [i, j] = [x - (sun.z / flat) * side * r, z + (sun.x / flat) * side * r];
    let t = 0;
    while (t < SHADOW_MOST_M && top - sun.y * t > ground(i - sun.x * t, j - sun.z * t)) t += SHADOW_STEP_M;
    far = Math.max(far, t);
  }
  return far;
}

/** What a camera sees, in the picture itself, by its shadow, or mirrored in water. */
export class View {
  private frustum = new THREE.Frustum();
  private m = new THREE.Matrix4();
  /** its six sides, four numbers each: written out, as it's asked of thousands of things for every frame */
  private sides = new Float64Array(24);
  private level: number | null = null;

  /** Look from where a camera is now. `level` is the height of water that shows reflections, if any. */
  look(camera: THREE.Camera, level: number | null = null) {
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    this.frustum.planes.forEach(({ normal, constant }, i) => {
      normal.toArray(this.sides, i * 4);
      this.sides[i * 4 + 3] = constant;
    });
    this.level = level;
  }

  /** Is a box there in the picture: 0 not at all, 1 perhaps, 2 all of it? */
  sees({ x, y, z, hx, hy, hz }: Block) {
    const { sides: s } = this;
    let all = 2;
    for (let i = 0; i < 24; i += 4) {
      const off = s[i] * x + s[i + 1] * y + s[i + 2] * z + s[i + 3];
      // how much nearer its nearest corner is to that side than its middle
      const reach = Math.abs(s[i]) * hx + Math.abs(s[i + 1]) * hy + Math.abs(s[i + 2]) * hz;
      if (off < -reach) return 0;
      if (off < reach) all = 1;
    }
    return all;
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

  /** Is any of the shadow of a ball there in the picture, that reaches so far (shadowReach)? */
  catches(x: number, y: number, z: number, r: number, sun: THREE.Vector3, reach: number) {
    const { sides: s } = this;
    for (let i = 0; i < 24; i += 4) {
      const off = s[i] * x + s[i + 1] * y + s[i + 2] * z + s[i + 3];
      const on = off - (s[i] * sun.x + s[i + 1] * sun.y + s[i + 2] * sun.z) * reach;
      if (off < -r && on < -r) return false;
    }
    return true;
  }
}
