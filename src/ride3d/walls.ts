/** Walls faced with stone, brick, plaster or boards, with the pattern to the same scale on all of them. */
import * as THREE from 'three/webgpu';
import { lit, SPAN_M, type Covering, type Facing } from './coverings';
import { SLAB, type Col, type Kit, type Xf } from './kit';

/** Lays the picture over a shape in meters, each face from the side it looks to most. `y0` is how high it will stand. */
export function fitted(g: THREE.BufferGeometry, y0 = 0) {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.computeVertexNormals();
  const [p, n] = [flat.getAttribute('position'), flat.getAttribute('normal')];
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i) + y0, p.getZ(i)];
    const [a, b, c] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    uv.set(b > a && b > c ? [x / SPAN_M, z / SPAN_M] : a > c ? [z / SPAN_M, y / SPAN_M] : [x / SPAN_M, y / SPAN_M], i * 2);
  }
  flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return flat;
}

export interface Spot {
  x?: number;
  y?: number;
  z?: number;
  ry?: number;
}

/** a fitted shape in a plain color, or with a picture over it */
export function face(k: Kit, with_: Col | Facing, g: THREE.BufferGeometry, at: Spot = {}) {
  if (typeof with_ === 'object' && 'of' in with_) k.cover(with_.of, g, lit(with_), at);
  else k.add(g, with_, at);
}

/** a block of wall on y, w × h × d */
export function block(k: Kit, color: Col, w: number, h: number, d: number, { y = 0, ...at }: Spot = {}, of: Covering = 'stone') {
  face(k, { of, color }, fitted(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), y), { y, ...at });
}

/**
 * A length of wall that follows a road, w × h × d, round the middle of `at`. `along` is how far down the wall that is,
 * so that the stones run on from one length to the next.
 */
export function course(k: Kit, color: Col, [w, h, d]: [number, number, number], along: number, at: Xf, of: Covering = 'stone') {
  const g = fitted(new THREE.BoxGeometry(w, h, d).translate(along, h / 2, 0)).translate(-along, -h / 2, 0);
  k.cover(of, g, lit({ of, color }), at);
}

/** A stone wall beside a road or a field: how high and how thick it is, how deep it goes into the ground, the flat stones along its top, which stick out a little, and how wide the pillars at its ends are (m). */
export const FIELD_WALL = { stone: '#a39a8c', h: 1, half: 0.31, deep: 0.5, cap: '#c4bbaa', capH: 0.15, out: 0.09, pillar: 0.86 };
/**
 * A length of field wall from one spot on the ground to the next. It goes up and down with the land, and its rows of stones
 * with it. `along` is how far down the wall it begins, so that they run on from one length to the next.
 */
export function fieldWall(k: Kit, a: THREE.Vector3, b: THREE.Vector3, along = 0) {
  const { stone, h, half, deep, cap, capH, out } = FIELD_WALL;
  const level = Math.hypot(b.x - a.x, b.z - a.z);
  const long = Math.hypot(level, b.y - a.y);
  const y = (a.y + b.y) / 2;
  const at = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, ry: Math.atan2(a.z - b.z, b.x - a.x), rz: Math.atan2(b.y - a.y, level) };
  course(k, stone, [long, h + deep, half * 2], along + long / 2, { ...at, y: y + (h - deep) / 2 });
  k.add(SLAB, cap, { ...at, y: y + h + capH / 2, sx: long, sy: capH, sz: (half + out) * 2 });
}

/** the pillar it ends at, a little higher than the wall */
export function fieldPillar(k: Kit, { x, y, z }: THREE.Vector3, ry: number) {
  const { stone, h, deep, cap, capH, out, pillar } = FIELD_WALL;
  block(k, stone, pillar, h + capH + deep, pillar, { x, y: y - deep, z, ry });
  k.add(SLAB, cap, { x, y: y + h + capH * 1.5, z, ry, sx: pillar + out * 2, sy: capH, sz: pillar + out * 2 });
}

/** a round wall, `foot` across at the bottom */
export function drum(k: Kit, color: Col, wide: number, h: number, { y = 0, ...at }: Spot = {}, foot = wide, sides = 18, of: Covering = 'stone') {
  const g = new THREE.CylinderGeometry(wide / 2, foot / 2, h, sides, 1).translate(0, h / 2, 0);
  const [p, n, uv] = [g.getAttribute('position'), g.getAttribute('normal'), g.getAttribute('uv')];
  const round = Math.max(1, Math.round((Math.PI * wide) / SPAN_M));
  for (let i = 0; i < uv.count; i++) {
    if (Math.abs(n.getY(i)) > 0.9) uv.setXY(i, p.getX(i) / SPAN_M, p.getZ(i) / SPAN_M);
    else uv.setXY(i, uv.getX(i) * round, (uv.getY(i) * h + y) / SPAN_M);
  }
  face(k, { of, color }, g, { y, ...at });
}
