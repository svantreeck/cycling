/** Adding to three.js's own materials. */
import * as THREE from 'three';

export type Shader = THREE.WebGLProgramParametersWithUniforms;

// how far off a pixel is, for the fog: lit materials know already, so there's no need to carry it from every corner as well
const LIT = 'defined( LAMBERT ) || defined( PHONG )';
for (const chunk of ['fog_pars_vertex', 'fog_pars_fragment'] as const)
  THREE.ShaderChunk[chunk] = THREE.ShaderChunk[chunk].replace('varying float vFogDepth;', `#if ${LIT}\n#define vFogDepth vViewPosition.z\n#else\nvarying float vFogDepth;\n#endif`);
THREE.ShaderChunk.fog_vertex = THREE.ShaderChunk.fog_vertex.replace('vFogDepth = - mvPosition.z;', `#if !( ${LIT} )\nvFogDepth = - mvPosition.z;\n#endif`);

/** What three.js's full-screen passes draw: compiling for anything with more to it, such as normals, makes another shader. */
const PICTURE = new THREE.PlaneGeometry().deleteAttribute('normal');

/** something to compile a full-screen pass's material with, ahead of time */
export const pictureOf = (mat: THREE.Material) => new THREE.Mesh(PICTURE, mat);

/** which side of a thing three.js draws into the shadows, for each side it's seen from */
const SHADOW_SIDE = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };

/** three.js's plain material for drawing shadows, for each side */
export const depthMaterials = () => Object.values(SHADOW_SIDE).map((side) => new THREE.MeshDepthMaterial({ side }));

/** What draws the shadows of everything in `o`, to compile ahead of time: the same things in one of `depths`, or a material of their own. */
export function shadowsOf(o: THREE.Object3D, depths: THREE.Material[]) {
  const found: THREE.Object3D[] = [];
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    if (!m.isMesh || !m.castShadow) return;
    const [mat] = [m.material].flat();
    const side = mat.shadowSide ?? SHADOW_SIDE[mat.side];
    const material = m.customDepthMaterial ?? depths.find((d) => d.side === side)!;
    if (m.customDepthMaterial) material.side = side;
    found.push(Object.create(m, { material: { value: material }, children: { value: [] } }) as THREE.Object3D);
  });
  return found;
}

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

/** The materials in `o` that the sun lights, but for those `done` already. */
export function litIn(o: THREE.Object3D, done: WeakSet<THREE.Material>) {
  const found: THREE.Material[] = [];
  o.traverse((x) => {
    for (const m of [(x as THREE.Mesh).material ?? []].flat()) {
      const lit = (m as THREE.MeshLambertMaterial).isMeshLambertMaterial || (m as THREE.MeshPhongMaterial).isMeshPhongMaterial;
      if (!lit || done.has(m)) continue;
      done.add(m);
      found.push(m);
    }
  });
  return found;
}

const SUN = 'getSunLightInfo( sunLight, directLight );';

/** Dim the sun on a material: `by` is a function in `glsl` that says how much of it gets to a place in the world, 0…1. */
export function dimSun(mat: THREE.Material, key: string, { glsl, uniforms, by }: { glsl: string; uniforms: Record<string, THREE.IUniform>; by: string }, live?: { on: boolean }) {
  return extend(
    mat,
    key,
    (sh) => {
      Object.assign(sh.uniforms, uniforms);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\n${glsl}`)
        // written out already, if something else dims it too
        .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin)
        .replace(SUN, `${SUN}\n\t\tdirectLight.color *= ${by}( ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz );`);
    },
    live,
  );
}
