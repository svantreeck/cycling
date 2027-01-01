/**
 * A shop up in the snow that lets snowmobiles by the day: a garage with one on the lift, the rest of them in a row
 * outside, and a trail beside it where a few are out for a spin, over a jump and round again.
 */
import * as THREE from 'three/webgpu';
import { ofCloth } from '../cloth';
import { BOX, CYL12, CYL8, cyl, DOME, Kit, ROCK, shade, SLAB, type Col } from '../kit';
import { door, pane, TRIM } from '../openings';
import { gable, lean, type Roof } from '../roofs';
import { boards, picture, raised, write } from '../signs';
import type { Site } from '../stonework';
import type { OnLine } from '../sweep';
import { smooth } from '../terrain';
import { block } from '../walls';
import { TALL_M, Weebles } from '../weeble';
import { WHITE } from '../gates';
import { moves } from '../scenery';
import { CHIMNEY } from '../smoke';

const DARK = '#23262d';
const STEEL = '#8f98a1';
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------ one of them

/** its hood and sides, from a side view (forward is +z), drawn in toward the nose */
const HULL = (() => {
  const side = [[-0.1, 0.4], [-0.16, 0.82], [0.08, 0.97], [0.46, 0.95], [1.04, 0.7], [1.36, 0.47], [1.3, 0.34], [0.85, 0.27]].map(([z, y]) => new THREE.Vector2(z, y));
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(side), { depth: 0.52, bevelThickness: 0.08, bevelSize: 0.05, bevelSegments: 1, steps: 1 }).translate(0, 0, -0.26).rotateY(-Math.PI / 2);
  g.clearGroups();
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - 0.46 * smooth((p.getZ(i) - 0.1) / 1.2)));
  return g;
})();
const WHEEL = cyl(10);
/** where whoever rides it sits (m) */
export const SEAT = { y: 0.74, z: -0.5 };

/** A snowmobile, its front toward +z: about 3 m long. `lamp` takes its headlights. */
export function snowmobile(k: Kit, lamp: Kit, paint: Col, trim: Col = WHITE) {
  // the track, over its wheels
  k.add(BOX, DARK, { y: 0.02, z: -0.56, sx: 0.42, sy: 0.4, sz: 1.24 });
  for (const z of [-1.18, 0.06]) k.add(WHEEL, DARK, { x: -0.21, y: 0.22, z, rz: -Math.PI / 2, sx: 0.4, sy: 0.42, sz: 0.4 });
  for (let i = 0; i < 6; i++) {
    const a = 0.35 + i * 0.5;
    k.add(SLAB, '#3a3f49', { y: 0.22 - Math.cos(a) * 0.205, z: -1.18 - Math.sin(a) * 0.205, rx: a, sx: 0.4, sy: 0.05, sz: 0.05 });
  }
  for (const s of [-1, 1]) {
    k.add(SLAB, STEEL, { x: s * 0.222, y: 0.13, z: -0.56, sx: 0.02, sy: 0.05, sz: 1.2 });
    for (const z of [-1.16, -0.78, -0.4, -0.02]) k.add(WHEEL, '#c9ced3', { x: s * 0.218 - 0.012, y: 0.2, z, rz: -Math.PI / 2, sx: 0.2, sy: 0.024, sz: 0.2 });
  }
  // what covers it, with the seat on top, a flap behind and a bar to lift it by
  k.add(BOX, STEEL, { y: 0.44, z: -0.62, sx: 0.5, sy: 0.07, sz: 1.42 });
  k.add(SLAB, DARK, { y: 0.32, z: -1.45, rx: 0.4, sx: 0.44, sy: 0.4, sz: 0.03 });
  k.add(SLAB, DARK, { y: 0.63, z: -0.56, rx: -0.04, sx: 0.36, sy: 0.24, sz: 0.92 });
  k.add(SLAB, '#33383f', { y: 0.73, z: -0.5, rx: -0.06, sx: 0.4, sy: 0.08, sz: 0.86 });
  k.add(SLAB, paint, { y: 0.6, z: -1.05, sx: 0.4, sy: 0.18, sz: 0.2 });
  for (const s of [-1, 1]) {
    k.tube(CYL8, DARK, at(s * 0.2, 0.52, -1.2), at(s * 0.2, 0.74, -1.42), 0.045);
    k.add(SLAB, trim, { x: s * 0.19, y: 0.6, z: -0.6, sx: 0.02, sy: 0.05, sz: 0.8 });
    // boards for the feet
    k.add(SLAB, '#5c646c', { x: s * 0.34, y: 0.4, z: -0.5, sx: 0.2, sy: 0.04, sz: 0.95 });
  }
  k.add(SLAB, DARK, { y: 0.74, z: -1.42, sx: 0.44, sy: 0.05, sz: 0.05 });
  k.add(SLAB, '#d8322a', { y: 0.61, z: -1.16, sx: 0.28, sy: 0.08, sz: 0.03 });

  // the hood
  k.add(HULL, paint);
  k.add(BOX, DARK, { y: 0.2, z: 0.36, sx: 0.46, sy: 0.2, sz: 1.1 });
  for (const s of [-1, 1]) {
    k.push(s * 0.335, 0, 0.34, s * -0.13);
    k.add(SLAB, trim, { y: 0.77, rx: 0.2, sx: 0.02, sy: 0.07, sz: 0.66 });
    k.add(SLAB, DARK, { y: 0.56, z: 0.02, rx: 0.08, sx: 0.02, sy: 0.17, sz: 0.46 });
    k.pop();
    lamp.add(SLAB, '#fff3cf', { x: s * 0.13, y: 0.645, z: 1.13, rx: 0.62, sx: 0.17, sy: 0.06, sz: 0.1 });
  }
  k.add(SLAB, shade(paint, 0.72), { y: 0.905, z: 0.68, rx: 0.42, sx: 0.2, sy: 0.05, sz: 0.5 });
  // the windshield, in three parts, and the handlebars
  k.push(0, 1.08, 0.27);
  k.add(SLAB, '#39485a', { rx: -0.62, sx: 0.36, sy: 0.4, sz: 0.025 });
  for (const s of [-1, 1]) k.add(SLAB, '#2c3847', { x: s * 0.235, y: -0.03, z: -0.05, rx: -0.55, ry: s * 0.6, sx: 0.16, sy: 0.32, sz: 0.025 });
  k.pop();
  k.tube(CYL8, DARK, at(0, 0.85, 0.12), at(0, 1.08, -0.04), 0.06);
  k.add(SLAB, STEEL, { y: 1.08, z: -0.05, sx: 0.66, sy: 0.04, sz: 0.04 });
  for (const s of [-1, 1]) k.add(SLAB, DARK, { x: s * 0.36, y: 1.075, z: -0.08, ry: s * 0.35, sx: 0.18, sy: 0.06, sz: 0.06 });

  // the skis, each on an arm with a spring
  for (const s of [-1, 1]) {
    k.add(SLAB, paint, { x: s * 0.48, y: 0.035, z: 0.92, sx: 0.15, sy: 0.04, sz: 1.06 });
    k.add(SLAB, paint, { x: s * 0.48, y: 0.12, z: 1.56, rx: -0.55, sx: 0.15, sy: 0.04, sz: 0.36 });
    k.tube(CYL8, DARK, at(s * 0.48, 0.24, 1.7), at(s * 0.48, 0.18, 1.32), 0.035);
    k.tube(CYL8, DARK, at(s * 0.48, 0.05, 0.92), at(s * 0.45, 0.42, 0.86), 0.07);
    for (const z of [0.66, 1.02]) k.tube(CYL8, STEEL, at(s * 0.16, 0.38, z), at(s * 0.46, 0.3, 0.88), 0.045);
    k.tube(CYL8, '#f2b632', at(s * 0.2, 0.62, 0.86), at(s * 0.44, 0.32, 0.88), 0.09);
  }
}

