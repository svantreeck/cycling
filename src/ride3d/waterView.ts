/**
 * Where on the screen the water is. From a town by a lake that may be no more than a strip along the horizon, and only
 * what shows in that strip has to be drawn again for the reflection.
 */
import * as THREE from 'three/webgpu';

/** a stretch of water, as triangles in the world: three numbers for each corner, three corners for each triangle */
interface Stretch {
  at: Float32Array;
  idx: Uint32Array;
  box: THREE.Box3;
}
/** a surface of water, in stretches, so that those out of view can be passed over at once */
export type Surface = Stretch[];

/** how long and wide a stretch is (m) */
const STRETCH_M = 150;

/** The surface of a mesh, or of its `outline`, in fewer triangles, if it has one (water.ts). */
export function surfaceOf(mesh: THREE.Mesh): Surface {
  mesh.updateWorldMatrix(true, false);
  const p = mesh.geometry.getAttribute('position').clone().applyMatrix4(mesh.matrixWorld);
  const idx: ArrayLike<number> = (mesh.userData as { outline?: number[] }).outline ?? mesh.geometry.index?.array ?? Array.from({ length: p.count }, (_, i) => i);
  const found = new Map<string, { at: number[]; idx: number[]; of: Map<number, number> }>();
  for (let i = 0; i < idx.length; i += 3) {
    const key = `${Math.floor(p.getX(idx[i]) / STRETCH_M)} ${Math.floor(p.getZ(idx[i]) / STRETCH_M)}`;
    let s = found.get(key);
    if (!s) found.set(key, (s = { at: [], idx: [], of: new Map() }));
    for (let k = i; k < i + 3; k++) {
      let n = s.of.get(idx[k]);
      if (n === undefined) {
        s.of.set(idx[k], (n = s.of.size));
        s.at.push(p.getX(idx[k]), p.getY(idx[k]), p.getZ(idx[k]));
      }
      s.idx.push(n);
    }
  }
  return [...found.values()].map(({ at, idx }) => ({ at: new Float32Array(at), idx: new Uint32Array(idx), box: new THREE.Box3().setFromArray(at) }));
}

/** a corner as the camera sees it, before dividing by how far off it is: x, y and w */
type Seen = [number, number, number];

/** nothing nearer to the camera than this counts (m) */
const NEAR = 0.01;
/** how far inside each edge of the view a corner is: left, right, bottom, top, and in front of the camera */
const EDGES: ((p: Seen) => number)[] = [([x, , w]) => w + x, ([x, , w]) => w - x, ([, y, w]) => w + y, ([, y, w]) => w - y, ([, , w]) => w - NEAR];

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

/** the corners of a stretch as the camera sees them, and which of the edges each is beyond, one bit for each */
let seenAt = new Float32Array(0);
let beyond = new Uint8Array(0);

/**
 * The part of the view, from (-1, -1) at the bottom left to (1, 1), that holds all the water no more than `off` meters
 * above or below the height `level`. `view` turns places in the world into places on the screen. Null if none is in view.
 *
 * This runs for every frame, over thousands of triangles, so only the few that the edge of the view cuts through take
 * more than a glance.
 */
export function waterView(waters: Surface[], view: THREE.Matrix4, level: number, off: number): THREE.Box2 | null {
  const [e0, e1, , e3, e4, e5, , e7, e8, e9, , e11, e12, e13, , e15] = view.elements;
  const sees = new THREE.Frustum().setFromProjectionMatrix(view);
  let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity];
  const show = (x: number, y: number) => {
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < bottom) bottom = y;
    if (y > top) top = y;
  };
  const corner = (n: number) => show(seenAt[n * 3] / seenAt[n * 3 + 2], seenAt[n * 3 + 1] / seenAt[n * 3 + 2]);
  for (const stretches of waters)
    for (const { at, idx, box } of stretches) {
      if (box.min.y > level + off || box.max.y < level - off || !sees.intersectsBox(box)) continue;
      const uneven = box.max.y > level + off || box.min.y < level - off;
      const n = at.length / 3;
      if (beyond.length < n) [seenAt, beyond] = [new Float32Array(n * 3), new Uint8Array(n)];
      for (let i = 0, k = 0; i < n; i++, k += 3) {
        const x = at[k];
        const y = at[k + 1];
        const z = at[k + 2];
        const sx = e0 * x + e4 * y + e8 * z + e12;
        const sy = e1 * x + e5 * y + e9 * z + e13;
        const w = e3 * x + e7 * y + e11 * z + e15;
        seenAt[k] = sx;
        seenAt[k + 1] = sy;
        seenAt[k + 2] = w;
        // in the order of EDGES
        beyond[i] = (w + sx < 0 ? 1 : 0) | (w - sx < 0 ? 2 : 0) | (w + sy < 0 ? 4 : 0) | (w - sy < 0 ? 8 : 0) | (w < NEAR ? 16 : 0);
        if (!uneven && !beyond[i]) show(sx / w, sy / w);
      }
      for (let i = 0; i < idx.length; i += 3) {
        const a = idx[i];
        const b = idx[i + 1];
        const c = idx[i + 2];
        const crossed = beyond[a] | beyond[b] | beyond[c];
        // all of it beyond one edge, or all in view and counted already
        if (beyond[a] & beyond[b] & beyond[c] || (!crossed && !uneven)) continue;
        if (uneven) {
          // no lists here: a river that comes down a mountain has hundreds of these in view
          const ya = at[a * 3 + 1];
          const yb = at[b * 3 + 1];
          const yc = at[c * 3 + 1];
          if (Math.min(ya, yb, yc) > level + off || Math.max(ya, yb, yc) < level - off) continue;
        }
        if (!crossed) {
          corner(a);
          corner(b);
          corner(c);
          continue;
        }
        let shape = [a, b, c].map((n): Seen => [seenAt[n * 3], seenAt[n * 3 + 1], seenAt[n * 3 + 2]]);
        for (let k = 0; k < EDGES.length && shape.length; k++) if (crossed & (1 << k)) shape = cut(shape, EDGES[k]);
        for (const [x, y, w] of shape) show(x / w, y / w);
      }
    }
  return left > right ? null : new THREE.Box2(new THREE.Vector2(left, bottom), new THREE.Vector2(right, top));
}
