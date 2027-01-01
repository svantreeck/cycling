/** What stands about on the airfield and in front of it: a fence to look over, what planes need on the ground, a board by the road, and lamps. */
import * as THREE from 'three/webgpu';
import { cafeTable, picnicTable, streetLamp } from '../camp';
import { lit } from '../coverings';
import { BLOB, BOX, cyl, CYL12, CYL8, rng, SLAB, type Col, type Kit } from '../kit';
import { LANTERN } from '../lights';
import { parkedBike } from '../parkedBike';
import { bench, trolley, tub } from '../station';
import { RUNWAY } from './land';
import { LINER_DOOR } from './planes';
import { flatSign } from './signs';
import { TEAL, WHITE } from './terminal';

const TIRE = '#25272c';
const STEEL = '#8b949b';
const RED = '#c23a2e';
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** the fence people watch from, along the road (land.ts), and how high its rails are (m) */
export const FENCE = { from: 30, to: 150, l: 18, every: 2.5, rails: [0.45, 0.9] };
/** the windsock's pole, and where the sock hangs (m) */
export const SOCK = { a: 116, l: 79.5, high: 6.4 };
/** the steps up to the airliner: how far each comes out, and how high it is (m) */
const TREAD = { run: 0.31, rise: 0.24 };
/** and where whoever's next stands, from the middle of the plane's wheels */
export const STAIRS_FOOT = LINER_DOOR.x + 0.5 + Math.round(LINER_DOOR.y / TREAD.rise) * TREAD.run;

/** a frame of its own for whatever stands at a spot, its front that way (as in STANDS), in the kits that aren't there twice */
type Put = (a: number, l: number, way: number, draw: () => void) => void;

/** `lit` is what glows after dark (`k` again by day), and `signs` have the sheet on them (signs.ts) */
export function yard(k: Kit, lit: Kit, signs: Kit, put: Put, dusk: boolean) {
  const rand = rng(4117);
  put(124, 50, 1.2, () => fuelTruck(k));
  // the airliner's cases, on their way to it
  put(51.5, 47.5, -0.35, () => tug(k));
  for (const [a, l, way] of [[48.9, 48.4, -0.32], [46.4, 49.1, -0.25]]) put(a, l, way + Math.PI / 2, () => trolley(k));
  put(SOCK.a, SOCK.l, 0, () => {
    const n = 5;
    for (let i = 0; i < n; i++) k.add(CYL8, i % 2 ? RED : WHITE, { y: i ? (i * SOCK.high) / n : -0.4, sx: 0.16, sy: SOCK.high / n + (i ? 0 : 0.4), sz: 0.16 });
    k.add(CYL12, '#d8d2c2', { y: -0.4, sx: 1.2, sy: 0.55, sz: 1.2 });
  });
  // lamps along both edges of the runway, red ones across its ends
  const { from, to, near, far } = RUNWAY;
  const lamp = (a: number, l: number, color: Col) =>
    put(a, l, 0, () => {
      k.add(CYL8, STEEL, { y: -0.2, sx: 0.12, sy: 0.42, sz: 0.12 });
      lit.add(BLOB, color, { y: 0.28, sx: 0.26, sy: 0.24, sz: 0.26 });
    });
  for (let a = from + 6; a < to; a += 31.8) for (const l of [near - 0.9, far + 0.9]) lamp(a, l, dusk ? '#fff3cf' : '#f3f0e6');
  for (const a of [from - 1, to + 1]) for (let l = near + 1; l < far; l += 4.5) lamp(a, l, dusk ? '#ff5a3c' : RED);
  // chocks under the wheels of those that stay
  for (const [a, l] of [[97, 37], [115, 38], [132, 39]]) put(a, l, 2.35, () => { for (const x of [-0.95, 0.95]) for (const z of [-0.42, 0.42]) k.add(BOX, '#e0b04a', { x, z, sx: 0.32, sy: 0.16, sz: 0.14 }); });

  // in front of the terminal: tables under parasols on one side, bicycles on the other, and flowers by the door
  for (const [a, l] of [[-9, 24.9], [-12.6, 25.3]]) put(a, l, 0, () => cafeTable(k, rand, ['#2a7b82', '#f6f0e2']));
  for (const [i, c] of ['#c23a2e', '#2f6fb0', '#e0b04a'].entries()) put(9.2 + i * 1.1, 24.8, -Math.PI / 2, () => parkedBike(k, 0, 0, 0, 0, c));
  for (const a of [-5.6, 5.6]) put(a, 25.6, 0, () => tub(k, rand));
  for (const [a, way] of [[76, -Math.PI / 2], [109, -Math.PI / 2]]) put(a, FENCE.l - 1.7, way, () => bench(k));
  put(36, FENCE.l - 2.4, 0.2, () => picnicTable(k));
  for (const a of [44, 88, 141]) put(a, 26.3, 0, () => streetLamp(k, lit, 0, 0, 0, dusk));

  // by the road, before you get there
  put(-47, 8.4, Math.PI - 0.32, () => {
    const [w, h, up] = [3.5, 1.75, 1.95];
    for (const e of [-1, 1]) {
      k.add(BOX, WHITE, { x: e * (w / 2 + 0.12), y: -1, sx: 0.2, sy: up + h / 2 + 1.22, sz: 0.2 });
      k.add(BLOB, WHITE, { x: e * (w / 2 + 0.12), y: up + h / 2 + 0.32, sx: 0.32, sy: 0.32, sz: 0.32 });
    }
    k.add(SLAB, WHITE, { y: up, sx: w + 0.1, sy: h + 0.1, sz: 0.1 });
    signs.add(flatSign('board', w, h), '#ffffff', { y: up, z: 0.06 });
    if (dusk) lit.lamp(0, up + h / 2 + 0.3, 0.9, LANTERN);
  });
}

