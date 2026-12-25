/**
 * Where on the screen the water is. From a town by a lake that may be no more than a strip along the horizon, and only
 * what shows in that strip has to be drawn again for the reflection.
 */
import * as THREE from 'three';

/** a surface of water, as triangles in the world: three numbers for each corner, three corners for each triangle */
export interface Surface {
  at: Float32Array;
  idx: ArrayLike<number>;
}

export function surfaceOf(mesh: THREE.Mesh): Surface {
  mesh.updateWorldMatrix(true, false);
  const p = mesh.geometry.getAttribute('position').clone().applyMatrix4(mesh.matrixWorld);
  return { at: p.array as Float32Array, idx: mesh.geometry.index?.array ?? Array.from({ length: p.count }, (_, i) => i) };
}

/** a corner as the camera sees it, before dividing by how far off it is: x, y and w */
type Seen = [number, number, number];

/** how far inside each edge of the view a corner is: left, right, bottom, top, and in front of the camera */
const EDGES: ((p: Seen) => number)[] = [([x, , w]) => w + x, ([x, , w]) => w - x, ([, y, w]) => w + y, ([, y, w]) => w - y, ([, , w]) => w - 0.01];

/** the part of a shape on the inner side of an edge */
function cut(shape: Seen[], inside: (p: Seen) => number) {
  const out: Seen[] = [];
  shape.forEach((a, i) => {
    const b = shape[(i + 1) % shape.length];
    const [ia, ib] = [inside(a), inside(b)];
    if (ia >= 0) out.push(a);
    if (ia >= 0 === ib >= 0) return;
    const t = ia / (ia - ib);
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  });
  return out;
}

/**
 * The part of the view, from (-1, -1) at the bottom left to (1, 1), that holds all the water no more than `off` meters
 * above or below the height `level`. `view` turns places in the world into places on the screen. Null if none is in view.
 */
export function waterView(waters: Surface[], view: THREE.Matrix4, level: number, off: number): THREE.Box2 | null {
  const e = view.elements;
  const box = new THREE.Box2();
  for (const { at, idx } of waters) {
    const seen = (i: number): Seen => {
      const [x, y, z] = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
      return [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[3] * x + e[7] * y + e[11] * z + e[15]];
    };
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]];
      const [ya, yb, yc] = [at[a * 3 + 1], at[b * 3 + 1], at[c * 3 + 1]];
      if (Math.min(ya, yb, yc) > level + off || Math.max(ya, yb, yc) < level - off) continue;
      let shape = [seen(a), seen(b), seen(c)];
      for (const edge of EDGES) {
        const in3 = shape.filter((p) => edge(p) >= 0).length;
        if (in3 < shape.length) shape = in3 ? cut(shape, edge) : [];
        if (!shape.length) break;
      }
      for (const [x, y, w] of shape) {
        box.min.set(Math.min(box.min.x, x / w), Math.min(box.min.y, y / w));
        box.max.set(Math.max(box.max.x, x / w), Math.max(box.max.y, y / w));
      }
    }
  }
  return box.isEmpty() ? null : box;
}