// ------------------------------------------------------------ the shop

const BLUE = '#4d7189';
const ROOF: Roof = { of: 'metal', color: '#6a4a3e' };
const STONE = '#857c70';
const WOOD = '#6b4a33';
const ORANGE = '#d9632a';

/** in the landmark's own measures: the middle of its front, how wide, deep and high its walls are, and how much its roof rises */
export const SHOP = { x: -6.5, z: -4, w: 15, d: 8, h: 3.7, rise: 2.3 };
/** its door, and the garage's (from the middle of the front) */
const DOOR_X = -1.1;
const BAY = { from: 1.4, to: 7.1, h: 3.05 };
/** just outside the shop's door, for the path */
export const SHOP_DOOR: [x: number, z: number] = [SHOP.x + DOOR_X, SHOP.z + 2.3];

/** the machines outside: where each stands, the way it's turned, and its colors */
const PARKED: [x: number, z: number, ry: number, paint: string, trim: string][] = [
  [-18.4, 1.6, 0.5, '#d8322a', '#f6f1e4'],
  [-16.2, 1.9, 0.44, '#f2b632', DARK],
  [-14, 2.2, 0.5, '#2f7fd0', '#f6f1e4'],
  [-11.8, 2.5, 0.4, '#3f9d5b', '#f2d36b'],
  [-3.4, 8.2, 0.46, '#f08a3c', DARK],
  [-1.2, 8.5, 0.52, '#8a4fb0', '#f2d36b'],
  [1, 8.8, 0.44, '#e8e4da', '#d8322a'],
];

