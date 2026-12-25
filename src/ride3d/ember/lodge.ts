/** The front of the ski lodge's middle gable: a wall of glass up to the roof, the big warm room behind it, and a balcony. */
import * as THREE from 'three/webgpu';
import { lit } from '../coverings';
import { BLOB, BOX, PRISM, shade, SLAB, type Col, type Kit } from '../kit';
import type { Houses } from '../lake/houses';
import { block, face, fitted } from '../walls';

/** the wall's front, from the middle of the lodge's ground floor (m) */
const FRONT = 2.2;
/** the gable over it: half as wide as this, from this height up to its point */
const [WALL_W, WALL_Y, WALL_H] = [14.2, 9.85, 6.3];
/** and the roof, which reaches out over the balcony */
const [ROOF_W, ROOF_Y, ROOF_H] = [17, 9.9, 7.4];
const OVER_M = 1.5;
/** the balcony: how high its floor is, and how far out it goes */
export const DECK = { y: 3.5, out: 4.1, wide: 14.5 };

/** the uprights of the frame, and the bars across it; the top follows the roof */
const BAYS = [-5.4, -3.6, -1.8, 0, 1.8, 3.6, 5.4];
const ROWS = [3.62, 6.5, 9.4, 12.3, 16];
const topAt = (x: number) => WALL_Y + WALL_H * (1 - (Math.abs(x) + 1) / (WALL_W / 2));

const FRAME = '#9a6638';
const DARK = '#3f2b20';
/** the room's lamps are low: dimmer up in the roof */
const WARM = ['#ffd98c', '#ffcb79', '#f7b765', '#eaa253'];
const SKY = ['#56738f', '#6d8dab', '#8caac3', '#abc4d6'];

