/** What you come to first at the faire: the board by the road, the arch over the way in, and the castle's gift shop. Each faces +z, in the kits' current frame. */
import * as THREE from 'three/webgpu';
import type { Facing } from '../coverings';
import { BLOB, BOX, cyl, CYL12, shade, SLAB, type Col, type Kit } from '../kit';
import { LANTERN } from '../lights';
import { lantern, onWall, pane } from '../openings';
import { parkedBike } from '../parkedBike';
import { gable, type Roof } from '../roofs';
import { crown } from '../rounded';
import { block } from '../walls';
import { ARMS, MERRY_ARMS, PAINTS, showing } from './heraldry';
import { buckler, sword } from './market';
import { bale, DARK_OAK, finial, GOLD, hanging, IRON, OAK, PALE_OAK, POLE, shield, sign, topiary, torch, V, type FaireKits } from './props';
import { sheets, tent } from './tents';

const PLASTER = '#f0e4c9';
const STONE = '#b3a793';
const TILES: Roof = { of: 'clay', color: '#b05a3c' };
const SHINGLES: Roof = { of: 'shake', color: '#8a6a4c' };

// ------------------------------------------------------------ the board by the road

export function board(o: FaireKits, dusk: boolean) {
  const { k, fine, lit, signs, cloth, crop } = o;
  const [w, h] = [3.4, 2.1];
  for (const e of [-1, 1]) {
    k.add(BOX, OAK, { x: e * (w / 2 + 0.28), y: -0.8, sx: 0.26, sy: 4.4, sz: 0.26 });
    finial(k, e * (w / 2 + 0.28), 3.6, 0, 1.2);
    cloth.pennant(k.point(e * (w / 2 + 0.28), 4.55, 0), 1.9, 0.62, e < 0 ? ['red', 'gold'] : ['blue', 'white']);
    k.add(POLE, OAK, { x: e * (w / 2 + 0.28), y: 3.5, sx: 0.07, sy: 1.1, sz: 0.07 });
  }
  sign(k, signs, 'board', w, h, 0, 1.95, 0.06, DARK_OAK);
  k.add(SLAB, DARK_OAK, { y: 1.95, z: -0.06, sx: w + 0.2, sy: h + 0.2, sz: 0.1 });
  // a little roof over it
  gable(k, SHINGLES, { w: w + 0.5, d: 0.7, h: 0.42, y: 3.14, over: 0.16, eaves: 0.16 });
  // and lanterns to read it by
  for (const x of [-1.1, 1.1]) onWall(fine, lit, x, 3.02, 0.1, 0, () => lantern(fine, lit, dusk ? '#ffcf6b' : '#f1e3b8'));
  // the harvest at its foot
  bale(k, -0.9, 0, 0.75, 0.12);
  bale(k, 0.35, 0, 0.85, -0.1);
  bale(k, -0.35, 0.5, 0.78, 0.05);
  // to the left of it the ground is level: to the right it goes up to the road
  for (const [x, y, z, s] of [[0.55, 0.5, 0.85, 0.54], [-1.75, 0, 0.95, 0.74], [-2.4, 0, 1.15, 0.5], [-1.35, 0, 1.45, 0.46]]) crop.add(k, x, y, z, s);
}

// ------------------------------------------------------------ the arch

