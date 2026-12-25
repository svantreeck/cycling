/** The houses of the harbor town, and the guest houses across the road from the beach. */
import * as THREE from 'three/webgpu';
import type { Facing } from '../coverings';
import { BLOB, BOX, cyl, CYL8, Kit, pick, rng, shade, SLAB, type Col } from '../kit';
import { awning, balcony, door, hangingSign, lantern, pane, quoins, rose, shopFront, type Head } from '../openings';
import { gable, type Roof } from '../roofs';
import { block } from '../walls';

export const TOWN_WALLS = ['#e9c38f', '#dc8f6d', '#efe3cc', '#a9bfc0', '#d3a5a0', '#e6bd5e', '#f1d9b2', '#b9c79a', '#e2a583'];
/** clay tiles, but for the odd one in slate */
const ROOFS: Roof[] = [...['#b0563a', '#9c4a34', '#c06a44', '#a4503a', '#7d4a3c', '#b8603c'].map((color): Roof => ({ of: 'clay', color })), { of: 'slate', color: '#5f6573' }];
const SHUTTERS = ['#3f6b5a', '#4a6a8a', '#8a4a3c', '#5d6b4a', '#f0ead8'];
export const AWNINGS = ['#d9483b', '#2f7fb0', '#e8b23a', '#3f8a5a', '#f2efe6'];
const GERANIUMS = ['#d9486a', '#e8b23a', '#e86a4a'];
/** what's carved: round windows, along the eaves and between floors */
const CARVED = ['#f1e7d3', '#e6dac2', '#d9cdb6'];
const FOOTING = '#b3a996';
const DOORS = ['#2f5a4c', '#33527a', '#7a3a2c', '#5a4030', '#8a2f3a', '#3a3f4a'];
/** walls that may be bare brick */
const BRICKS = new Set(['#dc8f6d', '#d3a5a0', '#e2a583']);
const PANE = '#3f5068';
const LIT = '#ffd27a';
/** from one floor to the next (m) */
const FLOOR_M = 3.1;

/** Some houses drawn together: their walls and roofs, whatever is lit, and what's too small to see from afar. */
export class Houses {
  readonly solid = new Kit();
  readonly lit = new Kit();
  readonly fine = new Kit();

  push(x: number, y: number, z: number, ry: number) {
    for (const k of [this.solid, this.lit, this.fine]) k.push(x, y, z, ry);
  }
  pop() {
    for (const k of [this.solid, this.lit, this.fine]) k.pop();
  }
}

export interface HouseSpec {
  /** along its front, and back from it (m) */
  wide: number;
  deep: number;
  floors: number;
  /** a shop window and an awning, instead of windows on the ground floor */
  shop: boolean;
  walls: Col[];
}

/**
 * One house. The middle of its front is at the frame's origin, and it faces +z. Once its frame is
 * popped, call what it gives back with the sides that nothing stands against (-1 left, 1 right), for what's on those.
 */
