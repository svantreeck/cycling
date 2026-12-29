/**
 * The terminal, as they built them in the thirties: white walls that run round its corners, bands of windows and stripes
 * along them, a terrace on the roof for those who come to watch, and the control tower. Its front is toward the road (+z), the
 * middle of that at the origin, on the ground.
 */
import * as THREE from 'three/webgpu';
import { BLOB, BOX, CYL12, CYL8, cyl, shade, SLAB, type Col, type Kit } from '../kit';
import { LANTERN } from '../lights';
import { clock } from '../openings';
import { lid, roundedBox, spotsOn, wall, type Outline } from '../rounded';
import { flatSign } from './signs';

export const WHITE = '#f1ece0';
export const TEAL = '#2a7b82';
const PALE = '#d8d1c0';
const METAL = '#c3c9ce';
const BRASS = '#d9a93f';
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const PIPE = cyl(6);

/** the middle of it, and a wing to each side: how high they are, and the roof of a wing is where people watch from (m) */
const MIDDLE = { half: 6, deep: 10, high: 7.2 };
export const WING = { from: 5, to: 17, front: -1, back: -9, high: 3.9, roof: 4.08 };
/** over the door: how far it comes out, and how high it is underneath and on top (m) */
const CANOPY = { half: 4.6, out: 3.3, low: 3.12, high: 3.48 };
/** the step under it, and the name on it (m) */
export const STEP = 0.1;
const NAME = { w: 7.4, h: 0.79 };
/** the tower: its middle, how wide its shaft is, where the glass begins and ends, and the tip of its mast (m) */
export const TOWER = { z: -6.2, r: 2.5, gallery: 10.6, glass: 11.25, roof: 12.9, tip: 17.4 };

/** `walls` are smooth, `parts` have flat faces, `lit` is what glows after dark (`parts` again by day), what's in `fine` is too small to see from afar, and `signs` have the sheet on them (signs.ts) */
export interface Kits {
  walls: Kit;
  parts: Kit;
  fine: Kit;
  lit: Kit;
  signs: Kit;
}

/** the middle, and the wing to the right (1) or to the left (-1) */
const middle = roundedBox(-MIDDLE.half, MIDDLE.half, -MIDDLE.deep, 0, [1.8, 0.5, 0.5, 1.8]);
const wing = (s: 1 | -1) => (s > 0 ? roundedBox(WING.from, WING.to, WING.back, WING.front, [4, 4, 0, 0]) : roundedBox(-WING.to, -WING.from, WING.back, WING.front, [0, 0, 4, 4]));
/** is a spot on a wing out in the open, and not in the middle of the house? */
const outside = ({ x }: { x: number }) => Math.abs(x) > MIDDLE.half + 0.1;