/** `clean` is for what no snow lies on: things under a roof, and what's brushed off every morning. Says how high its floor is. */
export function sledShop({ k, g, clean, base, ground, rand, glow, dusk }: Site & { clean: Kit; dusk: boolean }) {
  const y = base(SHOP.x, SHOP.z - SHOP.d / 2, SHOP.w);
  const kits = new Set([k, g, clean]);
  const { w: W, d: D, h: H } = SHOP;
  const mid = (BAY.from + W / 2) / 2;
  const floor = 0.16;
  kits.forEach((kit) => kit.push(SHOP.x, y, SHOP.z));

  // ---- the walls: the shop closed, and the garage open in front
  block(k, STONE, W + 0.4, 3, D + 0.4, { y: floor - 3.02, z: -D / 2 });
  const planks = (w: number, h: number, d: number, x: number, up: number, z: number) => block(k, BLUE, w, h, d, { x, y: up, z }, 'planks');
  planks(BAY.from + W / 2, H, D, (BAY.from - W / 2) / 2, 0.1, -D / 2);
  planks(W / 2 - BAY.from, H, 0.25, mid, 0.1, -D + 0.125);
  planks(0.25, H, D, W / 2 - 0.125, 0.1, -D / 2);
  planks(W / 2 - BAY.from, H - BAY.h, 0.25, mid, BAY.h + 0.1, -0.125);
  for (const x of [-W / 2, BAY.from, W / 2]) for (const z of x === BAY.from ? [0] : [-D, 0]) k.add(BOX, TRIM, { x, y: 0.1, z, sx: 0.3, sy: H, sz: 0.3 });
  k.add(BOX, TRIM, { x: mid, y: BAY.h, z: -0.02, sx: W / 2 - BAY.from, sy: 0.26, sz: 0.36 });
  gable(k, ROOF, { w: W, d: D, h: SHOP.rise, y: H + 0.1, z: -D / 2, over: 0.55, eaves: 0.6, trim: TRIM, wall: { of: 'planks', color: shade(BLUE, 0.92) } });
  // windows in its ends
  for (const [s, z] of [[-1, -2.4], [-1, -5.6], [1, -2.6], [1, -5.6]]) {
    for (const kit of [k, g]) kit.push((s * W) / 2, 2.05, z, (s * Math.PI) / 2);
    pane(k, g, 1.3, 1.3, { window: glow, head: 'lintel' });
    for (const kit of [k, g]) kit.pop();
  }

  // ---- in the garage: lights, one of them on the lift, tools, and tracks hung on the wall
  clean.add(SLAB, '#a7a196', { x: mid, y: floor, z: -D / 2, sx: W / 2 - BAY.from - 0.2, sy: 0.05, sz: D - 0.3 });
  // its walls are lit up at dusk
  for (const [x, z, sx, sz] of [[mid, -D + 0.28, W / 2 - BAY.from - 0.3, 0.05], [BAY.from + 0.04, -D / 2, 0.05, D - 0.4], [W / 2 - 0.28, -D / 2, 0.05, D - 0.4]]) (dusk ? g : clean).add(BOX, dusk ? (sx > sz ? '#a88048' : '#8a6739') : '#d3bd92', { x, y: floor, z, sx, sy: H - 0.16, sz });
  for (const z of [-1.7, -5]) g.add(SLAB, '#fff1cc', { x: mid, y: H - 0.02, z, sx: 3.2, sy: 0.08, sz: 0.26 });
  if (dusk) g.lamp(mid, 2.7, -0.4, { color: '#ffdf9f', reach: 12, pool: 7 });
  clean.add(CYL12, '#b9c0c6', { x: BAY.from + 0.2, y: BAY.h - 0.02, z: -0.5, rz: -Math.PI / 2, sx: 0.56, sy: W / 2 - BAY.from - 0.5, sz: 0.56 });
  clean.push(mid - 0.5, floor, -3.5, 0.95);
  clean.add(SLAB, '#e2a02c', { y: 0.08, sx: 1.3, sy: 0.12, sz: 2.5 });
  for (const s of [-1, 1]) for (const e of [-1, 1]) clean.tube(CYL8, STEEL, at(s * 0.52, 0.12, e * 0.95), at(s * 0.52, 0.84, -e * 0.95), 0.09);
  clean.add(SLAB, '#e2a02c', { y: 0.9, sx: 1.3, sy: 0.1, sz: 2.7 });
  clean.push(0, 0.95, 0);
  snowmobile(clean, clean, '#86c440', DARK);
  clean.pop();
  clean.pop();
  // a chest of drawers with tools, and more of those on a board over the bench
  clean.push(mid + 1.3, floor, -D + 0.75);
  clean.add(BOX, '#c8322a', { x: 0.9, sx: 1.1, sy: 1.25, sz: 0.65 });
  for (let i = 0; i < 4; i++) clean.add(SLAB, '#e7e2d8', { x: 0.9, y: 0.25 + i * 0.28, z: 0.34, sx: 0.86, sy: 0.05, sz: 0.03 });
  clean.add(SLAB, '#8a6240', { x: -1.5, y: 0.95, sx: 3.1, sy: 0.1, sz: 0.7 });
  for (const x of [-2.9, -0.1]) clean.add(BOX, WOOD, { x, sx: 0.14, sy: 0.92, sz: 0.55 });
  clean.add(SLAB, '#f0e6cf', { x: -1.4, y: 2, z: -0.4, sx: 3, sy: 1.15, sz: 0.04 });
  for (let i = 0; i < 9; i++) clean.add(SLAB, i % 3 ? '#4a515a' : '#d9632a', { x: -2.6 + i * 0.3, y: 2.05 + (i % 2) * 0.12, z: -0.35, rz: (i % 4) * 0.12 - 0.15, sx: 0.07, sy: 0.42 + (i % 3) * 0.16, sz: 0.03 });
  for (const [x, c] of [[-2.3, '#3f6b8a'], [-1.7, '#d8a23a'], [-0.7, '#3f9d5b']] as const) clean.add(BOX, c, { x, y: 1, sx: 0.32, sy: 0.26, sz: 0.3 });
  clean.pop();
  const belt = new THREE.TorusGeometry(0.42, 0.05, 4, 14).scale(1, 1.5, 3.4);
  for (const z of [-2.6, -4]) clean.add(belt, DARK, { x: W / 2 - 0.42, y: 1.95, z, ry: Math.PI / 2 });

  // ---- the shop: a window with a view of what's in it, the door, and helmets to borrow on a rack between them
  for (const kit of [k, g]) kit.push(-5.3, 1.95, 0);
  pane(k, g, 2.9, 1.75, { window: glow, head: 'lintel' });
  for (const kit of [k, g]) kit.pop();
  k.push(DOOR_X, floor, 0);
  door(k, 1.3, 2.45, ORANGE, STONE);
  k.pop();
  clean.push(-2.75, floor - 0.02, 0.36);
  for (const x of [-0.72, 0.72]) clean.add(BOX, WOOD, { x, sx: 0.08, sy: 1.9, sz: 0.36 });
  ['#d8322a', '#2f7fd0', '#f2b632', '#f6f1e4', '#3f9d5b', '#f08a3c', '#8a4fb0', '#2b2f38'].forEach((c, i) => {
    const [x, up] = [((i % 4) - 1.5) * 0.36, 0.62 + Math.floor(i / 4) * 0.62];
    if (i % 4 === 0) clean.add(SLAB, '#8a6240', { y: up, sx: 1.44, sy: 0.05, sz: 0.38 });
    clean.add(DOME, c, { x, y: up + 0.02, sx: 0.29, sy: 0.6, sz: 0.34 });
    clean.add(SLAB, i === 7 ? '#aeb6bd' : DARK, { x, y: up + 0.13, z: 0.13, sx: 0.21, sy: 0.1, sz: 0.09 });
  });
  clean.pop();
  // a roof over the porch, on posts, and a bench under the window
  const under = -2.2;
  block(k, '#8a7a66', BAY.from + W / 2, 2.4, 1.9, { x: (BAY.from - W / 2) / 2, y: floor - 2.45, z: 0.95 }, 'planks');
  k.push((BAY.from - W / 2) / 2, 0, 0);
  lean(k, ROOF, { w: BAY.from + W / 2 + 0.3, long: 2.45, y: H - 0.28, z: 0, tilt: 0.2 });
  k.pop();
  for (const x of [-W / 2 + 0.2, -3.7, BAY.from - 0.15]) k.add(BOX, TRIM, { x, y: under, z: 1.75, sx: 0.18, sy: H - 0.7 - under, sz: 0.18 });
  k.add(SLAB, '#9a7048', { x: -5.3, y: floor + 0.42, z: 0.55, sx: 2.3, sy: 0.08, sz: 0.42 });
  for (const x of [-6.2, -4.4]) k.add(BOX, WOOD, { x, y: floor - 0.02, z: 0.55, sx: 0.1, sy: 0.42, sz: 0.36 });
  for (const x of [DOOR_X - 1.05, BAY.to + 0.2]) {
    k.add(SLAB, DARK, { x, y: 2.75, z: 0.16, sx: 0.08, sy: 0.08, sz: 0.32 });
    (dusk ? g : k).add(BOX, dusk ? '#ffdc94' : '#efe8d2', { x, y: 2.32, z: 0.3, sx: 0.22, sy: 0.32, sz: 0.22 });
    k.add(cyl(4, 0.1), DARK, { x, y: 2.62, z: 0.3, sx: 0.42, sy: 0.18, sz: 0.42 });
    if (dusk) g.lamp(x, 2.4, 0.5, { color: '#ffcf80', reach: 9, pool: 4 });
  }
  // the chimney
  const [cx, cz] = [-5.6, -D / 2 - 1.4];
  block(k, STONE, 0.95, 3.1, 0.95, { x: cx, y: H + 0.6, z: cz });
  k.add(BOX, shade(STONE, 1.2), { x: cx, y: H + 3.7, z: cz, sx: 1.15, sy: 0.16, sz: 1.15 });
  k.smokes(cx, H + 3.9, cz, CHIMNEY);
  // what the board over the front stands on
  const [foot, top] = [BOARD.y - BOARD.h / 2, BOARD.y + BOARD.h / 2];
  for (const x of [-0.42, 0, 0.42]) {
    k.add(BOX, WOOD, { x: x * BOARD.w, y: H - 0.3, z: BOARD.z - 0.16, sx: 0.18, sy: top - H + 0.3, sz: 0.18 });
    k.tube(BOX, WOOD, at(x * BOARD.w, foot + 0.3, BOARD.z - 0.2), at(x * BOARD.w, H + 1.2, BOARD.z - 1.9), 0.13);
  }
  k.add(SLAB, WOOD, { y: BOARD.y, z: BOARD.z - 0.05, sx: BOARD.w + 0.24, sy: BOARD.h + 0.24, sz: 0.09 });
  k.add(BOX, WOOD, { y: top + 0.1, z: BOARD.z, sx: BOARD.w + 0.4, sy: 0.12, sz: 0.34 });
  for (const x of [-0.3, 0, 0.3]) {
    k.tube(BOX, DARK, at(x * BOARD.w, top + 0.2, BOARD.z), at(x * BOARD.w, top + 0.34, BOARD.z + 0.75), 0.05);
    g.add(SLAB, dusk ? '#ffe2a4' : '#f4efe0', { x: x * BOARD.w, y: top + 0.27, z: BOARD.z + 0.78, rx: 0.5, sx: 0.5, sy: 0.07, sz: 0.2 });
  }
  kits.forEach((kit) => kit.pop());

  // ---- in the yard
  for (const [x, z, ry, paint, trim] of PARKED) {
    clean.push(x, ground(x, z), z, ry);
    snowmobile(clean, clean, paint, trim);
    clean.pop();
  }
  // where they fill up: a pump between two posts, and the tank behind it
  clean.push(2.6, base(2.6, -3.4, 2.4), -3.4, 0.35);
  k.push(2.6, base(2.6, -3.4, 2.4), -3.4, 0.35);
  k.add(BOX, '#a7a196', { y: -0.8, sx: 1.5, sy: 0.95, sz: 1.2 });
  k.add(BOX, '#c8322a', { y: 0.15, sx: 0.8, sy: 1.55, sz: 0.5 });
  k.add(BOX, TRIM, { y: 1.7, sx: 0.9, sy: 0.34, sz: 0.56 });
  clean.add(SLAB, '#f4f1e8', { y: 1.25, z: 0.26, sx: 0.56, sy: 0.42, sz: 0.03 });
  clean.add(SLAB, DARK, { y: 1.28, z: 0.28, sx: 0.4, sy: 0.14, sz: 0.02 });
  clean.add(new THREE.TorusGeometry(0.34, 0.035, 5, 12, Math.PI * 1.2), DARK, { x: 0.52, y: 0.95, rz: -1.9 });
  clean.add(BOX, '#f2b632', { x: 0.44, y: 1.12, z: 0.1, sx: 0.09, sy: 0.3, sz: 0.12 });
  for (const x of [-1, 1]) k.add(CYL8, '#f2b632', { x, y: -0.4, z: 0.75, sx: 0.2, sy: 1.25, sz: 0.2 });
  k.add(CYL12, '#dfe3e6', { x: -1.4, y: 1.15, z: -2.4, rz: -Math.PI / 2, sx: 1.5, sy: 2.8, sz: 1.5 });
  k.add(CYL12, ORANGE, { x: -0.3, y: 1.15, z: -2.4, rz: -Math.PI / 2, sx: 1.54, sy: 0.5, sz: 1.54 });
  for (const x of [-0.9, 0.9]) k.add(BOX, DARK, { x, y: -0.6, z: -2.4, sx: 0.2, sy: 1.2, sz: 1.2 });
  clean.pop();
  k.pop();
  // tall flags on either side of the way in, bent by the wind
  for (const [x, z, c, d] of [[-14.6, 7.4, ORANGE, '#f6f1e4'], [-11.4, 9.6, '#2f7fd0', '#f2d36b'], [3.8, 10.6, ORANGE, '#f6f1e4']] as const) {
    clean.push(x, ground(x, z), z, 0.35);
    featherFlag(clean, c, d);
    clean.pop();
  }
  // a rope along the trail, to watch from behind
  const posts = Array.from({ length: 6 }, (_, i) => [3.4 + i * 0.12, 5.8 - i * 1.55]);
  posts.forEach(([x, z], i) => {
    clean.add(CYL8, i % 2 ? '#f6f1e4' : ORANGE, { x, y: ground(x, z) - 0.4, z, sx: 0.12, sy: 1.45, sz: 0.12 });
    if (!i) return;
    const [a, b] = [posts[i - 1], posts[i]].map(([px, pz]) => at(px, ground(px, pz) + 0.92, pz));
    const low = a.clone().lerp(b, 0.5).setY((a.y + b.y) / 2 - 0.13);
    for (const [p, q] of [[a, low], [low, b]]) clean.tube(CYL8, '#d8322a', p, q, 0.05);
  });
  // belongings: a pile of tracks worn out, and a sled to tow
  for (let i = 0; i < 3; i++) k.add(belt, DARK, { x: -16.6 + rand() * 0.2, y: base(-16.6, -4.6, 1.6) + 0.1 + i * 0.32, z: -4.6 + rand() * 0.2, rx: Math.PI / 2, rz: rand() * 3 });
  return y + floor;
}