export function house(h: Houses, rand: () => number, dusk: boolean, { wide, deep, floors, shop, walls }: HouseSpec): (ends: (1 | -1)[]) => void {
  const { solid, lit, fine } = h;
  // luck of its own for the details, so that they don't change what the rest of the street looks like
  const at = solid.point(0, 0, 0);
  const own = rng(Math.abs(Math.round(at.x * 31 + at.z * 17)));
  const wall = pick(rand, walls);
  const high = floors * FLOOR_M + 0.8;
  const facing: Facing = { of: BRICKS.has(String(wall)) && own() < 0.55 ? 'brick' : 'plaster', color: wall };
  block(solid, wall, wide, high + 3, deep, { y: -3, z: -deep / 2 }, facing.of);
  const carved = pick(own, CARVED);
  // some have a ground floor of stone, the rest just a footing
  const stony = own() < 0.45;
  const COURSE_M = FLOOR_M + 0.36;
  if (stony) block(solid, FOOTING, wide + 0.12, COURSE_M + 1, deep + 0.12, { y: -1, z: -deep / 2 });
  else block(solid, FOOTING, wide + 0.12, 1.75, deep + 0.12, { y: -1, z: -deep / 2 });
  solid.add(BOX, carved, { y: COURSE_M, z: -deep / 2 + 0.05, sx: wide + 0.1, sy: 0.2, sz: deep + 0.36 });

  const roof = pick(rand, ROOFS);
  // some stand gable end to the street
  const endOn = rand() < 0.4;
  const roofHigh = endOn ? wide * 0.55 : 2.6;
  if (endOn) {
    solid.push(0, 0, -deep / 2, Math.PI / 2);
    gable(solid, roof, { w: deep, d: wide, h: roofHigh, y: high, over: 0.25, eaves: 0.12, trim: '#f3ecdd', wall: facing });
    solid.pop();
    fine.add(SLAB, carved, { y: high - 0.05, z: 0.06, sx: wide, sy: 0.18, sz: 0.16 });
    // a window in the attic, or a round one
    h.push(0, high + roofHigh * 0.3, 0, 0);
    const on = dusk && own() < 0.4;
    if (own() < 0.45) rose(fine, { g: on ? lit : fine, window: on ? LIT : PANE }, 0.48, carved);
    else pane(fine, on ? lit : fine, 0.8, 1.05, { window: on ? LIT : PANE, trim: carved, head: own() < 0.5 ? 'arch' : 'lintel' });
    h.pop();
  } else {
    gable(solid, roof, { w: wide, d: deep, h: roofHigh, y: high, z: -deep / 2, over: 0.06, eaves: 0.55, wall: facing });
    // a carved cornice under the eaves, on brackets
    solid.add(SLAB, carved, { y: high - 0.34, z: 0.14, sx: wide, sy: 0.24, sz: 0.34 });
    const n = Math.round(wide / 0.8);
    for (let i = 0; i < n; i++) fine.add(SLAB, carved, { x: (i - (n - 1) / 2) * (wide / n), y: high - 0.58, z: 0.13, sx: 0.18, sy: 0.3, sz: 0.28 });
    // and dormers in the roof of some
    if (own() < 0.55) {
      const two = wide > 8;
      for (const x of two ? [-wide * 0.24, wide * 0.18] : [-wide * 0.06]) {
        block(solid, wall, 1.45, 1.7, 2.8, { x, y: high + 0.25, z: -2.35 }, facing.of);
        solid.push(x, 0, -2.45, Math.PI / 2);
        gable(solid, roof, { w: 2.9, d: 1.5, h: 0.62, y: high + 1.95, over: 0.14, eaves: 0.16, trim: '#f3ecdd', wall });
        solid.pop();
        h.push(x, high + 1.3, -0.95, 0);
        const on = dusk && own() < 0.45;
        pane(fine, on ? lit : fine, 0.75, 0.95, { window: on ? LIT : PANE });
        h.pop();
      }
    }
  }
  block(solid, '#a8654f', 0.85, 2.6, 0.85, { x: wide * 0.28, y: high + roofHigh * 0.3, z: -deep * 0.6 }, 'brick');
  fine.add(SLAB, carved, { x: wide * 0.28, y: high + roofHigh * 0.3 + 2.6, z: -deep * 0.6, sx: 1.05, sy: 0.16, sz: 1.05 });
  for (const e of [-0.2, 0.2]) fine.add(CYL8, '#b5613f', { x: wide * 0.28 + e, y: high + roofHigh * 0.3 + 2.66, z: -deep * 0.6, sx: 0.28, sy: 0.45, sz: 0.28 });
  if (facing.of === 'plaster' && own() < 0.6) for (const e of [-1, 1] as const) {
    fine.push(e * (wide / 2), stony ? COURSE_M + 0.24 : 0.8, 0);
    quoins(fine, high - 0.5 - (stony ? COURSE_M + 0.24 : 0.8), carved, e);
    fine.pop();
  }

  const cols = wide > 8 ? 3 : 2;
  const colX = (c: number) => (c - (cols - 1) / 2) * (wide / cols);
  const shutters = pick(rand, SHUTTERS);
  const head = pick(own, ['lintel', 'key', 'gable', 'arch', 'lintel'] as Head[]);
  // a balcony on the first floor of some, before a window or two that reach its floor
  const balconies = floors > 2 && own() < 0.45 ? (cols === 3 ? [1] : own() < 0.5 ? [0, 1] : [Math.floor(own() * 2)]) : [];
  const front = stony ? 0.06 : 0;
  for (let floor = shop ? 1 : 0; floor < floors; floor++)
    for (let c = 0; c < cols; c++) {
      // the front door is there
      if (!floor && c === 0) continue;
      const on = dusk && rand() < 0.5;
      const flowers = floor && rand() < 0.3 ? pick(rand, GERANIUMS) : undefined;
      const tall = floor === 1 && balconies.includes(c);
      const high_ = tall ? 2.15 : floor === floors - 1 && floors > 3 ? 1.35 : 1.6;
      h.push(colX(c), 1.9 + floor * FLOOR_M - (tall ? 0.17 : 0), floor ? 0 : front, 0);
      // plainer below and above the main floors
      pane(fine, on ? lit : fine, 1, high_, { window: on ? LIT : PANE, trim: carved, shutters, box: tall ? undefined : flowers, head: floor === 1 ? head : floor ? 'lintel' : 'plain' });
      if (tall) {
        fine.push(0, -high_ / 2 - 0.2, 0);
        balcony(fine, 2.5, carved);
        fine.pop();
      }
      h.pop();
    }

  const paint = pick(own, DOORS);
  if (shop) {
    const w = wide * 0.55 + 0.4;
    const x = wide * 0.14;
    h.push(x, 0.1, front, 0);
    shopFront(fine, dusk ? lit : fine, w, 3.05, paint, dusk ? '#ffcf80' : '#3c4a58');
    h.pop();
    // it's seen from further off than the rest of the front
    solid.push(x, 2.86, front + 0.2);
    awning(solid, wide * 0.62, 1.6, [pick(rand, AWNINGS), '#f6f0e2']);
    solid.pop();
    fine.push(-wide * 0.46, 3.1, front, 0);
    hangingSign(fine, pick(own, AWNINGS));
    fine.pop();
    // fruit and flowers out on the pavement
    if (own() < 0.5)
      for (let i = 0; i < 3; i++) {
        const c = { x: x - w / 2 + 0.6 + i * 0.95, z: front + 0.75 };
        fine.add(BOX, '#b08a5a', { ...c, y: 0.1, sx: 0.85, sy: 0.55, sz: 0.6 });
        for (let j = 0; j < 4; j++) fine.add(BLOB, ['#d9483b', '#e8b23a', '#5f9f4c'][i], { x: c.x - 0.24 + (j % 2) * 0.46, y: 0.7, z: c.z - 0.14 + (j > 1 ? 0.28 : 0), sx: 0.42, sy: 0.3, sz: 0.34 });
      }
  }
  const doorColor = pick(rand, SHUTTERS);
  const doorX = -wide * 0.32;
  h.push(doorX, 0.1, front, 0);
  const lamp = dusk && own() < 0.7;
  door(fine, 1.1, 2.2, doorColor, FOOTING, carved, own() < 0.65 ? { g: lamp ? lit : fine, window: lamp ? LIT : PANE } : undefined);
  h.pop();
  h.push(doorX + 0.95, 2.2, front, 0);
  lantern(fine, dusk ? lit : fine, dusk ? '#ffdf9a' : '#e9e2cc');
  h.pop();
  // pots by the door
  if (own() < 0.5)
    for (const e of [-1, 1]) {
      fine.add(cyl(8, 0.62), '#b5613f', { x: doorX + e * 0.95, y: 0.02, z: front + 0.5, sx: 0.5, sy: 0.5, sz: 0.5 });
      fine.add(BLOB, '#4f7d3a', { x: doorX + e * 0.95, y: 0.86, z: front + 0.5, sx: 0.7, sy: 0.9, sz: 0.7 });
    }

  // where a side can be seen: windows up it, and stone at its far corner
  const frame = solid.frame;
  return (ends) => {
    const local = new THREE.Euler().setFromRotationMatrix(frame, 'YXZ');
    const o = new THREE.Vector3().setFromMatrixPosition(frame);
    h.push(o.x, o.y, o.z, local.y);
    for (const e of ends) {
      h.push((e * wide) / 2, 0, -deep / 2, (e * Math.PI) / 2);
      for (let floor = 0; floor < floors; floor++)
        for (const x of [-deep * 0.24, deep * 0.24]) {
          if (own() < 0.16) continue;
          const on = dusk && own() < 0.45;
          h.push(x, 1.9 + floor * FLOOR_M, floor ? 0 : front, 0);
          pane(fine, on ? lit : fine, 0.95, 1.5, { window: on ? LIT : PANE, trim: carved, shutters, head: floor === 1 ? head : 'plain' });
          h.pop();
        }
      if (!endOn) {
        h.push(0, high + roofHigh * 0.36, 0, 0);
        rose(fine, { g: fine, window: PANE }, 0.45, carved);
        h.pop();
      }
      h.pop();
    }
    h.pop();
  };
}