/** White posts with two rails. `at` is where they stand, on the ground. */
export function fence(k: Kit, at: THREE.Vector3[]) {
  at.forEach((p, i) => {
    const q = at[i + 1];
    const to = q ?? p.clone().add(p).sub(at[i - 1]);
    k.add(BOX, WHITE, { x: p.x, y: p.y - 0.4, z: p.z, ry: Math.atan2(p.z - to.z, to.x - p.x), sx: 0.12, sy: 1.46, sz: 0.12 });
    if (q) for (const up of FENCE.rails) k.tube(BOX, WHITE, V(p.x, p.y + up, p.z), V(q.x, q.y + up, q.z), 0.09);
  });
}

/** Steps on wheels up to the airliner's door, on its left: in the plane's own frame, on the ground. */
export function stairs(k: Kit) {
  const { x, y, z } = LINER_DOOR;
  const n = Math.round(y / TREAD.rise);
  const [x0, x1] = [x + 0.5, x + 0.5 + n * TREAD.run];
  const [half, up] = [0.55, 0.95];
  k.push(0, 0, z);
  k.add(SLAB, TEAL, { x: x + 0.28, y: y - 0.05, sx: 0.62, sy: 0.08, sz: half * 2 });
  for (let i = 1; i < n; i++) k.add(SLAB, '#cfd5d9', { x: x0 + (i - 0.5) * TREAD.run, y: y * (1 - i / n), sx: TREAD.run + 0.02, sy: 0.06, sz: half * 2 });
  for (const s of [-1, 1]) {
    const at = s * (half + 0.03);
    k.tube(BOX, TEAL, V(x0 - 0.1, y - 0.1, at), V(x1, 0.02, at), 0.16);
    k.tube(CYL8, WHITE, V(x0 - 0.05, y + up, at), V(x1 - 0.1, up + 0.1, at), 0.06);
    k.tube(CYL8, WHITE, V(x0 - 0.05, y + up, at), V(x - 0.02, y + up, at), 0.06);
    for (const t of [0, 0.5, 1]) {
      const [px, py] = [x0 + (x1 - x0 - 0.15) * t, y * (1 - t)];
      k.add(CYL8, WHITE, { x: px, y: py, z: at, sx: 0.05, sy: up + 0.06, sz: 0.05 });
    }
    // what carries it
    k.add(BOX, STEEL, { x: x0 + 0.1, y: 0.2, z: at, sx: 0.1, sy: y - 0.4, sz: 0.1 });
    k.tube(BOX, STEEL, V(x0 + 0.1, 0.3, at), V(x1 - 0.7, 0.3, at), 0.09);
    for (const wx of [x0 + 0.15, x1 - 0.8]) k.add(CYL12, TIRE, { x: wx, y: 0.19, z: at - 0.06, rx: Math.PI / 2, sx: 0.38, sy: 0.12, sz: 0.38 });
  }
  k.pop();
}

/** four wheels under something: half as far apart as they are, and how large (m) */
function wheels(k: Kit, x: number, zs: number[], r: number) {
  for (const z of zs) for (const s of [-1, 1]) {
    k.add(CYL12, TIRE, { x: s * x + 0.13, y: r, z, rz: Math.PI / 2, sx: r * 2, sy: 0.26, sz: r * 2 });
    k.add(CYL8, '#d9d4c6', { x: s * x + (s > 0 ? 0.15 : 0.13), y: r, z, rz: Math.PI / 2, sx: r, sy: 0.28, sz: r });
  }
}