/** a tall narrow flag on a pole that bends over at the top, with a band of another color across it */
function featherFlag(k: Kit, color: Col, trim: Col) {
  const pole = (t: number) => new THREE.Vector2(1.05 * t ** 2.6, 4.9 * t - 0.62 * t ** 4);
  // its free edge, from the foot of the cloth up to the tip of the pole
  const edge = (t: number) => pole(t).add(new THREE.Vector2(0.86 * Math.sin(Math.PI * (0.5 + t * 0.5)) ** 0.45, -0.1 * t));
  const N = 8;
  for (let i = 0; i < N; i++) {
    const [a, b] = [pole(i / N), pole((i + 1) / N)];
    k.tube(CYL8, '#c9ced3', at(a.x, a.y - (i ? 0 : 0.5), 0), at(b.x, b.y, 0), 0.055);
  }
  for (const [from, to, c] of [[0.13, 0.36, color], [0.36, 0.5, trim], [0.5, 1, color]] as const) {
    const spots = Array.from({ length: 6 }, (_, i) => from + ((to - from) * i) / 5);
    const g = new THREE.ExtrudeGeometry(new THREE.Shape([...spots.map(pole), ...[...spots].reverse().map((t) => (t === 1 ? pole(1).add(new THREE.Vector2(0.02, -0.02)) : edge(t)))]), { depth: 0.03, bevelEnabled: false });
    g.clearGroups();
    ofCloth(k, c, g, { z: -0.015 });
  }
}