/**
 * A simple one for the hillside behind, facing +z: only its upper floors are seen over the street, but the whole of it
 * from out of town, past the `open` end of the row (-1 its left, 1 its right).
 */
export function hillHouse({ solid, lit }: Houses, rand: () => number, { dusk = false, open = 0 }: { dusk?: boolean; open?: number } = {}) {
  const [wide, high, deep] = [7 + rand() * 3, 6 + rand() * 6, 8];
  const wall = pick(rand, TOWN_WALLS);
  block(solid, wall, wide, high + 3, deep, { y: -3 }, 'plaster');
  gable(solid, pick(rand, ROOFS), { w: wide, d: deep, h: 2.8, y: high, over: 0.2, eaves: 0.5, wall: { of: 'plaster', color: wall } });
  const shutters = SHUTTERS[Math.round(wide * 10) % SHUTTERS.length];
  const at = solid.point(0, 0, 0);
  const own = rng(Math.abs(Math.round(at.x * 17 + at.z * 31)));
  const window = (x: number, y: number, z: number) => {
    const on = dusk && own() < 0.4;
    solid.add(SLAB, '#f1e7d3', { x, y, z, sx: 1.26, sy: 1.66, sz: 0.12 });
    (on ? lit : solid).add(SLAB, on ? LIT : '#4d5c70', { x, y, z: z + 0.03, sx: 1, sy: 1.4, sz: 0.14 });
    // its bars, and the sill
    solid.add(SLAB, '#f1e7d3', { x, y, z: z + 0.07, sx: 0.07, sy: 1.4, sz: 0.1 });
    solid.add(SLAB, '#f1e7d3', { x, y: y + 0.15, z: z + 0.07, sx: 1, sy: 0.07, sz: 0.1 });
    solid.add(SLAB, '#f1e7d3', { x, y: y - 0.86, z: z + 0.08, sx: 1.4, sy: 0.12, sz: 0.28 });
    for (const e of [-1, 1]) solid.add(SLAB, shade(shutters, 0.92), { x: x + e * 0.88, y, z, sx: 0.46, sy: 1.5, sz: 0.16 });
  };
  const floors = (half: number, z: number) => {
    for (let y = 1.4; y < high - 1; y += 2.9) for (const x of [-half, half]) window(x, y + 0.7, z);
  };
  floors(wide * 0.25, deep / 2);
  if (!open) return;
  // a stone footing, and windows up the end wall to a small one in the gable
  block(solid, FOOTING, wide + 0.12, 3.7, deep + 0.12, { y: -3 });
  for (const kit of [solid, lit]) kit.push((open * wide) / 2, 0, 0, (open * Math.PI) / 2);
  floors(deep * 0.25, 0);
  solid.push(0, high + 0.75, 0);
  rose(solid, { g: solid, window: PANE }, 0.45, CARVED[0]);
  solid.pop();
  for (const kit of [solid, lit]) kit.pop();
}
