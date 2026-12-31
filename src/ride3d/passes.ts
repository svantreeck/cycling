/** Pictures worked out from other pictures, by a shader that covers the whole of them. */
import * as THREE from 'three/webgpu';
import type { Again } from './again';

/** A material for one: set its `fragmentNode`. */
export function passMaterial() {
  const mat = new THREE.NodeMaterial();
  return Object.assign(mat, { depthTest: false, depthWrite: false, fog: false, blending: THREE.NoBlending });
}

const NONE = new THREE.NodeMaterial();
const quad = new THREE.QuadMesh(NONE);
/** who knows how they were drawn the last time, for each renderer that has one */
export const agains = new WeakMap<THREE.WebGPURenderer, Again>();

/** Draw it into a picture, or null for the page. */
export function drawPass(renderer: THREE.WebGPURenderer, mat: THREE.NodeMaterial, to: THREE.RenderTarget | null) {
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(to);
  const draw = () => {
    quad.material = mat;
    quad.render(renderer);
    // or the last would never be let go of, and all of the world with it
    quad.material = NONE;
  };
  const again = to && agains.get(renderer);
  if (again) again.draw(mat, to, draw);
  else draw();
  renderer.setRenderTarget(was);
}
