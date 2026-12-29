/** The houses of the harbor town, and the guest houses across the road from the beach. */
import * as THREE from 'three/webgpu';
import type { Facing } from '../coverings';
import { BLOB, BOX, cyl, CYL8, Kit, pick, rng, shade, SLAB, type Col } from '../kit';
import { awning, balcony, door, farPane, hangingSign, lantern, pane, quoins, rose, shopFront, type Head } from '../openings';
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
/** the tiles of the house next door come this far up over its walls (m) */
const OVER_M = 0.35;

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

/** What the side of a house hides of the one beside it: up to its eaves, and so much more halfway back, where its roof's gable end is (m). */
export interface Beside {
  eaves: number;
  gable: number;
}
/** A house that's built, but for its other walls: which of those can be seen is up to what comes next to it. */
export interface Standing extends Beside {
  /** windows up one of its sides (-1 left, 1 right), over whatever stands against that */
  side(e: 1 | -1, beside?: Beside): void;
  /** and on the back of it */
  back(): void;
}

/** One house. The middle of its front is at the frame's origin, and it faces +z. Its other walls are for once its frame is popped. */
export function house(h: Houses, rand: () => number, dusk: boolean, { wide, deep, floors, shop, walls }: HouseSpec): Standing {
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

  const frame = solid.frame;
  /** draws on another of its walls, whose middle is at (x, z) */
  const onWall = (x: number, z: number, ry: number, draw: () => void) => {
    const o = new THREE.Vector3().setFromMatrixPosition(frame);
    h.push(o.x, o.y, o.z, new THREE.Euler().setFromRotationMatrix(frame, 'YXZ').y);
    h.push(x, 0, z, ry);
    draw();
    h.pop();
    h.pop();
  };
  const glass = () => (dusk && own() < 0.45 ? { g: lit, window: LIT } : { g: fine, window: PANE });
  const gableM = endOn ? 0 : roofHigh;
  return {
    eaves: high,
    gable: gableM,
    side: (e, beside) =>
      onWall((e * wide) / 2, -deep / 2, (e * Math.PI) / 2, () => {
        // up to here something else stands before it, so far from the middle, and up to here it goes itself
        const up = (of: Beside, x: number) => of.eaves + of.gable * Math.max(0, 1 - Math.abs(x) / (deep / 2));
        const from = (x: number) => (beside ? up(beside, x) + OVER_M : 0);
        const shuttered = beside && own() < 0.4 ? undefined : shutters;
        for (const c of [-1, 1]) {
          const x = c * deep * 0.24;
          let free = up({ eaves: high, gable: gableM }, x);
          for (let floor = floors - 1; floor >= 0; floor--) {
            const y = 1.9 + floor * FLOOR_M;
            if (y - 1 < from(x)) {
              // no room for one like the others: a small one, further from the middle if there's a roof in the way
              const at = c * deep * (beside!.gable ? 0.34 : 0.24);
              const low = from(Math.abs(at) - 0.6);
              const top = Math.min(free, up({ eaves: high, gable: gableM }, Math.abs(at) + 0.6)) - 0.4;
              const tall = Math.min(1.15, top - low - 0.3);
              if (tall < 0.7 || own() < 0.12) break;
              h.push(at, low + 0.3 + tall / 2, 0, 0);
              const { g, window } = glass();
              pane(fine, g, 0.8, tall, { window, trim: carved });
              h.pop();
              break;
            }
            free = y - 1;
            if (own() < 0.16) continue;
            h.push(x, y, floor ? 0 : front, 0);
            const { g, window } = glass();
            pane(fine, g, 0.95, 1.5, { window, trim: carved, shutters: shuttered, head: floor === 1 ? head : 'plain' });
            h.pop();
          }
        }
        // and a round one in the gable, or a small one if it only looks out over the roof next door
        const y = high + gableM * 0.36;
        if (endOn || y - 0.6 < from(0)) return;
        h.push(0, y, 0, 0);
        if (!beside) rose(fine, { g: fine, window: PANE }, 0.45, carved);
        else pane(fine, fine, 0.6, 0.75, { window: PANE, trim: carved, head: 'arch' });
        h.pop();
      }),
    // it's only ever seen from beyond the town, further off than small things are drawn
    back: () =>
      onWall(0, -deep, Math.PI, () => {
        for (let floor = 0; floor < floors; floor++)
          for (let c = 0; c < cols; c++) {
            const by = !floor && c === (cols > 2 ? 1 : 0);
            if (!by && own() < 0.12) continue;
            h.push(colX(c), by ? 0 : 1.9 + floor * FLOOR_M, floor ? 0 : front, 0);
            const window = dusk && own() < 0.45;
            if (by) backDoor(solid, paint, roof.color);
            else farPane(solid, window ? lit : solid, 1, floor ? 1.5 : 1.3, { window: window ? LIT : PANE, trim: carved, shutters });
            h.pop();
          }
        if (!endOn) return;
        h.push(0, high + roofHigh * 0.3, 0, 0);
        farPane(solid, solid, 0.8, 1, { window: PANE, trim: carved });
        h.pop();
      }),
  };
}