/** a flat shape facing +z, from its corners, counterclockwise */
function flat(corners: [number, number][]) {
  const pos: number[] = [];
  for (let i = 1; i + 1 < corners.length; i++) for (const [x, y] of [corners[0], corners[i], corners[i + 1]]) pos.push(x, y, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** The corners of the pane from x0 to x1 and y0 to y1, cut off by the slope of the roof. Empty if it's all above that. */
export function paneShape(x0: number, x1: number, y0: number, y1: number): [number, number][] {
  const box: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const under = ([x, y]: [number, number]) => topAt(x) - y;
  return box.flatMap((a, i) => {
    const b = box[(i + 1) % 4];
    const [ua, ub] = [under(a), under(b)];
    const out: [number, number][] = ua >= 0 ? [a] : [];
    if (ua * ub < 0) {
      const t = ua / (ua - ub);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    return out;
  });
}

/** what you can make out inside with the lights on: a stone chimney breast, a beam, two chandeliers, and people at the window */
function room(k: Kit) {
  const z = FRONT + 0.06;
  const [wide, narrow] = [1.5, 0.95];
  const mid = 3.6;
  k.add(flat([[mid - wide, ROWS[0]], [mid + wide, ROWS[0]], [mid + wide, 6.9], [mid + narrow, 7.7], [mid + narrow, topAt(mid + narrow)], [mid - narrow, topAt(mid - narrow)], [mid - narrow, 7.7], [mid - wide, 6.9]]), '#dfa056', { z });
  for (let row = 0; row < 14; row++) {
    const y = ROWS[0] + 0.3 + row * 0.56;
    const half = y < 6.9 ? wide : narrow;
    for (let x = -half + (row % 2 ? 0.12 : 0.45); x < half - 0.35; x += 0.78) if (topAt(mid + x + 0.6) > y + 0.3) k.add(SLAB, (row * 3 + Math.round(x * 5)) % 3 ? '#d08e48' : '#c07d3c', { x: mid + x + 0.3, y, z: z + 0.01, sx: 0.62, sy: 0.42, sz: 0.01 });
  }
  k.add(SLAB, '#c98642', { y: 11.2, z: z + 0.02, sx: 9, sy: 0.26, sz: 0.01 });
  for (const x of [-0.95, 0.95]) {
    k.add(SLAB, '#7d4a24', { x, y: 9.95, z: z + 0.02, sx: 0.06, sy: 2.4, sz: 0.01 });
    k.add(SLAB, '#7d4a24', { x, y: 8.7, z: z + 0.02, sx: 1.25, sy: 0.12, sz: 0.01 });
    for (const e of [-0.48, 0, 0.48]) k.add(BLOB, '#fff8e2', { x: x + e, y: 8.96, z: z + 0.03, sx: 0.24, sy: 0.36, sz: 0.02 });
  }
  for (const [x, tall] of [[-2.75, 1.75], [-2, 1.3], [1.1, 1.8]]) k.add(BLOB, '#a8652f', { x, y: ROWS[0] + tall * 0.5, z: z + 0.03, sx: tall * 0.52, sy: tall, sz: 0.02 });
}

/** The glass and its frame. */
function glazing({ solid, lit: lamps }: Houses, dusk: boolean) {
  const tones = dusk ? WARM : SKY;
  const glass = dusk ? lamps : solid;
  for (let i = 0; i + 1 < BAYS.length; i++)
    for (let j = 0; j + 1 < ROWS.length; j++) {
      const shape = paneShape(BAYS[i], BAYS[i + 1], ROWS[j], ROWS[j + 1]);
      if (shape.length < 3) continue;
      // no two panes catch the light quite the same
      const tone = shade(tones[j], 0.95 + ((i * 5 + j * 3) % 4) * 0.03);
      glass.add(flat(shape), (x, y) => (y - ROWS[j] > (x - BAYS[i]) * 1.6 ? shade(tone, 1.05) : tone), { z: FRONT + 0.05 });
    }
  if (dusk) room(lamps);
  const bar = (x0: number, y0: number, x1: number, y1: number, w: number, deep = 0.2) =>
    solid.add(SLAB, FRAME, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: FRONT + 0.06 + deep / 2, rz: Math.atan2(y1 - y0, x1 - x0), sx: Math.hypot(x1 - x0, y1 - y0) + w * 0.6, sy: w, sz: deep });
  for (const x of BAYS) bar(x, ROWS[0], x, topAt(x), x ? 0.2 : 0.32, x ? 0.2 : 0.28);
  for (const y of ROWS.slice(0, -1)) {
    // as far as the slope lets it go
    const half = Math.min(BAYS[BAYS.length - 1], (1 - (y - WALL_Y) / WALL_H) * (WALL_W / 2) - 1);
    bar(-half, y, half, y, y === ROWS[0] ? 0.3 : 0.18);
  }
  for (const s of [-1, 1]) bar(s * BAYS[BAYS.length - 1], topAt(5.4), 0, topAt(0), 0.32, 0.28);
}

/** The roof's edge out over the balcony, with a truss in it, snow on top, and a string of lamps along it. */
function eaves({ solid, lit: lamps }: Houses, wood: Col, fresh: Col) {
  const [half, z] = [ROOF_W / 2, FRONT - 0.1 + OVER_M / 2];
  const [long, tilt] = [Math.hypot(half, ROOF_H), Math.atan2(ROOF_H, half)];
  for (const s of [-1, 1]) {
    /** `out` from the slope of the roof, square to it, and `up` it */
    const at = (out: number, up = 0) => ({ x: s * (half / 2 + Math.sin(tilt) * out - Math.cos(tilt) * up), y: ROOF_Y + ROOF_H / 2 + Math.cos(tilt) * out + Math.sin(tilt) * up, z });
    solid.add(SLAB, wood, { ...at(-0.17), rz: -s * tilt, sx: long + 0.2, sy: 0.34, sz: OVER_M });
    // the two sides meet in a point
    solid.cover('snow', fitted(new THREE.BoxGeometry(long + 0.55, 0.46, OVER_M - 0.1)), lit({ of: 'snow', color: fresh }), { ...at(0.22, 0.13), rz: -s * tilt });
    for (let i = 0; i <= 12; i++) {
      const u = i / 12.5;
      lamps.add(BLOB, '#ffe6ad', { x: s * half * (1 - u) * 0.97, y: ROOF_Y - 0.5 + ROOF_H * u, z: z + OVER_M / 2, sx: 0.2, sy: 0.24, sz: 0.2 });
    }
  }
  const front = FRONT + OVER_M - 0.4;
  const tie = 14.1;
  const reach = half * (1 - (tie - ROOF_Y) / ROOF_H);
  solid.add(SLAB, FRAME, { y: tie, z: front, sx: reach * 2, sy: 0.3, sz: 0.26 });
  solid.add(BOX, FRAME, { y: tie, z: front, sx: 0.3, sy: ROOF_Y + ROOF_H - tie - 0.3, sz: 0.26 });
}

/** The balcony in front of it, on posts, with a railing to look through. */
function balcony({ solid, fine }: Houses, wood: Col, fresh: Col) {
  const { y, out, wide } = DECK;
  solid.add(BOX, wood, { y: y - 0.3, z: out / 2, sx: wide, sy: 0.3, sz: out });
  for (const x of [-6.6, -2.4, 2.4, 6.6]) solid.add(BOX, wood, { x, y: -1, z: out - 0.35, sx: 0.34, sy: y + 0.7, sz: 0.34 });
  const n = 40;
  for (let i = 0; i <= n; i++) fine.add(BOX, FRAME, { x: (i / n - 0.5) * (wide - 0.3), y, z: out - 0.12, sx: i % 8 ? 0.07 : 0.2, sy: 0.95, sz: i % 8 ? 0.07 : 0.2 });
  for (const s of [-1, 1]) solid.add(SLAB, FRAME, { x: s * (wide / 2 - 0.12), y: y + 0.95, z: (FRONT + out) / 2, sx: 0.14, sy: 0.12, sz: out - FRONT });
  solid.add(SLAB, FRAME, { y: y + 0.95, z: out - 0.12, sx: wide, sy: 0.12, sz: 0.2 });
  solid.add(SLAB, fresh, { y: y + 1.07, z: out - 0.12, sx: wide, sy: 0.14, sz: 0.24 });
}

/** The gable's front, in the lodge's frame: its wall in `wall`, on the stone ground floor. */
export function lodgeFront(h: Houses, dusk: boolean, wall: Col, fresh: Col) {
  block(h.solid, wall, 13.4, WALL_Y - 3.4 + 0.1, FRONT, { y: 3.4, z: FRONT / 2 }, 'planks');
  face(h.solid, { of: 'planks', color: wall }, fitted(PRISM.clone().scale(2, WALL_H, WALL_W).rotateY(Math.PI / 2)), { y: WALL_Y, z: FRONT - 1 });
  glazing(h, dusk);
  eaves(h, DARK, fresh);
  balcony(h, DARK, fresh);
}
