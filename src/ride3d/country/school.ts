/** Hollowbrook's school: one red room under a bell, a flag, a yard with swings and a seesaw, and the bus that brings the children from the farms. */
import * as THREE from 'three/webgpu';
import { fence } from '../airfield/yard';
import { BOX, cyl, CYL12, CYL8, shade, SLAB, type Col } from '../kit';
import type { Local } from '../locals';
import { belfry, clock, door, onWall, pane } from '../openings';
import { parkedBike } from '../parkedBike';
import { gable, spire } from '../roofs';
import { bench } from '../station';
import { block } from '../walls';
import { hollow, hollowBoard } from './sheets';
import { inFrame, IRON, line, V, wheels, WHITE, within, WOOD, type Yard } from './yard';

const [RED, STONE, YELLOW, BLACK] = ['#a5392c', '#a29a8a', '#f0ad1e', '#26272b'];
/** the school: the middle of its front, how wide and deep it is, how high its walls are and how much its roof rises */
export const SCHOOL = { x: 5.4, z: 2.6, w: 7.6, d: 11, h: 4.4, rise: 3.4 };
/** the swings and the seesaw: where the middle of each is, and which way it's turned */
export const SWINGS = { x: -9.6, z: -3.4, ry: -0.35, w: 5, h: 2.7, seat: 0.52 };
export const SEESAW = { x: -11, z: 4.4, ry: 0.9, long: 3.4, y: 0.62, tilt: 0.16 };
const BUS = { x: 14, z: 6.4, ry: -0.12 };

/** A bus, its nose to +z, on y 0. */
function bus({ k, g, art }: Pick<Yard, 'k' | 'g' | 'art'>, glass: Col, dusk: boolean) {
  const [w, long, floor, top] = [2.4, 7.4, 0.72, 2.95];
  k.add(BOX, YELLOW, { y: floor, z: -0.7, sx: w, sy: top - floor, sz: long });
  k.add(cyl(18), YELLOW, { y: top - 0.32, z: -0.7 - long / 2, rx: Math.PI / 2, sx: w, sy: long, sz: 0.86 });
  k.add(BOX, YELLOW, { y: floor, z: 3.72, sx: w * 0.78, sy: 0.96, sz: 1.5 });
  k.add(SLAB, shade(YELLOW, 0.86), { y: floor + 0.98, z: 3.68, rx: 0.1, sx: w * 0.76, sy: 0.08, sz: 1.42 });
  k.add(BOX, BLACK, { y: 0.4, z: 0, sx: w * 0.8, sy: 0.4, sz: long + 1.6 });
  k.add(BOX, BLACK, { y: 0.42, z: 4.5, sx: w, sy: 0.3, sz: 0.14 });
  k.add(BOX, BLACK, { y: 0.42, z: -0.76 - long / 2, sx: w, sy: 0.3, sz: 0.14 });
  k.add(SLAB, BLACK, { y: 1.18, z: 4.48, sx: 1.1, sy: 0.6, sz: 0.04 });
  for (const e of [-1, 1]) {
    // bands down its sides, and windows
    for (const y of [1.06, 1.72]) k.add(SLAB, BLACK, { x: e * (w / 2 + 0.01), y, z: -0.7, sx: 0.04, sy: 0.07, sz: long });
    for (let i = 0; i < 7; i++) g.add(SLAB, glass, { x: e * (w / 2 + 0.01), y: 2.2, z: -3.8 + i * 0.95, sx: 0.04, sy: 0.62, sz: 0.76 });
    art.add(hollowBoard('bus', 4.4, 0.43), '#ffffff', { x: e * (w / 2 + 0.035), y: 1.39, z: -1, ry: (e * Math.PI) / 2 });
    k.add(SLAB, '#fff3c8', { x: e * 0.74, y: 1.12, z: 4.49, sx: 0.28, sy: 0.24, sz: 0.04 });
    // the lamps over its windshield, red and amber
    for (const [x, c] of [[0.92, '#d2352b'], [0.62, '#f08a1e']] as const) (dusk ? g : k).add(CYL12, c, { x: e * x, y: 2.78, z: 3.0, rx: Math.PI / 2, sx: 0.2, sy: 0.06, sz: 0.2 });
    k.tube(BOX, BLACK, V(e * 1, 1.85, 4.2), V(e * 1.38, 2.05, 3.7), 0.05);
    k.add(SLAB, BLACK, { x: e * 1.44, y: 1.96, z: 3.68, sx: 0.26, sy: 0.44, sz: 0.06 });
  }
  g.add(SLAB, glass, { y: 2.15, z: 3.02, sx: w * 0.86, sy: 0.82, sz: 0.04 });
  k.add(SLAB, BLACK, { y: 2.15, z: 3.05, sx: 0.06, sy: 0.82, sz: 0.04 });
  g.add(SLAB, glass, { y: 2.12, z: -0.72 - long / 2, sx: 1.1, sy: 0.72, sz: 0.04 });
  // its door stands open, on the right
  k.add(SLAB, '#3a3f45', { x: -w / 2 - 0.02, y: 1.55, z: 2.45, sx: 0.05, sy: 1.75, sz: 0.8 });
  k.add(SLAB, YELLOW, { x: -w / 2 - 0.34, y: 1.55, z: 2.84, ry: 0.2, sx: 0.62, sy: 1.75, sz: 0.05 });
  k.push(0, 0, 0, Math.PI / 2);
  wheels(k, 0.5, 0.34, 0.98, '#d5d9da', -3.35, 2.6);
  k.pop();
}

