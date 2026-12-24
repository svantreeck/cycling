/** The houses of the harbor town, and the guest houses across the road from the beach. */
import { BOX, Kit, pick, type Col } from '../kit';
import { gable, type Roof } from '../roofs';

export const TOWN_WALLS = ['#e9c38f', '#dc8f6d', '#efe3cc', '#a9bfc0', '#d3a5a0', '#e6bd5e', '#f1d9b2', '#b9c79a', '#e2a583'];
/** clay tiles, but for the odd one in slate */
const ROOFS: Roof[] = [...['#b0563a', '#9c4a34', '#c06a44', '#a4503a', '#7d4a3c', '#b8603c'].map((color): Roof => ({ of: 'clay', color })), { of: 'slate', color: '#5f6573' }];
const SHUTTERS = ['#3f6b5a', '#4a6a8a', '#8a4a3c', '#5d6b4a', '#f0ead8'];
export const AWNINGS = ['#d9483b', '#2f7fb0', '#e8b23a', '#3f8a5a', '#f2efe6'];
const GERANIUMS = ['#d9486a', '#e8b23a', '#e86a4a'];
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

/** One house. The middle of its front is at the frame's origin, and it faces +z. */
export function house(h: Houses, rand: () => number, dusk: boolean, { wide, deep, floors, shop, walls }: HouseSpec) {
  const { solid, lit, fine } = h;
  const wall = pick(rand, walls);
  const high = floors * FLOOR_M + 0.8;
  solid.add(BOX, wall, { y: -3, z: -deep / 2, sx: wide, sy: high + 3, sz: deep });
  fine.add(BOX, '#b9b0a0', { z: -deep / 2, sx: wide + 0.16, sy: 0.7, sz: deep + 0.16 });
  const roof = pick(rand, ROOFS);
  // some stand gable end to the street
  const endOn = rand() < 0.4;
  const roofHigh = endOn ? wide * 0.55 : 2.6;
  if (endOn) {
    solid.push(0, 0, -deep / 2, Math.PI / 2);
    gable(solid, roof, { w: deep, d: wide, h: roofHigh, y: high, over: 0.25, eaves: 0.12, trim: '#f3ecdd', wall });
    solid.pop();
  } else gable(solid, roof, { w: wide, d: deep, h: roofHigh, y: high, z: -deep / 2, over: 0.06, eaves: 0.55, wall });
  solid.add(BOX, '#8d6a58', { x: wide * 0.28, y: high + roofHigh * 0.3, z: -deep * 0.6, sx: 0.8, sy: 2.6, sz: 0.8 });

  const cols = wide > 8 ? 3 : 2;
  const shutters = pick(rand, SHUTTERS);
  for (let floor = shop ? 1 : 0; floor < floors; floor++)
    for (let c = 0; c < cols; c++) {
      // the front door is there
      if (!floor && c === 0) continue;
      const x = (c - (cols - 1) / 2) * (wide / cols);
      const y = 1.1 + floor * FLOOR_M;
      const on = dusk && rand() < 0.5;
      (on ? lit : fine).add(BOX, on ? '#ffd27a' : '#44546a', { x, y, z: 0.02, sx: 1, sy: 1.6, sz: 0.1 });
      fine.add(BOX, '#f3ecdd', { x, y: y - 0.16, z: 0.08, sx: 1.4, sy: 0.16, sz: 0.3 });
      for (const e of [-1, 1]) fine.add(BOX, shutters, { x: x + e * 0.78, y, z: 0.05, sx: 0.5, sy: 1.6, sz: 0.1 });
      if (floor && rand() < 0.3) fine.add(BOX, pick(rand, GERANIUMS), { x, y: y - 0.05, z: 0.32, sx: 1.2, sy: 0.35, sz: 0.4 });
    }
  if (shop) {
    (dusk ? lit : fine).add(BOX, dusk ? '#ffcf80' : '#3c4a58', { x: wide * 0.14, y: 0.6, z: 0.02, sx: wide * 0.55, sy: 1.9, sz: 0.1 });
    solid.add(BOX, pick(rand, AWNINGS), { x: wide * 0.14, y: 2.65, z: 0.75, rx: 0.35, sx: wide * 0.62, sy: 0.1, sz: 1.7 });
  }
  fine.add(BOX, pick(rand, SHUTTERS), { x: -wide * 0.32, y: 0.1, z: 0.03, sx: 1.1, sy: 2.3, sz: 0.12 });
}

/** A simple one for the hillside behind, facing +z: only its upper floors are ever seen. */
export function hillHouse({ solid }: Houses, rand: () => number) {
  const [wide, high, deep] = [7 + rand() * 3, 6 + rand() * 6, 8];
  solid.add(BOX, pick(rand, TOWN_WALLS), { y: -3, sx: wide, sy: high + 3, sz: deep });
  gable(solid, pick(rand, ROOFS), { w: wide, d: deep, h: 2.8, y: high, over: 0.2, eaves: 0.5, wall: '#d9c6a4' });
  for (let y = 1.4; y < high - 1; y += 2.9) for (const x of [-wide * 0.25, wide * 0.25]) solid.add(BOX, '#4d5c70', { x, y, z: deep / 2, sx: 1, sy: 1.4, sz: 0.12 });
}
