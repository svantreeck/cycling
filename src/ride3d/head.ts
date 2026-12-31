/** The rider's head: no eyes, nose or mouth, but a jaw, a chin and ears, so you can tell which way it faces. */
import * as THREE from 'three/webgpu';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** a bump of height 1 at `at`, about as wide as `w` either side */
const bump = (x: number, at: number, w: number) => Math.exp(-(((x - at) / w) ** 2));
const { smoothstep } = THREE.MathUtils;

/**
 * About 0.18 m wide, 0.22 m high and 0.2 m deep, round the origin, facing +z. From the ears up it's a plain ball, which
 * the hats and glasses are made to fit.
 */
export const headShape = () => (made ??= shape());
let made: THREE.BufferGeometry | undefined;
function shape() {
  const ball = new THREE.SphereGeometry(1, 32, 24);
  ball.deleteAttribute('uv');
  ball.deleteAttribute('normal');
  // joined up where the ball's edges meet, so no seam shows
  const g = mergeVertices(ball, 1e-4);
  const at = g.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    /** 0 at the ears, 1 under the chin */
    const low = smoothstep(-y, 0.1, 0.95);
    const front = smoothstep(z, -0.1, 0.75);
    const wide = 1 - 0.17 * low + 0.045 * bump(y, -0.18, 0.22) * front;
    const deep = z < 0 ? 1 - 0.3 * low : 1;
    const chin = 0.012 * bump(y, -0.76, 0.32) * smoothstep(z, -0.1, 0.65) * bump(x, 0, 0.8);
    at.setXYZ(i, x * 0.09 * wide, y * 0.108 - 0.01 * smoothstep(-y, 0.5, 1) * smoothstep(z, -0.4, 0.5), z * 0.1 * deep + chin);
  }
  g.computeVertexNormals();
  const ears = [-1, 1].map((side) => {
    const ear = new THREE.SphereGeometry(1, 12, 8).scale(0.009, 0.024, 0.016).rotateX(-0.2).rotateY(side * -0.35).translate(side * 0.088, -0.017, -0.012);
    ear.deleteAttribute('uv');
    return ear;
  });
  const head = mergeGeometries([g, ...ears]);
  // the parts it's merged with have them
  head.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(head.getAttribute('position').count * 2), 2));
  return head;
}
