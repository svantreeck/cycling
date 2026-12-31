/**
 * Makes the shapes of a world take less memory. With all there is to say about a corner it takes 36 bytes, and Silvermere has
 * millions: on a phone, which gives a page only so much, the ride stutters once that runs out. 16 will do, and all are
 * shared by the triangles that meet there.
 */
import * as THREE from 'three/webgpu';

/** Colors in 4 bytes instead of 12: their square roots, as the eye tells dark shades apart better than light ones, and what they were divided by to fit (shaders.ts reads them). */
export function packed(colors: ArrayLike<number>) {
  const out = new Uint8Array((colors.length / 3) * 4);
  // written out: this is asked of every corner there is
  for (let i = 0, to = 0; i < colors.length; i += 3, to += 4) {
    const r = colors[i];
    const g = colors[i + 1];
    const b = colors[i + 2];
    // some are brighter than white
    const most = Math.max(r, g, b);
    const by = most > 1 ? Math.ceil(255 / Math.sqrt(most) - 0.999) : 255;
    out[to] = Math.round(Math.sqrt(Math.max(0, r)) * by);
    out[to + 1] = Math.round(Math.sqrt(Math.max(0, g)) * by);
    out[to + 2] = Math.round(Math.sqrt(Math.max(0, b)) * by);
    out[to + 3] = by;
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

/** corners no further apart than about this are the same one, in every way: in meters, in color, in the way they look */
const ALIKE = 1e-4;

/** Which corner each of `n` is among those that are kept, one of each that are alike, and which those are. */
function alike(attributes: THREE.BufferAttribute[], n: number) {
  const each = attributes.reduce((sum, a) => sum + a.itemSize, 0);
  const keys = new Int32Array(n * each);
  attributes.reduce((start, { array, itemSize }) => {
    roundInto(keys, start, each, array, itemSize, n);
    return start + itemSize;
  }, 0);
  const { of, from } = alikeBy(keys, each, n);
  return { of: from.length > 65_535 ? of : new Uint16Array(of), from };
}
/** The same, by `each` whole numbers that there are of one. */
export function alikeBy(keys: Int32Array, each: number, n: number) {
  const spots = 2 ** Math.ceil(Math.log2(n * 2));
  // which is kept there, counting from 1
  const table = new Int32Array(spots);
  const [of, from] = [new Uint32Array(n), new Uint32Array(n)];
  let kept = 0;
  for (let i = 0; i < n; i++) {
    let spot = spotOf(keys, i * each, each) & (spots - 1);
    while (table[spot] && !same(keys, from[table[spot] - 1] * each, i * each, each)) spot = (spot + 1) & (spots - 1);
    if (!table[spot]) {
      from[kept] = i;
      table[spot] = ++kept;
    }
    of[i] = table[spot] - 1;
  }
  return { of, from: from.subarray(0, kept) };
}
function roundInto(keys: Int32Array, start: number, each: number, array: THREE.TypedArray, size: number, n: number) {
  const by = array instanceof Float32Array ? 1 / ALIKE : 1;
  for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) keys[i * each + start + k] = Math.round(array[i * size + k] * by);
}
function spotOf(keys: Int32Array, at: number, each: number) {
  let h = 0;
  for (let k = at; k < at + each; k++) {
    h = Math.imul(h ^ keys[k], 0x9e3779b1);
    h ^= h >>> 15;
  }
  return h;
}
function same(keys: Int32Array, a: number, b: number, each: number) {
  for (let k = 0; k < each; k++) if (keys[a + k] !== keys[b + k]) return false;
  return true;
}

/** Shapes with their corners shared, for materials that care which way their faces look and for those that don't: many things may be drawn from one. */
const welds = [new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>(), new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>()];
/**
 * The same shape, with corners that are alike in every way kept once, for all the triangles that meet there: the graphics card
 * works each of them out only once, for every one of the thousands of tufts it draws. The triangles stay in the same order.
 */
export function welded(g: THREE.BufferGeometry, faceted: boolean) {
  const n = g.getAttribute('position').count;
  const all = (Object.entries(g.attributes) as [string, THREE.BufferAttribute][]).filter(([name]) => !faceted || name !== 'normal');
  // what differs from one of many to the next isn't about its corners
  if (g.index || all.some(([, a]) => a.count !== n)) return g;
  const had = welds[+faceted].get(g);
  if (had) return had;
  const { of, from } = alike(all.map(([, a]) => a), n);
  const out = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(of, 1));
  for (const [name, { array, itemSize, normalized }] of all) {
    const own = new (array.constructor as Float32ArrayConstructor)(from.length * itemSize);
    for (let i = 0; i < from.length; i++) for (let k = 0; k < itemSize; k++) own[i * itemSize + k] = array[from[i] * itemSize + k];
    out.setAttribute(name, new THREE.BufferAttribute(own, itemSize, normalized));
  }
  [out.boundingSphere, out.boundingBox] = [g.boundingSphere, g.boundingBox];
  welds[+faceted].set(g, out);
  return out;
}

/** Slim down what's in `o`, before it's first drawn. What kits have built is nobody else's; the rest may be drawn from shapes that others share. */
export function slim(o: THREE.Object3D) {
  o.traverse((x) => {
    const mesh = x as THREE.Mesh;
    if (!mesh.isMesh) return;
    const own = !!(mesh.userData.ends || mesh.userData.swept);
    mesh.geometry = slimmed(mesh.geometry, mesh.material, own);
    if (own) forgetful(mesh.geometry);
  });
}
/** A shape as slim as it can be, for that material: once it is, it stays as it is. */
export function slimmed(g: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], own: boolean) {
  const faceted = [material].flat().every(flat);
  if (own) {
    if (faceted) g.deleteAttribute('normal');
    const color = g.getAttribute('color') as THREE.BufferAttribute;
    if (color.itemSize === 3) g.setAttribute('color', new THREE.BufferAttribute(packed(color.array), 4, true));
  }
  // where faces share corners, some graphics cards get a few dots along their edges wrong: on a puff of smoke in the sky you'd see them
  const puff = (material as THREE.MeshLambertMaterial).flatShading && (material as THREE.Material).transparent;
  return puff ? g : welded(g, faceted);
}

/** Works out the box and the ball round a shape, if it hasn't been yet: as three.js does, but that asks for each corner by itself, and there are millions. */
export function measure(g: THREE.BufferGeometry) {
  if (g.boundingBox && g.boundingSphere) return g;
  const { array } = g.getAttribute('position');
  let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < array.length; i += 3) {
    x0 = Math.min(x0, array[i]);
    y0 = Math.min(y0, array[i + 1]);
    z0 = Math.min(z0, array[i + 2]);
    x1 = Math.max(x1, array[i]);
    y1 = Math.max(y1, array[i + 1]);
    z1 = Math.max(z1, array[i + 2]);
  }
  g.boundingBox ??= new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1));
  const middle = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  let most = 0;
  for (let i = 0; i < array.length; i += 3) most = Math.max(most, (array[i] - middle.x) ** 2 + (array[i + 1] - middle.y) ** 2 + (array[i + 2] - middle.z) ** 2);
  g.boundingSphere ??= new THREE.Sphere(middle, Math.sqrt(most));
  return g;
}

/** Once the graphics card has a shape, nobody here needs its numbers. */
export function forgetful(g: THREE.BufferGeometry) {
  for (const a of [...Object.values(g.attributes), g.index] as (THREE.BufferAttribute | null)[]) a?.onUpload(forget);
}

function forget(this: THREE.BufferAttribute) {
  this.array = this.array.slice(0, 0);
}