/** the board on the roof, from the middle of the front: where its own middle is, and its size (m) */
const BOARD = { y: 5.35, z: 0.35, w: 10.4, h: 2.35 };
const PX = 105;

/** What it says there. */
export function shopBoard(ground: number, dusk: boolean) {
  const map = picture(BOARD.w * PX, BOARD.h * PX, (g) => {
    const [W, H] = [BOARD.w * PX, BOARD.h * PX];
    const wear = boards(g, W, H, 5, ORANGE, 77);
    g.strokeStyle = '#f7eed6';
    g.lineWidth = H * 0.032;
    g.strokeRect(H * 0.065, H * 0.065, W - H * 0.13, H * 0.87);
    raised(g, 'SNOWMOBILES', W * 0.61, H * 0.41, H * 0.5, W * 0.68, 900, '#fff6dc');
    write(g, 'RENTALS  ·  TOURS  ·  REPAIRS', W * 0.61, H * 0.77, H * 0.17, W * 0.66, 800, '#ffe6b8');
    emblem(g, W * 0.155, H * 0.76, W * 0.066);
    wear();
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.w, BOARD.h), new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: dusk ? 0.55 : 0.35 }));
  mesh.position.set(SHOP.x, ground + BOARD.y, SHOP.z + BOARD.z + 0.02);
  return mesh;
}