/** A red tank with a round-nosed cab before it, that goes from plane to plane. */
function fuelTruck(k: Kit) {
  const glass = '#33485a';
  k.add(BOX, '#3a3e44', { y: 0.5, z: -0.3, sx: 1.5, sy: 0.18, sz: 5.4 });
  wheels(k, 0.85, [1.75, -1.9], 0.44);
  // the hood, wings over its wheels, and the cab
  k.add(cyl(12, 0.44).rotateX(Math.PI / 2), RED, { y: 1.02, z: 1.45, sx: 1.25, sy: 1.05, sz: 1.35 });
  for (const s of [-1, 1]) {
    k.add(BLOB, RED, { x: s * 0.82, y: 0.78, z: 1.75, sx: 0.5, sy: 0.82, sz: 1.35 });
    k.add(BLOB, '#f6efd8', { x: s * 0.5, y: 1.1, z: 2.62, sx: 0.26, sy: 0.26, sz: 0.18 });
  }
  for (const y of [0.86, 1, 1.14]) k.add(SLAB, '#d5d9dc', { y, z: 2.72, sx: 0.66, sy: 0.05, sz: 0.06 });
  k.add(BOX, RED, { y: 0.6, z: 0.88, sx: 1.7, sy: 1, sz: 1.2 });
  k.add(BOX, glass, { y: 1.6, z: 0.86, sx: 1.58, sy: 0.6, sz: 1.08 });
  for (const x of [-0.79, 0.79]) for (const z of [0.32, 1.4]) k.add(BOX, RED, { x, y: 1.6, z, sx: 0.1, sy: 0.6, sz: 0.1 });
  k.add(cyl(4, 0.6).rotateY(Math.PI / 4), RED, { y: 2.2, z: 0.86, sx: 2.44, sy: 0.16, sz: 1.76 });
  // the tank, with a white band round it, and its lid
  k.add(cyl(16).rotateX(Math.PI / 2), RED, { y: 1.55, z: -3.05, sx: 1.8, sy: 1.62, sz: 3.2 });
  k.add(cyl(16).rotateX(Math.PI / 2), WHITE, { y: 1.55, z: -1.95, sx: 1.83, sy: 1.65, sz: 1 });
  for (const z of [-3.07, 0.02]) k.add(cyl(16).rotateX(Math.PI / 2), STEEL, { y: 1.55, z, sx: 1.86, sy: 1.68, sz: 0.09 });
  k.add(CYL12, STEEL, { y: 2.3, z: -1.45, sx: 0.55, sy: 0.16, sz: 0.55 });
  // a reel of hose at the back
  k.add(cyl(12).translate(0, -0.5, 0).rotateZ(Math.PI / 2), '#2b2e34', { y: 0.95, z: -3.35, sx: 0.8, sy: 0.7, sz: 0.7 });
  k.add(BOX, '#3a3e44', { y: 0.5, z: -3.35, sx: 1.1, sy: 0.12, sz: 0.8 });
}

/** The little tractor that pulls the carts. */
function tug(k: Kit) {
  const YELLOW = '#e2ab2c';
  wheels(k, 0.55, [0.72, -0.62], 0.27);
  k.add(BOX, YELLOW, { y: 0.32, z: 0.62, sx: 1.05, sy: 0.6, sz: 1.05 });
  k.add(BOX, YELLOW, { y: 0.32, z: -0.55, sx: 1.05, sy: 0.32, sz: 1.3 });
  k.add(BOX, '#3a3029', { y: 0.64, z: -0.55, sx: 0.6, sy: 0.14, sz: 0.5 });
  k.add(BOX, '#3a3029', { y: 0.7, z: -0.84, sx: 0.6, sy: 0.5, sz: 0.1 });
  k.tube(CYL8, '#2b2e34', V(0, 0.85, 0.1), V(0, 1.12, -0.16), 0.05);
  k.add(new THREE.TorusGeometry(0.17, 0.025, 5, 12), '#2b2e34', { y: 1.13, z: -0.17, rx: -0.8 });
  for (const x of [-0.34, 0.34]) k.add(BLOB, '#f6efd8', { x, y: 0.72, z: 1.16, sx: 0.18, sy: 0.18, sz: 0.1 });
  k.tube(CYL8, STEEL, V(0, 0.42, -1.2), V(0, 0.45, -1.75), 0.07);
}

/** The windsock itself, from its ring at the origin out along +z, striped, narrower toward its end. */
export function windsock(k: Kit) {
  const n = 5;
  const [long, r0, r1] = [2.7, 0.42, 0.2];
  for (let i = 0; i < n; i++) {
    const [a, b] = [i / n, (i + 1) / n].map((t) => r0 + (r1 - r0) * t);
    const [z0, z1] = [(i / n) * long, ((i + 1) / n) * long];
    const out = new THREE.CylinderGeometry(b, a, z1 - z0, 14, 1, true).rotateX(Math.PI / 2);
    const within = out.clone().setIndex([...out.index!.array].reverse());
    within.computeVertexNormals();
    for (const side of [out, within]) k.cover('canvas', side, lit({ of: 'canvas', color: i % 2 ? '#f6f1e4' : '#ee7a2b' }), { z: (z0 + z1) / 2 });
  }
  // with the cloth's picture too, so that it's all drawn at once
  k.cover('canvas', new THREE.TorusGeometry(r0, 0.03, 5, 14), lit({ of: 'canvas', color: STEEL }));
}
