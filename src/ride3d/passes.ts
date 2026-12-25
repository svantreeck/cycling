/** Pictures worked out from other pictures, by a shader that covers the whole of them. */
import * as THREE from 'three/webgpu';

/** A material for one: set its `fragmentNode`. */
export function passMaterial() {
  const mat = new THREE.NodeMaterial();
  return Object.assign(mat, { depthTest: false, depthWrite: false, fog: false, blending: THREE.NoBlending });
}

const quad = new THREE.QuadMesh(new THREE.NodeMaterial());

/** Draw it into a picture, or null for the page. */
export function drawPass(renderer: THREE.WebGPURenderer, mat: THREE.NodeMaterial, to: THREE.RenderTarget | null) {
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(to);
  quad.material = mat;
  quad.render(renderer);
  renderer.setRenderTarget(was);
}