export function school({ k, g, art, ground, base, glow, dusk }: Yard) {
  const { x, z, w, d, h, rise } = SCHOOL;
  const y = base(x, z - d / 2, d) + 0.55;
  within([k, g, art], x, y, z, 0, () => {
    block(k, STONE, w + 0.4, 3, d + 0.4, { y: -3, z: -d / 2 });
    block(k, RED, w, h, d, { z: -d / 2 }, 'planks');
    // white corners, and a board along the eaves
    for (const e of [-1, 1]) {
      for (const at of [0, -d]) k.add(BOX, WHITE, { x: (e * w) / 2, z: at, sx: 0.32, sy: h, sz: 0.32 });
      k.add(BOX, WHITE, { x: (e * w) / 2, y: h - 0.24, z: -d / 2, sx: 0.12, sy: 0.24, sz: d });
    }
    // the roof runs back from the front
    k.push(0, 0, -d / 2, Math.PI / 2);
    gable(k, { of: 'shake', color: '#6b5d52' }, { w: d, d: w, h: rise, y: h, over: 0.45, eaves: 0.5, trim: WHITE, wall: { of: 'planks', color: RED } });
    k.pop();
    // ---- the bell over the door, in a tower of its own
    const [side, up] = [2.5, 3.1];
    block(k, WHITE, side, h + rise + up - 1.5, side, { y: 0, z: -1.02 }, 'planks');
    const bell = h + rise - 0.6;
    k.add(BOX, WHITE, { y: bell - 0.25, z: -1.02, sx: side + 0.36, sy: 0.24, sz: side + 0.36 });
    for (let i = 0; i < 4; i++) onWall(k, g, Math.sin((i * Math.PI) / 2) * (side / 2), bell + 0.22, -1.02 + Math.cos((i * Math.PI) / 2) * (side / 2), (i * Math.PI) / 2, () => belfry(k, 1.1, 1, WHITE));
    k.add(BOX, WHITE, { y: h + rise + up - 1.55, z: -1.02, sx: side + 0.5, sy: 0.22, sz: side + 0.5 });
    k.push(0, 0, -1.02);
    spire(k, { of: 'shake', color: '#6b5d52' }, { wide: side + 0.7, h: 2.5, sides: 4, y: h + rise + up - 1.34 });
    k.pop();
    k.add(CYL8, '#c79a3a', { y: h + rise + up + 0.9, z: -1.02, sx: 0.09, sy: 1.1, sz: 0.09 });
    onWall(k, g, 0, h + 1.15, side / 2 - 1, 0, () => clock(k, g, 0.58, dusk ? '#ffe9b8' : '#fbf7ea'));
    // ---- the door in its foot, up three steps, with the name over it
    within([k], 0, 0, side / 2 - 1.02, 0, () => door(k, 1.35, 2.35, '#2f5a8a', STONE, WHITE, { g, window: glow }));
    for (let i = 0; i < 3; i++) k.add(BOX, shade(STONE, 1.06 - i * 0.05), { y: -1.6, z: 0.9 + i * 0.36, sx: 2.5, sy: 1.62 - i * 0.18, sz: 0.4 });
    for (const e of [-1, 1]) {
      k.tube(CYL8, IRON, V(e * 1.18, 0.85, 0.85), V(e * 1.18, 0.35, 1.85), 0.07);
      for (const [pz, py] of [[0.85, 0.85], [1.85, 0.35]]) k.add(CYL8, IRON, { x: e * 1.18, y: py - 1, z: pz, sx: 0.07, sy: 1, sz: 0.07 });
      onWall(k, g, e * 2.5, 2.3, 0, 0, () => pane(k, g, 1.15, 2.1, { window: glow, trim: WHITE, head: 'gable' }));
    }
    k.add(SLAB, WHITE, { y: 3.5, z: side / 2 - 0.99, sx: 3.7, sy: 0.72, sz: 0.1 });
    art.add(hollowBoard('school', 3.56, 0.62), '#ffffff', { y: 3.5, z: side / 2 - 0.93 });
    // tall windows down both sides, and a chimney
    for (const e of [-1, 1]) for (let i = 0; i < 4; i++) onWall(k, g, (e * w) / 2, 2.3, -1.9 - i * 2.4, (e * Math.PI) / 2, () => pane(k, g, 1.2, 2.1, { window: glow, trim: WHITE, head: 'gable' }));
    block(k, '#8f5a48', 0.9, 4, 0.9, { x: 1.7, y: h + 0.4, z: -d + 1.4 }, 'brick');
    k.add(BOX, shade('#8f5a48', 1.2), { x: 1.7, y: h + 4.4, z: -d + 1.4, sx: 1.08, sy: 0.16, sz: 1.08 });
  });

  // ---- the flag, on a pole in a ring of flowers
  within([k, art], -1.6, ground(-1.6, 6.8), 6.8, 0, () => {
    k.add(cyl(12), STONE, { y: -0.4, sx: 1.5, sy: 0.6, sz: 1.5 });
    for (let i = 0; i < 9; i++) k.add(cyl(6, 0.3), ['#d9486a', '#f3f0ea', '#e8b23a'][i % 3], { x: Math.sin(i * 0.7) * 0.52, y: 0.2, z: Math.cos(i * 0.7) * 0.52, sx: 0.26, sy: 0.24, sz: 0.26 });
    k.add(CYL8, '#e8ebec', { sx: 0.11, sy: 8.2, sz: 0.11 });
    k.add(cyl(8), '#d9ac3f', { y: 8.2, sx: 0.2, sy: 0.16, sz: 0.2 });
    // it hangs out in the wind, in a wave
    const cloth = new THREE.PlaneGeometry(2.7, 1.45, 10, 1).translate(1.35, 0, 0);
    const p = cloth.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / 2.7;
      p.setXYZ(i, p.getX(i) * 0.97, p.getY(i) - 0.22 * u * u, Math.sin(u * 7) * 0.2 * u);
    }
    hollow('flag', cloth);
    const back = cloth.clone().setIndex([...cloth.index!.array].reverse());
    for (const side of [cloth, back]) {
      side.computeVertexNormals();
      art.add(side, '#ffffff', { x: 0.05, y: 7.3, ry: 0.5 });
    }
  });

  // ---- the yard: swings, a seesaw, a bench, and a fence along it
  within([k], SWINGS.x, ground(SWINGS.x, SWINGS.z), SWINGS.z, SWINGS.ry, () => {
    const { w: wide, h: high } = SWINGS;
    k.add(CYL12, '#2f7fb0', { x: wide / 2, y: high, rz: Math.PI / 2, sx: 0.13, sy: wide, sz: 0.13 });
    for (const e of [-1, 1]) for (const s of [-1, 1]) k.tube(CYL8, '#d8322a', V((e * wide) / 2, high, 0), V(e * (wide / 2 + 0.25), -0.3, s * 1.15), 0.12);
    SWUNG.forEach((swing, i) => {
      const { x: sx, y: sy, z: sz } = seatOf(i);
      for (const e of [-0.22, 0.22]) k.tube(BOX, '#7f878c', V(sx + e, high, 0), V(sx + e, sy, sz), 0.03);
      k.add(SLAB, '#e8b23a', { x: sx, y: sy, z: sz, rx: -swing, sx: 0.56, sy: 0.05, sz: 0.26 });
    });
  });
  within([k], SEESAW.x, ground(SEESAW.x, SEESAW.z), SEESAW.z, SEESAW.ry, () => {
    k.add(cyl(4, 0.2), '#2f7fb0', { y: -0.1, ry: Math.PI / 4, sx: 0.7, sy: SEESAW.y + 0.1, sz: 0.7 });
    k.push(0, SEESAW.y, 0);
    k.add(SLAB, '#e0532f', { rz: SEESAW.tilt, sx: SEESAW.long, sy: 0.07, sz: 0.3 });
    for (const e of [-1, 1]) {
      const [bx, by] = [e * (SEESAW.long / 2 - 0.62), e * (SEESAW.long / 2 - 0.62) * Math.sin(SEESAW.tilt)];
      k.add(CYL8, '#e8ebec', { x: bx, y: by, sx: 0.05, sy: 0.36, sz: 0.05 });
      k.add(SLAB, '#e8ebec', { x: bx, y: by + 0.36, sx: 0.05, sy: 0.05, sz: 0.36 });
    }
    k.pop();
  });
  k.push(-4.4, ground(-4.4, -7), -7, 0.3);
  bench(k);
  k.pop();
  fence(k, line(ground, 2.5, [-4.2, 11.4], [-12.4, 9.6], [-16.6, 2.6], [-15.4, -8.4], [-8.4, -14.6], [0.6, -15.4]));
  for (const [i, c] of ['#d8432f', '#2f7fd0', '#3f9d5b'].entries()) parkedBike(k, -0.4 - i * 0.7, ground(-0.4 - i * 0.7, -0.6), -0.6, 1.45, c);
  k.add(BOX, WOOD, { x: -1.1, y: ground(-1.1, -0.1) + 0.05, z: -0.06, sx: 2.2, sy: 0.5, sz: 0.08 });
  within([k, g, art], BUS.x, base(BUS.x, BUS.z, 3), BUS.z, BUS.ry, () => bus({ k, g, art }, dusk ? glow : '#4a5a68', dusk));
}
/** how far each swing is out just now (rad), and where on the bar it hangs */
const SWUNG = [0.5, -0.12, -0.42];
const seatOf = (i: number) => {
  const long = SWINGS.h - SWINGS.seat;
  return { x: (i - 1) * 1.5, y: SWINGS.h - Math.cos(SWUNG[i]) * long, z: Math.sin(SWUNG[i]) * long };
};

