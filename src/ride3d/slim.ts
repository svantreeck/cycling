/**
 * Makes the shapes of a world take less memory. With all there is to say about a corner it takes 36 bytes, and Silvermere has
 * millions: on a phone, which gives a page only so much, the ride stutters once that runs out. 16 will do, and most are
 * shared by the triangles that meet there (kit.ts, sweep.ts).
 */
import * as THREE from 'three/webgpu';

/** Colors in 4 bytes instead of 12: their square roots, as the eye tells dark shades apart better than light ones, and what they were divided by to fit (shaders.ts reads them). */
export function packed(colors: ArrayLike<number>) {
  const n = colors.length / 3;
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const [r, g, b] = [colors[i * 3], colors[i * 3 + 1], colors[i * 3 + 2]];
    // some are brighter than white
    const by = Math.ceil(255 / Math.sqrt(Math.max(r, g, b, 1)) - 0.999);
    for (const [k, x] of [r, g, b].entries()) out[i * 4 + k] = Math.round(Math.sqrt(Math.max(0, x)) * by);
    out[i * 4 + 3] = by;
  }
  return out;
}

/** The same for the few colors of one thing: 4 bytes for each 3. */
const lately = new Map<string, Uint8Array>();
const had = new WeakMap<Float32Array, Uint8Array>();
export function packedColor(colors: Float32Array) {
  if (colors.length > 3) return packed(colors);
  const same = had.get(colors);
  if (same) return same;
  const key = `${colors[0]} ${colors[1]} ${colors[2]}`;
  let out = lately.get(key);
  if (!out) lately.set(key, (out = packed(colors)));
  had.set(colors, out);
  return out;
}

/** Does it work out for itself which way its faces look, or not care? */
export const flat = (m: THREE.Material) => !!(m as THREE.MeshLambertMaterial).flatShading || !!(m as THREE.MeshBasicMaterial).isMeshBasicMaterial;

/** Slim down what kits have built in `o`, before it's first drawn. The rest may be drawn from shapes that others share. */
export function slim(o: THREE.Object3D) {
  o.traverse((x) => {
    const { geometry: g, material, isMesh, userData } = x as THREE.Mesh;
    if (!isMesh || !(userData.ends || userData.swept)) return;
    if ([material].flat().every(flat)) g.deleteAttribute('normal');
    const color = g.getAttribute('color') as THREE.BufferAttribute;
    if (color.itemSize === 3) g.setAttribute('color', new THREE.BufferAttribute(packed(color.array), 4, true));
    forgetful(g);
  });
}

/** Once the graphics card has a shape, nobody here needs its numbers. */
export function forgetful(g: THREE.BufferGeometry) {
  for (const a of [...Object.values(g.attributes), g.index] as (THREE.BufferAttribute | null)[]) a?.onUpload(forget);
}

function forget(this: THREE.BufferAttribute) {
  this.array = this.array.slice(0, 0);
}