export function terminal({ walls, parts, fine, lit, signs }: Kits, dusk: boolean) {
  const glass = dusk ? '#ffd08a' : '#3f5a6d';
  const band = (o: Outline, y0: number, y1: number, color: Col, out = 0) => walls.add(wall(o, y0, y1, { out }), color);
  /** something that sticks out all round, with a top and an underside */
  const ledge = (o: Outline, y0: number, y1: number, color: Col, out: number, top: Col = color) => {
    band(o, y0, y1, color, out);
    walls.add(lid(o, y1, { out }), top);
    walls.add(lid(o, y0, { out, under: true }), shade(color, 0.92));
  };

  // ------------------------------ the middle, with three tall windows between fins
  band(middle, -1, MIDDLE.high, WHITE);
  band(middle, 6.52, 6.66, TEAL, 0.03);
  band(middle, 6.76, 6.9, TEAL, 0.03);
  ledge(middle, 7.05, 7.4, WHITE, 0.15, PALE);
  for (const x of [-2.7, 0, 2.7]) {
    lit.add(BOX, glass, { x, y: 3.7, z: 0.02, sx: 1.9, sy: 2.6, sz: 0.06 });
    for (const y of [4.35, 5, 5.65]) fine.add(SLAB, WHITE, { x, y, z: 0.07, sx: 1.9, sy: 0.07, sz: 0.06 });
    for (const e of [-0.32, 0.32]) fine.add(BOX, WHITE, { x: x + e, y: 3.7, z: 0.07, sx: 0.06, sy: 2.6, sz: 0.06 });
  }
  // no higher than leaves the clock behind them free, seen from the road
  for (const [x, top] of [[-4.05, 7.6], [-1.35, 7.95], [1.35, 7.95], [4.05, 7.6]]) {
    parts.add(BOX, WHITE, { x, y: CANOPY.high - 0.2, z: 0.08, sx: 0.42, sy: top - CANOPY.high + 0.2, sz: 0.42 });
    parts.add(BOX, TEAL, { x, y: top, z: 0.08, sx: 0.5, sy: 0.14, sz: 0.5 });
  }

  // ------------------------------ the way in, under a canopy
  parts.add(BOX, TEAL, { y: -0.6, z: 0.02, sx: 6.8, sy: 3.6, sz: 0.12 });
  for (const s of [-1, 1]) {
    for (const x of [1.85, 2.8]) lit.add(BOX, glass, { x: s * x, y: STEP + 0.12, z: 0.06, sx: 0.8, sy: 2.55, sz: 0.08 });
    // two doors, glass over a panel, and more glass above them
    lit.add(BOX, glass, { x: s * 0.6, y: STEP + 0.8, z: 0.06, sx: 1.02, sy: 1.4, sz: 0.08 });
    fine.add(BOX, shade(TEAL, 1.3), { x: s * 0.6, y: STEP + 0.05, z: 0.08, sx: 1.02, sy: 0.7, sz: 0.08 });
    fine.add(BOX, BRASS, { x: s * 0.16, y: STEP + 0.65, z: 0.14, sx: 0.05, sy: 0.75, sz: 0.06 });
    lit.add(BOX, glass, { x: s * 0.6, y: STEP + 2.32, z: 0.06, sx: 1.02, sy: 0.35, sz: 0.08 });
    parts.add(CYL12, METAL, { x: s * 3.75, y: -0.6, z: 2.55, sx: 0.2, sy: CANOPY.low + 0.6, sz: 0.2 });
  }
  const canopy = roundedBox(-CANOPY.half, CANOPY.half, -0.6, CANOPY.out, [1.7, 0, 0, 1.7]);
  band(canopy, -0.6, STEP, PALE, 0.25);
  walls.add(lid(canopy, STEP, { out: 0.25 }), PALE);
  ledge(canopy, CANOPY.low, CANOPY.high, TEAL, 0, PALE);
  for (const y of [CANOPY.low + 0.06, CANOPY.high - 0.12]) band(canopy, y, y + 0.07, WHITE, 0.025);
  // the name of the place, standing on its edge
  const { w, h } = NAME;
  parts.add(SLAB, TEAL, { y: CANOPY.high + 0.1 + h / 2, z: CANOPY.out - 0.42, sx: w + 0.16, sy: h + 0.16, sz: 0.1 });
  signs.add(flatSign('name', w, h), '#ffffff', { y: CANOPY.high + 0.1 + h / 2, z: CANOPY.out - 0.36 });
  for (const x of [-2.6, 0, 2.6]) {
    lit.add(CYL12, dusk ? '#fff0c9' : '#fbf7ea', { x, y: CANOPY.low - 0.05, z: 1.6, sx: 0.5, sy: 0.05, sz: 0.5 });
    if (dusk) lit.lamp(x, CANOPY.low - 0.2, 1.8, LANTERN);
  }

  // ------------------------------ the wings
  for (const s of [1, -1] as const) {
    const o = wing(s);
    band(o, -1, WING.high, WHITE);
    lit.add(wall(o, 1.1, 2.6, { out: 0.02 }), glass);
    for (const p of spotsOn(o, 1.32).filter(outside)) fine.add(BOX, WHITE, { x: p.x + p.nx * 0.04, y: 1.1, z: p.z + p.nz * 0.04, ry: Math.atan2(p.nx, p.nz), sx: 0.1, sy: 1.5, sz: 0.1 });
    ledge(o, 0.96, 1.1, WHITE, 0.12);
    ledge(o, 2.6, 2.72, WHITE, 0.12);
    for (const y of [2.98, 3.18, 3.38]) band(o, y, y + 0.09, TEAL, 0.03);
    ledge(o, WING.high - 0.16, WING.roof, WHITE, 0.14, PALE);
    railing(fine, o, WING.roof);
    // the way out to the planes, and in from them
    const x = s * WING.to;
    parts.push(x, 0, (WING.front + WING.back) / 2, (s * Math.PI) / 2);
    fine.push(x, 0, (WING.front + WING.back) / 2, (s * Math.PI) / 2);
    parts.add(BOX, TEAL, { y: -0.6, z: -0.12, sx: 2, sy: 3.1, sz: 0.36 });
    fine.add(BOX, glass, { y: 0.5, z: 0.04, sx: 1.6, sy: 1.8, sz: 0.06 });
    fine.add(BOX, TEAL, { y: 0.1, z: 0.05, sx: 0.12, sy: 2.3, sz: 0.08 });
    parts.add(BOX, WHITE, { y: 2.5, z: 0.35, sx: 2.6, sy: 0.16, sz: 1.3 });
    parts.pop();
    fine.pop();
  }

  tower({ walls, parts, fine, lit, signs }, dusk);
}