/** its turrets are this far out from the middle, and this thick (m) */
const TURRET = { x: 3.6, r: 1.3, wall: 4.5, roof: 3 };
export function arch(o: FaireKits) {
  const { c, k, lit, signs, cloth } = o;
  const kits = [...new Set([c, k, signs])];
  const { x, r, wall, roof } = TURRET;
  for (const e of [-1, 1]) {
    kits.forEach((kit) => kit.push(e * x, 0, 0, 0));
    const stripes = [PAINTS[e < 0 ? 'red' : 'blue'], PAINTS.white] as const;
    const top = tent(o, { r, wall, roof, stripes, bare: true });
    // a battlement of painted boards round its head
    c.add(crown(r + 0.12, 8, 0.55, 0.1), PAINTS.gold, { y: wall - 1.3 });
    k.add(new THREE.TorusGeometry(r + 0.05, 0.07, 5, 24).rotateX(Math.PI / 2), PAINTS.gold, { y: wall - 1.32 });
    k.add(POLE, OAK, { y: top, sx: 0.08, sy: 1.5, sz: 0.08 });
    cloth.pennant(k.point(0, top + 1.45, 0), 2.7, 0.9, e < 0 ? ['red', 'gold'] : ['blue', 'gold']);
    shield(k, signs, e < 0 ? 'tower' : 'checks', 0, 2.05, r + 0.03, 1.15);
    kits.forEach((kit) => kit.pop());
    // a torch before each
    k.push(e * (x - 1.05), 0, 1.75);
    if (lit !== k) lit.push(e * (x - 1.05), 0, 1.75);
    torch(k, 1.7);
    k.pop();
    if (lit !== k) lit.pop();
  }
  // its name goes all the way across, on a painted board with a battlement of its own
  const [w, y] = [7.2, 4.05];
  const z = r + 0.24;
  sign(k, signs, 'arch', w, 0.731, 0, y, z, GOLD);
  k.add(SLAB, PAINTS.red, { y, z: z - 0.08, sx: w + 0.22, sy: 0.95, sz: 0.08 });
  for (let i = 0; i < 9; i++) k.add(SLAB, i % 2 ? PAINTS.gold : PAINTS.red, { x: (i - 4) * 0.82, y: y + 0.66, z: z - 0.04, sx: 0.46, sy: 0.4, sz: 0.12 });
  k.add(SLAB, OAK, { y: y + 0.2, z: z - 0.2, sx: w - 0.8, sy: 0.24, sz: 0.24 });
  // the castle's arms over the middle of it, between two more
  shield(k, signs, 'wheel', 0, y + 1.35, z - 0.03, 1.3);
  for (const e of [-1, 1]) shield(k, signs, e < 0 ? 'cross' : 'chevrons', e * 1.35, y + 1.18, z - 0.05, 0.9);
  // and small flags hang under it
  cloth.bunting(k.point(-x + r - 0.1, y - 0.62, 0.9), k.point(x - r + 0.1, y - 0.62, 0.9), 0.5, ['gold', 'red', 'white', 'blue'], 0.52);
}

// ------------------------------------------------------------ the gift shop

/** its ground floor, and the one over that, which sticks out over it (m) */
const LOW = { w: 8.4, d: 6, h: 3.05 };
const UP = { w: 9.3, d: 6.9, h: 2.75 };
const ROOF_M = 4.4;
/** the front of the upper floor (m) */
const UP_Z = UP.d / 2 + 0.25;
/** a beam in a wall: how wide it is, and how far it comes out of it (m) */
const BEAM = 0.2;

/** Oak beams in a wall `w` × `h` that faces +z, its foot at the origin: `n` fields, some of them with braces in them. */
function beams(k: Kit, w: number, h: number, n: number, braced: (i: number) => 'cross' | 'left' | 'right' | null) {
  const beam = (x0: number, y0: number, x1: number, y1: number, wide = BEAM) => {
    const [dx, dy] = [x1 - x0, y1 - y0];
    k.add(SLAB, DARK_OAK, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: 0.03, rz: Math.atan2(dy, dx), sx: Math.hypot(dx, dy), sy: wide, sz: 0.1 });
  };
  const at = (i: number) => -w / 2 + BEAM / 2 + ((w - BEAM) * i) / n;
  for (const y of [BEAM / 2, h - BEAM / 2]) beam(-w / 2, y, w / 2, y);
  for (let i = 0; i <= n; i++) beam(at(i), 0, at(i), h);
  for (let i = 0; i < n; i++) {
    const how = braced(i);
    if (!how) continue;
    if (how !== 'right') beam(at(i), 0.1, at(i + 1), h - 0.1, 0.15);
    if (how !== 'left') beam(at(i), h - 0.1, at(i + 1), 0.1, 0.15);
  }
}

