/**
 * The flying school's hangar, under an arched roof, its doors slid open: from the road you look in at its front (+z), whose
 * middle is at the origin. The floor is the ground's, which isn't level (pavement.ts).
 */
import * as THREE from 'three/webgpu';
import { SPAN_M } from '../coverings';
import { BLOB, BOX, CYL12, CYL8, cyl, shade, SLAB, type Kit } from '../kit';
import { LANTERN } from '../lights';
import { farPane } from '../openings';
import { block, face, fitted } from '../walls';
import { HANGAR } from './land';
import { propeller } from './planes';
import { flatSign, showing } from './signs';
import { TEAL, WHITE } from './terminal';

const { w: WIDE, d: DEEP, h: HIGH, rise: RISE } = HANGAR;
const HALF = WIDE / 2;
/** the arch is part of a circle this large, and its middle is so far below the eaves (m) */
const R = (HALF * HALF + RISE * RISE) / (2 * RISE);
const DOWN = R - RISE;
const REACH = Math.asin(HALF / R);
const PIECES = 16;
/** how high the roof is, `x` from the middle */
const archAt = (x: number) => HIGH - DOWN + Math.sqrt(R * R - x * x);
/** the way in: half as wide as it is, and how high (m) */
const DOOR = { half: 8.3, high: 4.7 };
/** a door's width, and where the two on each side stand, slid open: as far out as they go under the arch */
const LEAF = { w: 2.7, x: [8.5, 9.05] };
/** the band of the roof that has the name of the place on it, facing the road: from here to here up the arch, from its eaves (m), and how long it is */
export const ROOF_SIGN = { from: 1.1, to: 3.5, long: 23 };

