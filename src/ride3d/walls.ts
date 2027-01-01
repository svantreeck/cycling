/** Walls faced with stone, brick, plaster or boards, with the pattern to the same scale on all of them. */
import * as THREE from 'three/webgpu';
import { lit, PIER_COURSES, SPAN_M, TURNS, type Covering, type Facing } from './coverings';
import { SLAB, type Col, type Kit, type Shape, type Xf } from './kit';

/** What lets a wall turn its corners neatly: what it's built of, how big it is (m), and whether its ends are another wall's front. */
export interface Corners {
  of: Covering;
  w: number;
  d: number;
  front?: boolean;
}
/** anything narrower keeps its stones as large as they are, and has no neat corners (m) */
const NARROW_M = 0.9;
/**
 * How to lay a picture along a side that's `long`, from its middle on: a little wider or narrower, so that both its ends are
 * where the wall can turn. Around a corner it's a row further on, so that a whole stone on one side meets a half one on the other.
 */
function turning({ of, w, d, front = false }: Corners) {
  const turns = TURNS[of];
  if (!turns) return null;
  const along = (long: number) => {
    if (long < NARROW_M) return { by: 1, from: 0 };
    const to = Math.max(1, Math.round(long / turns.every)) * turns.every;
    return { by: to / long, from: to / 2 };
  };
  return { x: { ...along(d), up: front ? 0 : turns.row }, z: { ...along(w), up: front ? turns.row : 0 } };
}

/** Lays the picture over a shape in meters, each face from the side it looks to most. `y0` is how high it will stand. Given `corners`, it's a wall round the middle. */
export function fitted(g: THREE.BufferGeometry, y0 = 0, corners?: Corners) {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.computeVertexNormals();
  const [p, n] = [flat.getAttribute('position'), flat.getAttribute('normal')];
  const uv = new Float32Array(p.count * 2);
  const turn = corners && turning(corners);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i) + y0, p.getZ(i)];
    const [a, b, c] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    if (b > a && b > c) uv.set([x / SPAN_M, z / SPAN_M], i * 2);
    else {
      const [at, how] = a > c ? [z, turn?.x] : [x, turn?.z];
      uv.set([(how ? at * how.by + how.from : at) / SPAN_M, (y + (how?.up ?? 0)) / SPAN_M], i * 2);
    }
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
export function face(k: Kit, with_: Col | Facing, g: Shape, at: Spot = {}) {
  if (typeof with_ === 'object' && 'of' in with_) k.cover(with_.of, g, lit(with_), at);
  else k.add(g, with_, at);
}

/** stone no wider than this, and about as deep and a good deal higher, is built like a pillar: chimneys, buttresses (m) */
const PILLAR_M = 1.35;
const likePillar = (w: number, h: number, d: number) => Math.max(w, d) <= PILLAR_M && Math.min(w, d) > 0.75 * Math.max(w, d) && h > 1.2 * Math.max(w, d);

/** a block of wall on y, w × h × d */
export function block(k: Kit, color: Col, w: number, h: number, d: number, { y = 0, ...at }: Spot = {}, of: Covering = 'stone') {
  if (of === 'stone' && likePillar(w, h, d)) {
    // whole courses, about half as high as it's wide
    const course = h / Math.max(1, Math.round(h / Math.min(0.5, (w + d) / 4)));
    return k.cover('pier', () => pier(w, [0, h], course, 0, d), lit({ of: 'pier', color }), { y, ...at });
  }
  face(k, { of, color }, () => fitted(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), y, { of, w, d }), { y, ...at });
}

/**
 * A length of wall that follows a road, w × h × d, round the middle of `at`. `along` is how far down the wall that is,
 * so that the stones run on from one length to the next.
 */
export function course(k: Kit, color: Col, [w, h, d]: [number, number, number], along: number, at: Xf, of: Covering = 'stone') {
  const g = () => fitted(new THREE.BoxGeometry(w, h, d).translate(along, h / 2, 0)).translate(-along, -h / 2, 0);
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
  const top = h + capH;
  k.cover('pier', () => pier(pillar, [-deep, top], top / 3, top), lit({ of: 'pier', color: stone }), { x, y, z, ry });
  k.add(SLAB, cap, { x, y: y + h + capH * 1.5, z, ry, sx: pillar + out * 2, sy: capH, sz: pillar + out * 2 });
}

/** A pillar of dressed stone from the height `from` to `to`, `wide` across (and `deep`, if it isn't square), with its stones going on round its corners. A joint is at `joint`, and the next ones a `course` apart (m). */
export function pier(wide: number, [from, to]: [number, number], course: number, joint = from, deep = wide) {
  const g = new THREE.BoxGeometry(wide, to - from, deep).translate(0, (from + to) / 2, 0).toNonIndexed();
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i) / wide, p.getY(i), p.getZ(i) / deep];
    const [nx, nz] = [Math.round(n.getX(i)), Math.round(n.getZ(i))];
    // the sides one after the other: front, right, back, left
    const round = nz > 0 ? x : nx > 0 ? 1 - z : nz < 0 ? 2 - x : 3 + z;
    uv.set([(round + 0.5) / 4, (y - joint) / (course * PIER_COURSES)], i * 2);
  }
  return g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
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