/** where it's worn bare: before the door, round the flag, and under what they play on */
export const SCHOOL_WORN = {
  rounds: [[SCHOOL.x, 6.2, 2.4], [SWINGS.x, SWINGS.z, 2.7], [SEESAW.x, SEESAW.z, 1.9], [-1.6, 6.8, 1.6], [12, 7.4, 1.8]],
  ways: [[SCHOOL.x, 6.2, -1.6, 6.8, 1.1], [-1.6, 6.8, SEESAW.x, SEESAW.z, 0.8], [SEESAW.x, SEESAW.z, SWINGS.x, SWINGS.z, 0.8], [SCHOOL.x, 6.2, 12, 7.4, 1]],
} as const;

const KID = 0.62;
/** the end of the seesaw at +x, or the other: how far from its middle they sit */
const ON_SEESAW = SEESAW.long / 2 - 0.25;
/** the teacher, the one who drives the bus, and children on everything there is */
export const SCHOOL_FOLK: Local[] = [
  { x: SCHOOL.x - 2, z: 6.6, ry: -0.3, does: 'cheer', wears: 'shopper', shirt: '#3f6f9f' },
  { x: 11.4, z: 8.6, ry: -0.6, wears: 'traveler', shirt: '#5a7a48' },
  ...SWUNG.map((_, i): Local => {
    const { x, y, z } = seatOf(i);
    return { ...inFrame(SWINGS, x, z), ry: SWINGS.ry, up: y + 0.03, sits: true, size: KID };
  }),
  ...[-1, 1].map((e): Local => ({ ...inFrame(SEESAW, e * ON_SEESAW, 0), ry: SEESAW.ry - (e * Math.PI) / 2, up: SEESAW.y + e * ON_SEESAW * Math.sin(SEESAW.tilt) + 0.05, sits: true, size: KID })),
  { x: -4.6, z: 3.4, to: [-6.4, -4.6], size: KID },
  { x: -3.4, z: 9.4, ry: -0.2, does: 'jump', size: KID },
  { x: -5.2, z: 8.8, ry: 0.4, does: 'cheer', size: KID },
];