/** someone going by on one of them, seen from the side, a meter being `m` pixels */
function emblem(g: CanvasRenderingContext2D, x: number, y: number, m: number) {
  g.save();
  g.translate(x, y);
  g.scale(m, m);
  g.rotate(-0.12);
  g.fillStyle = g.strokeStyle = '#fff6dc';
  g.lineCap = g.lineJoin = 'round';
  const shape = (points: number[][]) => {
    g.beginPath();
    points.forEach(([a, b]) => g.lineTo(a, b));
    g.closePath();
    g.fill();
  };
  // its track, body and skis
  g.lineWidth = 0.38;
  g.beginPath();
  g.moveTo(-1.15, -0.2);
  g.lineTo(0, -0.2);
  g.stroke();
  shape([[-1.42, -0.44], [-1.36, -0.78], [-0.2, -0.8], [0.04, -1.02], [0.02, -1.4], [0.14, -1.42], [0.5, -1], [1.06, -0.74], [1.42, -0.46], [1.28, -0.3], [0.24, -0.2], [0, -0.4]]);
  g.lineWidth = 0.1;
  g.beginPath();
  g.moveTo(0.5, -0.02);
  g.lineTo(1.5, -0.02);
  g.quadraticCurveTo(1.74, -0.04, 1.8, -0.26);
  g.moveTo(0.9, -0.34);
  g.lineTo(1.02, -0.04);
  g.stroke();
  // whoever rides it, with goggles on, and the wind
  g.beginPath();
  g.ellipse(-0.52, -1.32, 0.42, 0.68, 0.12, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = ORANGE;
  g.lineWidth = 0.15;
  g.beginPath();
  g.moveTo(-0.44, -1.62);
  g.lineTo(-0.1, -1.58);
  g.stroke();
  g.strokeStyle = '#fff6dc';
  g.lineWidth = 0.08;
  for (const [a, b, long] of [[-1.8, -1.62, 0.6], [-2, -1.14, 0.72], [-1.9, -0.6, 0.32]]) {
    g.beginPath();
    g.moveTo(a, b);
    g.lineTo(a + long, b);
    g.stroke();
  }
  g.restore();
}

// ------------------------------------------------------------ out for a spin

/** the trail, in the landmark's own measures: they go this way round, with the shop to the left and the road to the right of it */
const ROUND: [x: number, z: number][] = [[6.6, 3], [9.8, 5.7], [17.8, 5.7], [21, 2.4], [21.5, -4], [17.9, -9.6], [10.1, -10.2], [6.3, -5.4]];
/** where they jump, and where the way in from the garage is */
const LIP: [x: number, z: number] = [12.4, 5.8];
const WAY_IN: [x: number, z: number] = [6, -1.2];
/** a jump: up over this far to its lip, this high, level for so long, and down again (m) */
const JUMP = { up: 4.4, high: 0.95, flat: 3.4, down: 5 };
/** how fast they go in the bends and between them (m/s), and how much they can take sideways (m/s²) */
const PACE = { least: 5.2, most: 8.6, aside: 5 };
const G = 9.8;

/** how high the jump is, `s` after its lip */
const rampAt = (s: number) => (s < -JUMP.up || s > JUMP.flat + JUMP.down ? 0 : s < 0 ? JUMP.high * (1 + s / JUMP.up) ** 1.7 : JUMP.high * (1 - smooth((s - JUMP.flat) / JUMP.down)));

export interface Trail {
  /** round it once (m) */
  long: number;
  /** at `s` along it: the way it goes there, and how high the snow is in its middle */
  at: (s: number) => OnLine;
  /** how much it turns there: to the left is + (radians/m) */
  bend: (s: number) => number;
  /** how far along the lip of the jump and the way in are */
  lip: number;
  wayIn: number;
}

/** The trail on the ground, which is as high as `over` says; `toWorld` puts a spot of the landmark's where it is. */
export function trailRound(toWorld: (x: number, z: number) => { x: number; z: number }, over: (x: number, z: number) => number): Trail {
  const curve = new THREE.CatmullRomCurve3(ROUND.map(([x, z]) => ((p) => new THREE.Vector3(p.x, 0, p.z))(toWorld(x, z))), true);
  const N = 200;
  curve.arcLengthDivisions = 800;
  const spots = curve.getSpacedPoints(N).slice(0, N);
  const long = curve.getLength();
  const step = long / N;
  const ways = spots.map((_, i) => ((d) => Math.atan2(d.x, d.z))(spots[(i + 1) % N].clone().sub(spots[(i + N - 1) % N])));
  const nearest = ([x, z]: [number, number]) => ((p) => spots.reduce((best, q, i) => (Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(spots[best].x - p.x, spots[best].z - p.z) ? i : best), 0) * step)(toWorld(x, z));
  const [lip, wayIn] = [nearest(LIP), nearest(WAY_IN)];
  const ups = spots.map((p, i) => over(p.x, p.z) + rampAt(i * step - lip));
  const turnOf = (a: number, b: number) => ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  const between = (s: number) => {
    const f = (((s % long) + long) % long) / step;
    const i = Math.floor(f) % N;
    return [i, (i + 1) % N, f - Math.floor(f)] as const;
  };
  const bends = ways.map((_, i) => turnOf(ways[(i + N - 3) % N], ways[(i + 3) % N]) / (6 * step));
  return {
    long,
    lip,
    wayIn,
    at(s) {
      const [i, j, t] = between(s);
      const [a, b] = [spots[i], spots[j]];
      const way = ways[i] + turnOf(ways[i], ways[j]) * t;
      return { x: a.x + (b.x - a.x) * t, y: ups[i] + (ups[j] - ups[i]) * t, z: a.z + (b.z - a.z) * t, dx: Math.sin(way), dz: Math.cos(way) };
    },
    bend(s) {
      const [i, j, t] = between(s);
      return bends[i] + (bends[j] - bends[i]) * t;
    },
  };
}

/** the machines out there, and the snow each throws up: so many lumps, each in the air for this long (s) */
const OUT: [paint: string, trim: string, jacket: string][] = [['#e8483f', '#f6f1e4', '#f2b632'], ['#2fb0a8', DARK, '#e8483f'], ['#f2b632', DARK, '#2f7fd0']];
const LUMPS = 16;
const LUMP_S = 0.7;
/** they move while the rider is this near, and are drawn from no further than this (m) */
const SEEN = { move: 330, draw: 520 };

/** a number of its own for each, 0…1 */
const luck = (n: number) => ((v) => v - Math.floor(v))(Math.sin(n * 12.9898) * 43758.5453);

export class Laps {
  readonly group = new THREE.Group();
  private sleds: THREE.Object3D[] = [];
  private riders: Weebles;
  private snow?: THREE.InstancedMesh;
  /** how long it takes to get to each of these spots, evenly spaced along the trail (s) */
  private when: number[] = [0];
  private d = new THREE.Object3D();
  private middle = new THREE.Vector3();

  /** `size`: how much larger than life they are */
  constructor(
    private trail: Trail,
    private size: number,
    mats: { solid: THREE.Material; glow: THREE.Material },
    low: boolean,
  ) {
    const n = 240;
    const fast = Array.from({ length: n }, (_, i) => Math.min(PACE.most, Math.max(PACE.least, Math.sqrt(PACE.aside / Math.max(1e-3, Math.abs(trail.bend((i / n) * trail.long)))))));
    // they brake and speed up over a few meters
    const eased = fast.map((_, i) => Array.from({ length: 25 }, (_, j) => fast[(i + j - 12 + n) % n]).reduce((a, b) => a + b) / 25);
    for (const v of eased) this.when.push(this.when.at(-1)! + trail.long / n / v);
    for (const [paint, trim] of OUT) {
      const [k, lamps] = [new Kit(), new Kit()];
      snowmobile(k, lamps, paint, trim);
      const sled = k.build(mats.solid)!;
      sled.castShadow = !low;
      sled.add(lamps.build(mats.glow)!);
      sled.scale.setScalar(size);
      sled.rotation.order = 'YXZ';
      this.sleds.push(sled);
      this.group.add(moves(sled));
    }
    this.riders = new Weebles(OUT.map((o) => o[2]), 611, OUT.map(() => 'skier'));
    this.group.add(this.riders.group);
    if (!low) {
      this.snow = new THREE.InstancedMesh(ROCK, new THREE.MeshLambertMaterial({ color: '#eef3ff', flatShading: true }), OUT.length * LUMPS);
      this.snow.frustumCulled = false;
      this.group.add(moves(this.snow));
    }
    for (let i = 0; i < 8; i++) this.middle.add(new THREE.Vector3(trail.at((i / 8) * trail.long).x, 0, trail.at((i / 8) * trail.long).z).divideScalar(8));
    this.move(0);
  }

  /** how far along machine `i` is after `time` seconds, and how fast it goes */
  private along(i: number, time: number) {
    const { when, trail } = this;
    const n = when.length - 1;
    const lap = when[n];
    const t = (((time + (i * lap) / OUT.length + Math.sin(i * 2.4) * 0.5) % lap) + lap) % lap;
    let [a, b] = [0, n];
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (when[m] <= t) a = m;
      else b = m;
    }
    const step = trail.long / n;
    return { s: (a + (t - when[a]) / (when[b] - when[a])) * step, v: step / (when[b] - when[a]) };
  }

  /** how high it is over the trail `s` along it, at `v`: in the air after the lip, until it's down on the snow again */
  private flight(s: number, v: number) {
    const { long, lip } = this.trail;
    const on = (((s - lip) % long) + long) % long;
    if (on > 9) return 0;
    const up = JUMP.high + ((JUMP.high * 1.7) / JUMP.up) * on - (G * on * on) / (2 * v * v);
    return Math.max(0, up - rampAt(on));
  }

  private move(time: number) {
    const { trail, size, d } = this;
    this.sleds.forEach((sled, i) => {
      const { s, v } = this.along(i, time);
      const high = (o: number) => trail.at(o).y + this.flight(o, v);
      const p = trail.at(s);
      const ry = Math.atan2(p.dx, p.dz);
      const tip = -Math.atan2(high(s + 1.1) - high(s - 1.1), 2.2);
      const lean = -Math.max(-0.42, Math.min(0.42, (trail.bend(s) * v * v) / G));
      sled.position.set(p.x, high(s) + 0.03, p.z);
      sled.rotation.set(tip, ry, lean * 0.45);
      sled.updateMatrixWorld();
      const seat = at(0, SEAT.y, SEAT.z).applyMatrix4(sled.matrix);
      this.riders.place(i, seat.x, seat.y - 0.06, seat.z, { ry, tall: TALL_M * size * 0.98, roll: lean, tip: tip + 0.12 });
      if (!this.snow) return;
      const rate = LUMPS / LUMP_S;
      for (let j = 0; j < LUMPS; j++) {
        const n = Math.floor(time * rate) - j;
        const age = time - n / rate;
        const born = this.along(i, n / rate);
        const from = trail.at(born.s - 1.3 * size);
        const [a, b, c] = [luck(n + i * 97), luck(n * 1.7 + i * 31 + 5), luck(n * 2.3 + i * 53 + 9)];
        const aside = (a - 0.5) * (0.6 + age * 2.2) + trail.bend(born.s) * 9 * age;
        const left = this.flight(born.s, born.v) > 0.05 ? 0 : Math.max(0, 1 - age / LUMP_S);
        d.position.set(from.x - from.dz * aside + from.dx * age * 2, from.y + 0.15 + (1.6 + b * 2.4) * age - (G / 2) * age * age, from.z + from.dx * aside + from.dz * age * 2);
        d.rotation.set(a * 6, b * 6, 0);
        d.scale.setScalar((0.16 + c * 0.3) * left ** 0.6);
        d.updateMatrix();
        this.snow.setMatrixAt(i * LUMPS + j, d.matrix);
      }
    });
    if (this.snow) this.snow.instanceMatrix.needsUpdate = true;
  }

  /** `x`, `z` is where the rider is */
  update(time: number, x: number, z: number) {
    const far = Math.hypot(x - this.middle.x, z - this.middle.z);
    this.group.visible = far < SEEN.draw;
    if (far < SEEN.move) this.move(time);
  }
}
