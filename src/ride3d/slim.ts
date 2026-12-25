/**
 * Makes the shapes of a world take less memory. They're built with 36 bytes for each corner, and Silvermere has
 * millions: on a phone, which gives a page only so much, the ride stutters once that runs out. 16 will do.
 */
import * as THREE from 'three';

/** Colors take 4 bytes instead of 12: the square roots of the colors, as the eye tells dark shades apart better than light ones, and what they were divided by to fit. */
const COLOR = '\tvColor *= color;';
/** Materials whose fourth part of a color is how much of it shows have to say so. */
export const TRUE_ALPHA = { TRUE_ALPHA: '' };
THREE.ShaderChunk.color_vertex = THREE.ShaderChunk.color_vertex.replace(COLOR, `#ifdef TRUE_ALPHA\n${COLOR}\n#else\n\tvColor.rgb *= color.rgb * color.rgb / ( color.a * color.a );\n#endif`);

/** Those 4 bytes for each color. */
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

/** Does it work out for itself which way its faces look, or not care? */
const flat = (m: THREE.Material) => !!(m as THREE.MeshLambertMaterial).flatShading || !!(m as THREE.MeshBasicMaterial).isMeshBasicMaterial;

/** Slim down what kits have built in `o`, before it's first drawn. The rest may be drawn from shapes that others share. */
export function slim(o: THREE.Object3D) {
  o.traverse((x) => {
    const { geometry: g, material, isMesh, userData } = x as THREE.Mesh;
    if (!isMesh || !userData.ends) return;
    if ([material].flat().every(flat)) g.deleteAttribute('normal');
    const color = g.getAttribute('color') as THREE.BufferAttribute;
    if (color.itemSize === 3) g.setAttribute('color', new THREE.BufferAttribute(packed(color.array), 4, true));
    // once the graphics card has them, nobody here needs them
    for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) a.onUpload(forget);
  });
}

function forget(this: THREE.BufferAttribute) {
  this.array = this.array.slice(0, 0);
}
