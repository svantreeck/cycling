/** Cloth in soft folds, for what hangs, flies or lies about: tents, curtains, banners, towels and sails. */
import * as THREE from 'three/webgpu';
import { clad, lit } from './coverings';
import { made, type Col, type Kit, type Shape, type Xf } from './kit';
import { extend } from './shaders';
import { diffuseColor } from './tsl';
import { fitted } from './walls';

/** Put a shape in meters there, of cloth. */
export const ofCloth = (k: Kit, color: Col, g: Shape, at: Xf = {}) => k.cover('canvas', () => fitted(made(g)), lit({ of: 'canvas', color }), at);

/** A straight piece of it, its middle at the origin. Its folds depend on where it is, so that no two side by side have the same. */
export function drape(k: Kit, color: Col, w: number, h: number, deep: number, at: Xf = {}) {
  const [x, z] = [at.x ?? 0, at.z ?? 0];
  k.cover('canvas', () => fitted(new THREE.BoxGeometry(w, h, deep).translate(x, 0, z)).translate(-x, 0, -z), lit({ of: 'canvas', color }), at);
}

/** Flat faces from corner to corner, seen from both sides: each is there twice, as what's drawn with it may show one side only. */
export function bothSides(...faces: [number, number, number][][]) {
  const pos: number[] = [];
  for (const f of faces) for (let i = 1; i + 1 < f.length; i++) pos.push(...f[0], ...f[i], ...f[i + 1], ...f[0], ...f[i + 1], ...f[i]);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
}

/** Canvas, seen from both sides: the light comes through it, by day from the sky and after dark from the lamps inside. */
export function canvas(dusk: boolean) {
  const mat = clad('canvas');
  mat.flatShading = false;
  mat.side = THREE.DoubleSide;
  return extend(mat, dusk ? 'canvas dusk' : 'canvas', { outgoing: (light) => light.add(diffuseColor.rgb.mul(dusk ? 0.24 : 0.14)) });
}