/** Posts and two rails along the edge of a roof, where that's out in the open. */
function railing(k: Kit, o: Outline, y: number) {
  const at = spotsOn(o, 1.25).map((p) => ({ x: p.x + p.nx * 0.02, z: p.z + p.nz * 0.02, open: outside(p) }));
  at.forEach((p, i) => {
    if (!p.open) return;
    k.add(PIPE, WHITE, { x: p.x, y, z: p.z, sx: 0.06, sy: 0.9, sz: 0.06 });
    const next = at[i + 1];
    if (next?.open) for (const h of [0.45, 0.9]) k.tube(PIPE, WHITE, V(p.x, y + h, p.z), V(next.x, y + h, next.z), h > 0.5 ? 0.07 : 0.045);
  });
}

const SIDES = 12;
function tower({ walls, parts, fine, lit }: Kits, dusk: boolean) {
  const { z, r, gallery, glass, roof, tip } = TOWER;
  /** a round piece of it, from so far across at its foot to so far at its top */
  const round = (y0: number, y1: number, r0: number, color: Col, r1 = r0, closed = false) => walls.add(new THREE.CylinderGeometry(r1, r0, y1 - y0, 32, 1, !closed), color, { y: (y0 + y1) / 2, z });
  round(MIDDLE.high, gallery, r, WHITE);
  for (const y of [10.22, 10.4]) round(y, y + 0.09, r + 0.03, TEAL);
  parts.push(0, 9.36, z + r + 0.02);
  if (dusk) lit.push(0, 9.36, z + r + 0.02);
  clock(parts, lit, 0.7, dusk ? '#ffe9b8' : '#f7f3e6');
  parts.pop();
  if (dusk) lit.pop();
  // a gallery all round, then the glass, which leans out, or they'd see themselves in it after dark
  round(gallery, gallery + 0.22, r + 0.95, WHITE, r + 0.95, true);
  const rail = Array.from({ length: 24 }, (_, i) => ((i + 0.5) / 24) * Math.PI * 2).map((a) => V(Math.sin(a) * (r + 0.85), gallery + 0.22, z + Math.cos(a) * (r + 0.85)));
  rail.forEach((p, i) => {
    fine.add(PIPE, WHITE, { x: p.x, y: p.y, z: p.z, sx: 0.05, sy: 0.75, sz: 0.05 });
    const q = rail[(i + 1) % rail.length];
    fine.tube(PIPE, WHITE, V(p.x, p.y + 0.75, p.z), V(q.x, q.y + 0.75, q.z), 0.06);
  });
  round(gallery + 0.2, glass, 2.35, WHITE);
  const [low, high] = [2.35, 2.95];
  lit.add(new THREE.CylinderGeometry(high, low, roof - glass, SIDES, 1, true).rotateY(Math.PI / SIDES), dusk ? '#ffdf9f' : '#4c7388', { y: (glass + roof) / 2, z });
  for (let i = 0; i < SIDES; i++) {
    const a = ((i + 0.5) / SIDES) * Math.PI * 2;
    parts.tube(BOX, WHITE, V(Math.sin(a) * low, glass, z + Math.cos(a) * low), V(Math.sin(a) * high, roof, z + Math.cos(a) * high), 0.12);
  }
  round(roof, roof + 0.3, high + 0.7, TEAL, high + 0.7, true);
  round(roof + 0.07, roof + 0.14, high + 0.73, WHITE);
  round(roof + 0.3, roof + 0.85, high + 0.35, PALE, 1.1, true);
  // a mast with the lamp that planes find their way home by
  parts.add(CYL8, METAL, { y: roof + 0.8, z, sx: 0.14, sy: tip - roof - 0.8, sz: 0.14 });
  for (const [y, w] of [[14.9, 1.6], [15.8, 1.1]]) parts.add(SLAB, METAL, { y, z, sx: w, sy: 0.06, sz: 0.06 });
  for (const e of [-1, 1]) for (const [y, w] of [[14.9, 1.6], [15.8, 1.1]]) fine.add(CYL8, METAL, { x: (e * w) / 2, y: y - 0.2, z, sx: 0.05, sy: 0.55, sz: 0.05 });
  lit.add(BLOB, dusk ? '#ff5a3c' : '#d8402f', { y: tip + 0.1, z, sx: 0.32, sy: 0.32, sz: 0.32 });
}
