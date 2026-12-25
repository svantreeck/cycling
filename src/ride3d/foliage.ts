/** Needles, leaves and bark over trees of every sort. */
import * as THREE from 'three/webgpu';
import { lit, SPAN_M } from './coverings';
import { LEAFY, type Col, type Kit, type Xf } from './kit';

/**
 * Lays a picture over a shape so that it runs downhill on every face: needles hang, and bark runs up the trunk. `size` is how
 * many meters each unit of the shape will be, along x, y and z.
 */
export function downhill(g: THREE.BufferGeometry, [sx, sy, sz]: [number, number, number] = [1, 1, 1]) {
  const flat = g.index ? g.toNonIndexed() : g;
  const p = flat.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  const [a, b, c, n, up, side] = Array.from({ length: 6 }, () => new THREE.Vector3());
  for (let i = 0; i < p.count; i += 3) {
    const corners = [a, b, c];
    corners.forEach((v, k) => v.set(p.getX(i + k) * sx, p.getY(i + k) * sy, p.getZ(i + k) * sz));
    n.subVectors(b, a).cross(up.subVectors(c, a)).normalize();
    // straight up the face; one that lies flat has no up, so any way will do
    up.set(0, 1, 0).addScaledVector(n, -n.y);
    if (up.lengthSq() < 1e-6) up.set(1, 0, 0);
    side.crossVectors(up.normalize(), n);
    // faces turned different ways start in different places, or all sides of a tree would look alike
    const turn = Math.round(Math.atan2(n.z, n.x) * 20) / 20;
    corners.forEach((v, k) => uv.set([v.dot(side) / SPAN_M + turn * 1.7, v.dot(up) / SPAN_M + turn * 2.3], (i + k) * 2));
  }
  flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return flat;
}

/** a cone or some other shape grown over with needles or leaves, placed as a kit places it */
export function boughs(k: Kit, color: Col, g: THREE.BufferGeometry, at: Xf, of: 'needles' | 'leaves' = 'needles') {
  const size: [number, number, number] = [at.sx ?? 1, at.sy ?? 1, at.sz ?? 1];
  k.cover(of, downhill(g.clone().scale(...size)), lit({ of, color }), { ...at, sx: 1, sy: 1, sz: 1 });
}

/** a round treetop of leaves, `w` × `h` × `d` */
export function treetop(k: Kit, color: Col, [w, h, d]: [number, number, number], at: { x?: number; y?: number; z?: number }) {
  boughs(k, color, LEAFY, { ...at, sx: w, sy: h, sz: d }, 'leaves');
}