/** The door to the garden, under a roof of its own. */
function backDoor(k: Kit, paint: Col, roof: Col) {
  k.add(BOX, CARVED[0], { sx: 1.4, sy: 2.3, sz: 0.12 });
  k.add(BOX, paint, { z: 0.05, sx: 1.05, sy: 2.12, sz: 0.12 });
  k.add(BOX, FOOTING, { y: -1, z: 0.6, sx: 2, sy: 1.12, sz: 1.2 });
  k.push(0, 2.95, 0.02, 0, 0.5);
  k.add(SLAB, roof, { z: 0.65, sx: 2.3, sy: 0.12, sz: 1.35 });
  k.pop();
  for (const e of [-1, 1]) k.add(BOX, '#6b4f3a', { x: e * 0.98, y: 0.1, z: 1.05, sx: 0.12, sy: 2.3, sz: 0.12 });
}

/**
 * A simple one for the hillside behind, facing +z: only its upper floors are seen over the street, and the side toward those who
 * come riding (its left), but the whole of it from out of town, past the `open` end of the row (-1 its left, 1 its right).
 */
export function hillHouse({ solid, lit }: Houses, rand: () => number, { dusk = false, open = 0 }: { dusk?: boolean; open?: number } = {}) {
  const [wide, high, deep] = [7 + rand() * 3, 6 + rand() * 6, 8];
  const wall = pick(rand, TOWN_WALLS);
  block(solid, wall, wide, high + 3, deep, { y: -3 }, 'plaster');
  gable(solid, pick(rand, ROOFS), { w: wide, d: deep, h: 2.8, y: high, over: 0.2, eaves: 0.5, wall: { of: 'plaster', color: wall } });
  const paint = shade(SHUTTERS[Math.round(wide * 10) % SHUTTERS.length], 0.92);
  const at = solid.point(0, 0, 0);
  const own = rng(Math.abs(Math.round(at.x * 17 + at.z * 31)));
  const onWall = (x: number, y: number, z: number, ry: number, draw: () => void) => {
    for (const kit of [solid, lit]) kit.push(x, y, z, ry);
    draw();
    for (const kit of [solid, lit]) kit.pop();
  };
  const windows = (half: number, shutters?: Col) => {
    for (let y = 2.1; y < high - 0.3; y += 2.9)
      for (const x of [-half, half]) {
        const on = dusk && own() < 0.4;
        onWall(x, y, 0, 0, () => farPane(solid, on ? lit : solid, 1, 1.4, { window: on ? LIT : '#4d5c70', trim: '#f1e7d3', shutters }));
      }
  };
  onWall(0, 0, deep / 2, 0, () => windows(wide * 0.25, paint));
  if (open) block(solid, FOOTING, wide + 0.12, 3.7, deep + 0.12, { y: -3 });
  for (const e of new Set([open, -1])) {
    if (!e) continue;
    onWall((e * wide) / 2, 0, 0, (e * Math.PI) / 2, () => {
      windows(deep * 0.25, e === open ? paint : undefined);
      // up to a small one in the gable
      onWall(0, high + 0.75, 0, 0, () => (e === open ? rose(solid, { g: solid, window: PANE }, 0.45, CARVED[0]) : farPane(solid, solid, 0.7, 0.9, { window: PANE, trim: CARVED[0] })));
    });
  }
}