const SHEET = '#b3bfbd';
const INSIDE = '#7d8a8b';
const STEEL = '#5c666b';
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A piece of the arch, `out` meters off it: between two spots along it, as meters from its top, and from one z to another. `inward`: it's seen from below. */
export function archPiece(s0: number, s1: number, z0: number, z1: number, { out = 0, inward = false, pieces = PIECES } = {}) {
  const [pos, way, uv, of]: number[][] = [[], [], [], []];
  for (let i = 0; i <= pieces; i++) {
    const a = (s0 + ((s1 - s0) * i) / pieces) / R;
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    for (const z of [z0, z1]) {
      pos.push(sin * (R + out), HIGH - DOWN + cos * (R + out), z);
      way.push(...(inward ? [-sin, -cos, 0] : [sin, cos, 0]));
      uv.push(z / SPAN_M, (a * R) / SPAN_M);
    }
    const n = i * 2;
    if (i) of.push(...(inward ? [n - 2, n, n - 1, n - 1, n, n + 1] : [n - 2, n - 1, n, n - 1, n + 1, n]));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(way, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g.setIndex(of);
}
/** the roof's own sign, on the side toward the road (-x), to be read from there */
function roofSign() {
  const pieces = 4;
  const g = archPiece(-REACH * R + ROOF_SIGN.from, -REACH * R + ROOF_SIGN.to, -DEEP / 2 - ROOF_SIGN.long / 2, -DEEP / 2 + ROOF_SIGN.long / 2, { out: 0.2, pieces });
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, i % 2, Math.floor(i / 2) / pieces);
  return showing(g, 'roof');
}

/** The front or the back: what's under the arch, but for the way in. */
function gableEnd(open: boolean) {
  const arch = Array.from({ length: PIECES + 1 }, (_, i) => {
    const x = HALF - (WIDE * i) / PIECES;
    return new THREE.Vector2(x, archAt(x));
  });
  const { half, high } = DOOR;
  const foot = open ? [[-HALF, -1], [-half, -1], [-half, high], [half, high], [half, -1], [HALF, -1]] : [[-HALF, -1], [HALF, -1]];
  return new THREE.ShapeGeometry(new THREE.Shape([...arch, ...foot.map(([x, y]) => new THREE.Vector2(x, y))]));
}

/** `lit` is what glows after dark (`k` again by day), and `signs` have the sheet on them (signs.ts) */
export function hangar(k: Kit, lit: Kit, signs: Kit, dusk: boolean) {
  const glass = dusk ? '#ffcf86' : '#4a6476';
  const all = REACH * R;
  k.cover('metal', archPiece(-all - 0.45, all + 0.45, -DEEP - 0.5, 0.5, { out: 0.12 }), new THREE.Color(SHEET).multiplyScalar(1.24));
  k.add(archPiece(-all, all, -DEEP, 0, { inward: true }), INSIDE);
  // its edge at the front and at the back
  for (const [z, way] of [[0.5, 1], [-DEEP - 0.5, -1]])
    for (let i = 0; i < PIECES; i++) {
      const [a, b] = [i, i + 1].map((n) => ((n / PIECES) * 2 - 1) * (REACH + 0.027));
      k.tube(BOX, TEAL, V(Math.sin(a) * (R + 0.02), HIGH - DOWN + Math.cos(a) * (R + 0.02), z - way * 0.08), V(Math.sin(b) * (R + 0.02), HIGH - DOWN + Math.cos(b) * (R + 0.02), z - way * 0.08), 0.3);
    }
  signs.add(roofSign(), '#ffffff');
  face(k, { of: 'metal', color: '#c3cdca' }, fitted(gableEnd(true)));
  face(k, { of: 'metal', color: '#c3cdca' }, fitted(gableEnd(false)), { z: -DEEP, ry: Math.PI });
  k.add(gableEnd(false), INSIDE, { z: -DEEP + 0.04 });
  for (const s of [-1, 1]) {
    block(k, '#a9694f', 0.36, 2, DEEP, { x: s * (HALF - 0.05), y: -1.1, z: -DEEP / 2 }, 'brick');
    block(k, '#c3cdca', 0.24, HIGH - 0.8, DEEP, { x: s * (HALF - 0.05), y: 0.9, z: -DEEP / 2 }, 'metal');
    k.push(s * (HALF + 0.09), 2.15, 0, (s * Math.PI) / 2);
    if (dusk) lit.push(s * (HALF + 0.09), 2.15, 0, (s * Math.PI) / 2);
    for (let i = 0; i < 7; i++) {
      k.push(s * (3.4 + i * 4.2), 0, 0);
      if (dusk) lit.push(s * (3.4 + i * 4.2), 0, 0);
      farPane(k, lit, 2.5, 1.3, { window: glass, trim: WHITE });
      k.pop();
      if (dusk) lit.pop();
    }
    k.pop();
    if (dusk) lit.pop();
  }
  front(k);
  signs.add(flatSign('school', 8.7, 1.2), '#ffffff', { y: 5.72, z: 0.1 });
  inside(k, lit, dusk);
}

/** The rail its doors hang from, the doors themselves, slid to either side, and what's over them. */
function front(k: Kit) {
  k.add(SLAB, STEEL, { y: DOOR.high + 0.12, z: 0.24, sx: 21, sy: 0.26, sz: 0.4 });
  for (const s of [-1, 1])
    for (const [i, x] of LEAF.x.entries()) {
      k.push(s * x, 0, 0.18 + i * 0.16);
      const [w, h] = [LEAF.w, DOOR.high + 0.05];
      k.add(BOX, i ? TEAL : shade(TEAL, 0.85), { y: -0.6, sx: w, sy: h + 0.6, sz: 0.1 });
      for (const y of [0.25, 2.75, h - 0.2]) k.add(SLAB, WHITE, { y, z: 0.07, sx: w, sy: 0.14, sz: 0.06 });
      for (const e of [-1, 1]) k.add(BOX, WHITE, { x: e * (w / 2 - 0.08), z: 0.07, sx: 0.14, sy: h, sz: 0.06 });
      // braced below, with small windows above
      k.tube(BOX, WHITE, V(-w / 2 + 0.1, 0.3, 0.07), V(w / 2 - 0.1, 2.7, 0.07), 0.1);
      for (const e of [-1, 0, 1]) k.add(SLAB, '#4a6476', { x: e * 0.8, y: 3.62, z: 0.06, sx: 0.68, sy: 1.35, sz: 0.04 });
      k.pop();
    }
  // a propeller over the sign
  k.push(0, 7.55, 0.3);
  k.add(CYL12, TEAL, { z: -0.14, rx: Math.PI / 2, sx: 0.95, sy: 0.12, sz: 0.95 });
  propeller(k, 1.7, 2, 0.12, '#8a5f3c');
  k.pop();
  // lamps on arms, that shine on it
  for (const x of [-3.6, 0, 3.6]) {
    k.tube(CYL8, STEEL, V(x, 6.55, 0.05), V(x, 6.75, 0.85), 0.06);
    k.add(cyl(8, 0.2), TEAL, { x, y: 6.52, z: 0.9, sx: 0.42, sy: 0.24, sz: 0.42 });
  }
}

/** Ribs under the roof, lamps, and what a mechanic needs. */
function inside(k: Kit, lit: Kit, dusk: boolean) {
  for (let z = -4; z > -DEEP + 1; z -= 5.6) {
    for (let i = 0; i < 10; i++) {
      const [a, b] = [i, i + 1].map((n) => ((n / 10) * 2 - 1) * REACH);
      k.tube(BOX, STEEL, V(Math.sin(a) * (R - 0.16), HIGH - DOWN + Math.cos(a) * (R - 0.16), z), V(Math.sin(b) * (R - 0.16), HIGH - DOWN + Math.cos(b) * (R - 0.16), z), 0.17);
    }
    k.tube(CYL8, STEEL, V(-HALF + 0.3, HIGH + 0.2, z), V(HALF - 0.3, HIGH + 0.2, z), 0.09);
    for (const x of [-4.5, 4.5]) {
      k.tube(CYL8, STEEL, V(x, archAt(x) - 0.2, z), V(x, 5.5, z), 0.04);
      k.add(cyl(10, 0.18), '#e9e4d4', { x, y: 5.28, z, sx: 0.72, sy: 0.26, sz: 0.72 });
      lit.add(BLOB, '#fff0c4', { x, y: 5.28, z, sx: 0.34, sy: 0.24, sz: 0.34 });
    }
    if (dusk) lit.lamp(0, 5.1, z, { ...LANTERN, reach: 14, pool: 9 });
  }
  // a bench along the back with an engine on it, shelves, drums, and steps to stand on
  k.push(0, 0.15, -DEEP + 1.1);
  k.add(BOX, '#8a6a48', { x: -5, y: 0.78, sx: 7, sy: 0.1, sz: 1.1 });
  for (const x of [-8.2, -5, -1.8]) k.add(BOX, '#6d5236', { x, y: -0.5, sx: 0.16, sy: 1.28, sz: 0.9 });
  k.add(BOX, '#7c8a8c', { x: 5.4, y: -0.4, sx: 5, sy: 2.9, sz: 0.55 });
  for (let i = 0; i < 9; i++) k.add(BOX, ['#c8402f', '#e0b04a', '#3f7fb0', '#e9e4d4'][i % 4], { x: 3.5 + (i % 3) * 1.9, y: 0.35 + Math.floor(i / 3) * 0.8, z: 0.3, sx: 1.2, sy: 0.5, sz: 0.2 });
  k.pop();
  k.push(-6.5, 1.75, -DEEP + 1.2, 0.5);
  k.add(CYL12, '#8b939a', { z: -0.3, rx: Math.PI / 2, sx: 0.7, sy: 0.6, sz: 0.7 });
  for (let i = 0; i < 7; i++) k.tube(CYL8, '#5a6067', V(0, 0, 0), V(Math.cos((i / 7) * 6.283) * 0.62, Math.sin((i / 7) * 6.283) * 0.62, 0), 0.22);
  k.pop();
  for (const [x, z, c] of [[9.8, -6, '#c8402f'], [9.8, -7, '#c8402f'], [10.4, -6.5, '#2f6fb0'], [9.9, -8, '#e0b04a']] as const) k.add(CYL12, c, { x, y: -0.4, z, sx: 0.66, sy: 1.6, sz: 0.66 });
}