export function giftShop(o: FaireKits, dusk: boolean) {
  const { k, fine, lit, signs, cloth, c } = o;
  const all = [...new Set([k, fine, lit, signs, c])];
  const at = (x: number, y: number, z: number, ry: number, draw: () => void) => {
    all.forEach((kit) => kit.push(x, y, z, ry));
    draw();
    all.forEach((kit) => kit.pop());
  };
  const window: Col = dusk ? '#ffcf6b' : '#5a7488';
  const plaster: Facing = { of: 'plaster', color: PLASTER };

  // ---- a stone foot, and two floors in oak and plaster
  block(k, STONE, LOW.w + 0.3, 1.2, LOW.d + 0.3, { y: -0.6 });
  block(k, PLASTER, LOW.w, LOW.h, LOW.d, {}, 'plaster');
  block(k, PLASTER, UP.w, UP.h, UP.d, { y: LOW.h, z: 0.25 }, 'plaster');
  gable(k, TILES, { w: UP.w, d: UP.d, h: ROOF_M, y: LOW.h + UP.h, z: 0.25, over: 0.5, eaves: 0.55, trim: DARK_OAK, wall: plaster });
  // the ends of the joists that carry it out over the front
  for (let i = 0; i < 13; i++) k.add(BOX, DARK_OAK, { x: -UP.w / 2 + 0.2 + (i * (UP.w - 0.4)) / 12, y: LOW.h - 0.2, z: UP_Z - 0.3, sx: 0.16, sy: 0.2, sz: 0.66 });
  for (const e of [-1, 1])
    at((e * LOW.w) / 2, 0.6, 0, (e * Math.PI) / 2, () => {
      beams(k, LOW.d, LOW.h - 0.6, 4, (i) => (i === 0 ? 'left' : i === 3 ? 'right' : null));
      onWall(k, lit, 0, 1.35, 0.05, 0, () => pane(k, lit, 1, 1.2, { window, trim: DARK_OAK }));
    });
  for (const e of [-1, 1])
    at((e * UP.w) / 2, LOW.h, 0.25, (e * Math.PI) / 2, () => {
      beams(k, UP.d, UP.h, 4, (i) => (i === 0 ? 'left' : i === 3 ? 'right' : null));
      for (const x of [-0.85, 0.85]) onWall(k, lit, x, 1.45, 0.05, 0, () => pane(k, lit, 0.95, 1.2, { window, trim: DARK_OAK }));
      // up in the gable
      k.push(0, UP.h, 0);
      k.add(SLAB, DARK_OAK, { y: 1.5, z: 0.03, sx: UP.d * 0.64, sy: 0.18, sz: 0.1 });
      for (const s of [-1, 0, 1]) k.add(SLAB, DARK_OAK, { x: s * 1.35, y: 0.75, z: 0.03, sx: 0.18, sy: 1.5, sz: 0.1 });
      k.add(SLAB, DARK_OAK, { y: 2.7, z: 0.03, sx: 0.18, sy: 2.4, sz: 0.1 });
      k.pop();
    });

  // ---- the front: a window full of what's for sale, and the door
  at(0, 0, LOW.d / 2, 0, () => {
    at(0, 0.6, 0, 0, () => beams(k, LOW.w, LOW.h - 0.6, 5, () => null));
    const green = '#2c4a3a';
    at(-1.35, 0, 0, 0, () => {
      const [w, h] = [4.9, 2.35];
      k.add(BOX, green, { y: 0.1, z: 0.12, sx: w, sy: h, sz: 0.24 });
      lit.add(new THREE.PlaneGeometry(1, 1), window, { y: 1.52, z: 0.245, sx: w - 0.4, sy: 1.5 });
      k.add(SLAB, shade(green, 1.4), { y: 0.72, z: 0.3, sx: w + 0.1, sy: 0.09, sz: 0.36 });
      for (let i = 0; i <= 5; i++) k.add(SLAB, green, { x: -w / 2 + 0.14 + ((w - 0.28) * i) / 5, y: 1.5, z: 0.27, sx: i % 5 ? 0.08 : 0.28, sy: 1.56, sz: 0.08 });
      k.add(SLAB, green, { y: 1.95, z: 0.27, sx: w - 0.3, sy: 0.07, sz: 0.06 });
      // small crowns, castles and swords behind the glass
      for (let i = 0; i < 5; i++) {
        const x = -1.84 + i * 0.92;
        if (i % 2) buckler(fine, x, 1.2, 0.27, PAINTS[i === 1 ? 'red' : 'purple'], GOLD, 0.5);
        else {
          fine.add(BOX, PAINTS[i ? 'blue' : 'white'], { x, y: 0.8, z: 0.27, sx: 0.42, sy: 0.4, sz: 0.06 });
          for (const s of [-1, 0, 1]) fine.add(BOX, PAINTS[i ? 'blue' : 'white'], { x: x + s * 0.17, y: 1.18, z: 0.27, sx: 0.09, sy: 0.12, sz: 0.06 });
        }
      }
    });
    at(2.75, 0, 0, 0, () => {
      k.add(BOX, DARK_OAK, { z: 0.02, sx: 1.7, sy: 2.6, sz: 0.2 });
      k.add(BOX, '#8a3a2c', { z: 0.08, sx: 1.3, sy: 2.36, sz: 0.2 });
      for (const y of [0.5, 1.9]) k.add(SLAB, IRON, { y, z: 0.2, sx: 1.2, sy: 0.09, sz: 0.04 });
      k.add(BLOB, GOLD, { x: 0.45, y: 1.12, z: 0.22, sx: 0.12, sy: 0.12, sz: 0.12 });
      lit.add(BOX, window, { y: 1.42, z: 0.09, sx: 0.5, sy: 0.38, sz: 0.2 });
      k.add(BOX, STONE, { y: -0.4, z: 0.55, sx: 2.1, sy: 0.52, sz: 0.95 });
      onWall(k, lit, 1.15, 2.1, 0, 0, () => lantern(k, lit, dusk ? '#ffcf6b' : '#f1e3b8'));
    });
    // a striped awning under the floor that sticks out
    const n = 11;
    for (let i = 0; i < n; i++) {
      const [x0, x1] = [i, i + 1].map((j) => -1.35 - 2.6 + (5.2 * j) / n);
      const color = i % 2 ? PAINTS.white : PAINTS.red;
      c.add(sheets([[x0, 2.68, 0.3], [x1, 2.68, 0.3], [x1, 2.12, 1.75], [x0, 2.12, 1.75]], [[x0, 2.12, 1.75], [(x0 + x1) / 2, 1.82, 1.76], [x1, 2.12, 1.75]]), color);
    }
    for (const x of [-3.9, 1.2]) k.add(POLE, OAK, { x, z: 1.72, y: -0.3, sx: 0.09, sy: 2.44, sz: 0.09 });
  });

  // ---- the floor over it, its name along the foot, and a gable of its own in the roof
  at(0, LOW.h, UP_Z, 0, () => {
    beams(k, UP.w, UP.h, 7, (i) => (i === 0 ? 'left' : i === 6 ? 'right' : i === 3 ? 'cross' : null));
    for (const x of [-3.05, -1.75, 1.75, 3.05]) onWall(k, lit, x, 1.72, 0.05, 0, () => pane(k, lit, 0.82, 1.15, { window, trim: DARK_OAK, box: x < 0 ? '#d9486a' : '#e8b23a' }));
    sign(k, signs, 'shop', 5.4, 0.776, -1.35, 0.42, 0.14, DARK_OAK);
  });
  const front = { w: 3.6, h: 2.3 };
  at(0, LOW.h + UP.h, 0, 0, () => {
    at(0, 0, UP_Z - 1.7, -Math.PI / 2, () => gable(k, TILES, { w: 3.4, d: front.w, h: front.h, y: 0.9, over: 0.35, eaves: 0.3, trim: DARK_OAK, wall: plaster }));
    block(k, PLASTER, front.w, 1, 3.4, { z: UP_Z - 1.7 }, 'plaster');
    at(0, 0, UP_Z, 0, () => {
      beams(k, front.w, 0.95, 4, () => null);
      k.add(SLAB, DARK_OAK, { y: 2.1, z: 0.03, sx: 0.16, sy: 2, sz: 0.1 });
      for (const e of [-1, 1]) k.add(SLAB, DARK_OAK, { x: e * 0.75, y: 1.5, z: 0.03, rz: e * 0.55, sx: 0.14, sy: 1.2, sz: 0.1 });
      onWall(k, lit, 0, 1.1, 0.05, 0, () => pane(k, lit, 0.9, 1.1, { window, trim: DARK_OAK }));
      cloth.pennant(k.point(0, 5.1, 0), 2.4, 0.85, ['purple', 'gold']);
      k.add(POLE, OAK, { y: 3.1, sx: 0.08, sy: 2.1, sz: 0.08 });
    });
  });
  // the chimney
  block(k, STONE, 1.1, 6.2, 1, { x: 3.1, y: LOW.h + UP.h + 0.4, z: -1.1 });
  k.add(SLAB, shade(STONE, 1.15), { x: 3.1, y: LOW.h + UP.h + 6.65, z: -1.1, sx: 1.35, sy: 0.18, sz: 1.25 });
  for (const e of [-1, 1]) k.add(cyl(8), '#b05a3c', { x: 3.1 + e * 0.26, y: LOW.h + UP.h + 6.7, z: -1.1, sx: 0.36, sy: 0.6, sz: 0.36 });

  // ---- what stands before it: swords and shields to choose from, cards, and somewhere to put your face
  at(-6.2, 0, 1.6, 0.35, () => {
    for (const x of [-1, 1]) k.add(BOX, OAK, { x, y: -0.2, sx: 0.1, sy: 1.95, sz: 0.1 });
    for (const y of [0.75, 1.65]) k.add(SLAB, OAK, { y, sx: 2.1, sy: 0.09, sz: 0.09 });
    // of wood, for children
    for (let i = 0; i < 7; i++) sword(fine, -0.84 + i * 0.28, 1.6, 0.1, PAINTS[(['red', 'blue', 'gold', 'green', 'purple', 'orange', 'teal'] as const)[i]], '#dcbd8c');
    for (let i = 0; i < 4; i++) shield(fine, signs, MERRY_ARMS[i], -0.75 + i * 0.5, 0.36, 0.16, 0.44);
  });
  at(0.95, 0, LOW.d / 2 + 2.5, 0.5, () => {
    // a stand that turns, with a card in each of its pockets
    k.add(CYL12, IRON, { sx: 0.6, sy: 0.05, sz: 0.6 });
    k.add(POLE, IRON, { sx: 0.06, sy: 1.75, sz: 0.06 });
    for (let i = 0; i < 4; i++) at(0, 1.12, 0, (i * Math.PI) / 2, () => signs.add(showing(new THREE.PlaneGeometry(0.44, 1.05), 'cards'), '#ffffff', { z: 0.22 }));
    fine.add(BOX, IRON, { y: 0.58, sx: 0.42, sy: 1.08, sz: 0.42 });
    finial(k, 0, 1.72, 0, 0.6);
  });
  at(-7.4, 0, 5, 0.75, () => {
    sign(k, signs, 'photo', 2.3, 1.72, 0, 1.05, 0, DARK_OAK);
    for (const e of [-1, 1]) k.tube(BOX, OAK, V(e * 0.9, 1.7, -0.06), V(e * 0.9, 0, -0.85), 0.1);
  });
  for (const x of [1.75, 3.75]) at(x, 0, LOW.d / 2 + 1.35, 0, () => topiary(k));
  onWall(k, signs, 4.05, 4.2, UP_Z, 0, () => hanging(k, signs, 'wheel'));
  // some have come by bike
  at(5.9, 0, 0.4, 0, () => {
    k.add(SLAB, OAK, { y: 0.62, z: -0.05, sx: 0.1, sy: 0.1, sz: 3.4 });
    for (const z of [-1.7, 1.6]) k.add(BOX, OAK, { z, y: -0.2, sx: 0.12, sy: 0.92, sz: 0.12 });
    for (const [i, color] of ['#2f7fd0', '#e8483f', '#f2b632'].entries()) parkedBike(k, 0.55, 0, -1.2 + i * 1.15, 0.06 * (i - 1), color);
  });
  if (dusk) lit.lamp(-1.35, 2.2, LOW.d / 2 + 1.6, { ...LANTERN, reach: 12, pool: 5 });
  // flags to wave, in a barrel
  at(-4.75, 0, LOW.d / 2 + 0.75, 0, () => {
    k.add(cyl(10, 0.46), '#8a5f3c', { sx: 0.6, sy: 0.75, sz: 0.6 });
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9;
      const [x, z] = [Math.cos(a) * 0.17, Math.sin(a) * 0.17];
      fine.add(POLE, PALE_OAK, { x, y: 0.5, z, rz: -x * 0.9, rx: z * 0.9, sx: 0.03, sy: 1.1, sz: 0.03 });
      fine.add(SLAB, PAINTS[ARMS[MERRY_ARMS[i % MERRY_ARMS.length]].on], { x: x * 2 + 0.17, y: 1.42 + (i % 3) * 0.05, z: z * 2, ry: a * 0.4, sx: 0.32, sy: 0.22, sz: 0.012 });
    }
  });
}
