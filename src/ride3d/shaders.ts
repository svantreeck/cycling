/** Adding to three.js's own materials. */
import * as THREE from 'three';

export type Shader = THREE.WebGLProgramParametersWithUniforms;

/**
 * Change a material's shader, on top of any changes made to it before. `key` names the change, so that three.js can tell
 * the shaders apart. While `live.on` is false it's left out; set the material's `needsUpdate` after switching it.
 */
export function extend<M extends THREE.Material>(mat: M, key: string, edit: (sh: Shader) => void, live: { on: boolean } = { on: true }): M {
  const base = mat.onBeforeCompile;
  const baseKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey : () => base.toString();
  mat.onBeforeCompile = (sh, renderer) => {
    base.call(mat, sh, renderer);
    if (live.on) edit(sh);
  };
  mat.customProgramCacheKey = () => (live.on ? `${key} ${baseKey.call(mat)}` : baseKey.call(mat));
  return mat;
}
