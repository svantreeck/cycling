/** A farm stand in Hollowbrook: what's just been picked in slanted crates under a striped awning, jars of honey behind the counter, a wagon full of pumpkins, and a scarecrow. */
import * as THREE from 'three/webgpu';
import { chalkboard, lampLine } from '../camp';
import { pickup } from '../elevator';
import { bale } from '../faire/props';
import { BLOB, BOX, CONE8, cyl, CYL12, CYL8, PRISM, ROCK, shade, SLAB, type Col, type Kit } from '../kit';
import type { Local } from '../locals';
import { awning } from '../openings';
import { parkedBike } from '../parkedBike';
import { gable } from '../roofs';
import { block } from '../walls';
import { hollowBoard } from './sheets';
import { crate, inFrame, IRON, V, WHITE, within, WOOD, type Yard } from './yard';

/** the stand: the middle of its front, the way it's turned, how wide and deep it is, and how high up to its roof */
export const STAND = { x: -2.6, z: -0.6, ry: 0.22, w: 7.6, d: 3.4, h: 2.75, floor: 0.22 };
const COUNTER = { z: -1.15, h: 0.98 };
const [GREEN, YELLOW] = ['#4f8a42', '#f0c53c'];

/** an ear of corn lying down, half out of its leaves */
function corn(k: Kit, at: { x: number; y: number; z: number }, turn: number) {
  k.add(cyl(6, 0.3), YELLOW, { ...at, rx: Math.PI / 2 - 0.12, rz: turn, sx: 0.115, sy: 0.3, sz: 0.115 });
  k.add(cyl(5, 0.2), GREEN, { ...at, y: at.y - 0.015, z: at.z + 0.02, rx: -Math.PI / 2 + 0.2, rz: turn, sx: 0.15, sy: 0.26, sz: 0.12 });
}

/** what's for sale, crate by crate: rows from the counter down to the front */
const CRATES: (Col | 'corn')[][] = [
  ['corn', 'corn', '#c8352b', '#5f9a3c', '#e0862c', '#7a3f6a'],
  ['#c8352b', '#e8c53c', '#6fa04a', '#d9603a', '#b9c25a', 'corn'],
];

/** Says how high the floor behind the counter is. */
export function farmStand({ k, g, art, crop, ground, base, rand, dusk }: Yard) {
  const { w, d, h, floor } = STAND;
  const y = base(STAND.x, STAND.z - d / 2, w * 0.8);
  within([k, g, art], STAND.x, y, STAND.z, STAND.ry, () => {
    // ---- a floor of boards, posts, and boards at the back
    block(k, '#9b8468', w + 0.3, 2.2 + floor, d + 0.2, { y: -2.2, z: -d / 2 }, 'planks');
    for (const x of [-w / 2 + 0.1, -w / 6, w / 6, w / 2 - 0.1]) for (const z of [-0.1, -d + 0.1]) k.add(BOX, WHITE, { x, z, y: floor, sx: 0.17, sy: h, sz: 0.17 });
    block(k, '#c9b48f', w - 0.2, h - 0.1, 0.1, { y: floor, z: -d + 0.12 }, 'planks');
    for (const e of [-1, 1]) block(k, '#c9b48f', 0.1, 1.15, d - 0.3, { x: e * (w / 2 - 0.1), y: floor, z: -d / 2 }, 'planks');
    gable(k, { of: 'metal', color: '#4f7f5a' }, { w: w + 0.1, d: d + 0.1, h: 1.35, y: floor + h, z: -d / 2, over: 0.4, eaves: 0.45, trim: WHITE, wall: { of: 'planks', color: '#c9b48f' } });
    k.push(0, floor + h - 0.08, 0);
    awning(k, w + 0.1, 1.75, ['#3f8a55', '#f6f1e2'], 0.36);
    k.pop();
    // its name, on the roof
    k.push(0, floor + h + 1.02, 0.1);
    for (const x of [-1.9, 1.9]) k.tube(BOX, WOOD, V(x, -0.6, -0.12), V(x, 0.5, -0.12), 0.12);
    k.add(SLAB, WHITE, { z: -0.05, sx: 5.1, sy: 1.36, sz: 0.1 });
    k.pop();
    art.add(hollowBoard('stand', 4.9, 1.2), '#ffffff', { y: floor + h + 1.02, z: 0.11 });

    // ---- the counter, with pies and a scale on it, and the shelves behind
    block(k, '#b8935f', w - 1.6, COUNTER.h, 0.7, { x: 0.35, y: floor, z: COUNTER.z }, 'planks');
    k.add(BOX, '#8a6a4d', { x: 0.35, y: floor + COUNTER.h, z: COUNTER.z, sx: w - 1.4, sy: 0.07, sz: 0.86 });
    const top = floor + COUNTER.h + 0.07;
    for (let i = 0; i < 5; i++) {
      const x = -1.9 + i * 0.52;
      k.add(cyl(10, 0.56), '#c9ced1', { x, y: top, z: COUNTER.z + 0.05, sx: 0.4, sy: 0.08, sz: 0.4 });
      k.add(cyl(10, 0.4), i % 2 ? '#d99a4a' : '#c9803a', { x, y: top + 0.07, z: COUNTER.z + 0.05, sx: 0.4, sy: 0.05, sz: 0.4 });
      for (const turn of [0.4, 1.97]) k.add(SLAB, '#a8391f', { x, y: top + 0.122, z: COUNTER.z + 0.05, ry: turn, sx: 0.26, sy: 0.01, sz: 0.04 });
    }
    k.push(1.35, top, COUNTER.z);
    k.add(BOX, '#3f7a86', { sx: 0.3, sy: 0.32, sz: 0.24 });
    k.add(CYL12, '#f4efe2', { y: 0.32, z: 0.1, rx: Math.PI / 2, sx: 0.28, sy: 0.05, sz: 0.28 });
    k.add(cyl(10, 0.62), '#c9ced1', { y: 0.46, sx: 0.36, sy: 0.08, sz: 0.36 });
    for (let i = 0; i < 4; i++) k.add(ROCK, '#c8352b', { x: ((i % 2) - 0.5) * 0.15, y: 0.57, z: (i > 1 ? 0.5 : -0.5) * 0.15, sx: 0.16, sy: 0.15, sz: 0.16 });
    k.pop();
    k.add(BOX, '#d9b45a', { x: 2.45, y: top, z: COUNTER.z, sx: 0.7, sy: 0.14, sz: 0.5 });
    for (let i = 0; i < 6; i++) k.add(ROCK, i % 2 ? '#f6eee0' : '#e0c4a2', { x: 2.25 + (i % 3) * 0.2, y: top + 0.17, z: COUNTER.z - 0.1 + Math.floor(i / 3) * 0.2, sx: 0.13, sy: 0.16, sz: 0.13 });
    for (const [i, up] of [1.05, 1.55, 2.05].entries()) {
      k.add(SLAB, '#8a6a4d', { y: floor + up, z: -d + 0.36, sx: w - 0.5, sy: 0.06, sz: 0.36 });
      for (let j = 0; j < 14; j++) {
        const [x, honey] = [-3.1 + j * 0.476 + (rand() - 0.5) * 0.06, (j + i * 5) % 14 < 7];
        k.add(cyl(6), honey ? shade('#e29a2a', 0.85 + rand() * 0.3) : ['#a83048', '#7a3f6a', '#c8652b'][(j + i) % 3], { x, y: floor + up + 0.03, z: -d + 0.4, sx: 0.2, sy: 0.24, sz: 0.2 });
        k.add(cyl(6), honey ? '#f4efe2' : '#d9b45a', { x, y: floor + up + 0.27, z: -d + 0.4, sx: 0.17, sy: 0.05, sz: 0.17 });
      }
    }

    // ---- crates of what's been picked, in two slanted rows before it
    for (const [row, [up, out]] of [[0.86, 0.06], [0.5, 0.72]].entries()) {
      k.add(BOX, '#8a6a4d', { y: -0.4, z: out + 0.04, sx: w - 1, sy: up + 0.32, sz: 0.5 });
      CRATES[row].forEach((what, i) =>
        crate(k, -2.68 + i * 1.07, up + 0.02, out + 0.05, 0.42, (at) => {
          if (what === 'corn') for (let j = 0; j < 8; j++) corn(k, { ...at((j % 4) / 3, 0.36 + (j > 3 ? 0.2 : 0)), y: 0.19 + (j > 3 ? 0.08 : 0) }, (rand() - 0.5) * 0.4);
          else for (let j = 0; j < 12; j++) k.add(ROCK, shade(what, 0.86 + rand() * 0.28), { ...at((j % 4) / 3, Math.floor(j / 4) / 2), ry: j, sx: 0.22, sy: 0.21, sz: 0.22 });
        }, 1),
      );
    }
    // corn stalks tied to the posts
    for (const x of [-w / 2 + 0.05, w / 2 - 0.05])
      for (let i = 0; i < 7; i++) k.add(CONE8, i % 2 ? '#cdb067' : '#b3a052', { x: x + Math.sin(i * 2.4) * 0.13, y: floor - 0.1, z: 0.1 + Math.cos(i * 2.4) * 0.12, rz: Math.sin(i * 2.4) * -0.1, rx: Math.cos(i * 2.4) * 0.08, sx: 0.17, sy: 2.1 + (i % 3) * 0.2, sz: 0.17 });
    if (dusk) lampLine(k, g, V(-w / 2, 0, 1.7), V(w / 2, 0, 1.7), 2.5, '#ffd98a', true);
  });

  // ---- signs to read from the saddle: one down the road, and one by the stand
  for (const [x, z, ry, what] of [[10, 7.3, 0.12, 'corn'], [3.6, 2.4, 0.3, 'pies']] as const)
    within([k, art], x, ground(x, z), z, ry, () => {
      for (const e of [-0.85, 0.85]) k.add(BOX, WHITE, { x: e, y: -0.4, z: -0.08, sx: 0.12, sy: 2.05, sz: 0.1 });
      k.add(SLAB, WHITE, { y: 1.15, z: -0.02, sx: 2.3, sy: 1.1, sz: 0.06 });
      art.add(hollowBoard(what, 2.18, 0.98), '#ffffff', { y: 1.15, z: 0.02 });
    });
  k.push(-7.2, ground(-7.2, 1.9), 1.9, 0.5);
  chalkboard(k);
  k.pop();

  // ---- a wagon full of pumpkins, and more of them on bales
  within([k], 5.8, base(5.8, -3, 3), -3, -0.5, () => {
    k.add(BOX, '#a2512f', { y: 0.86, sx: 3.9, sy: 0.14, sz: 1.8 });
    for (const e of [-1, 1]) {
      k.add(SLAB, '#b9603a', { y: 1.16, z: e * 0.88, sx: 3.9, sy: 0.4, sz: 0.07 });
      k.add(SLAB, '#b9603a', { x: e * 1.94, y: 1.16, sx: 0.07, sy: 0.4, sz: 1.8 });
      for (const x of [-1.25, 1.25]) {
        k.push(x, 0.56, e * 1.04);
        k.add(new THREE.TorusGeometry(0.52, 0.055, 4, 18), IRON);
        for (let i = 0; i < 5; i++) k.add(SLAB, '#e2b13a', { rz: (i / 5) * Math.PI, sx: 0.07, sy: 1, sz: 0.05 });
        k.add(CYL8, IRON, { z: -0.1, rx: Math.PI / 2, sx: 0.2, sy: 0.2, sz: 0.2 });
        k.pop();
      }
    }
    for (const x of [-1.25, 1.25]) k.add(SLAB, WOOD, { x, y: 0.7, sx: 0.16, sy: 0.18, sz: 1.9 });
    k.tube(BOX, WOOD, V(1.9, 0.66, 0), V(3.7, 0.12, 0.2), 0.1);
    for (let i = 0; i < 15; i++) {
      const up = i > 9 ? 0.42 : 0;
      const [x, z] = i > 9 ? [-1.1 + (i - 10) * 0.56, (rand() - 0.5) * 0.6] : [-1.5 + (i % 5) * 0.75, i < 5 ? -0.42 : 0.42];
      crop.add(k, x, 0.98 + up, z, 0.62 + rand() * 0.18, { skin: shade('#e0812a', 0.9 + rand() * 0.2) });
    }
  });
  const by = (x: number, z: number, draw: (y: number) => void) => draw(ground(x, z));
  for (const [x, z, ry] of [[-8.7, -0.7, 0.4], [-8.2, -1.7, 0.2]]) by(x, z, (at) => bale(k, x, at - 0.04, z, ry));
  bale(k, -8.5, ground(-8.5, -1.2) + 0.42, -1.2, 1.1);
  for (const [x, z, s, c] of [[-7.4, 0.2, 0.7, '#dd7a26'], [-8.1, 0.6, 0.55, '#e8a03a'], [-9.2, 0.35, 0.62, '#dd7a26'], [-7, 0.95, 0.44, '#f0e7d2'], [1.9, 1.7, 0.66, '#dd7a26'], [2.5, 2, 0.5, '#e8a03a'], [1.5, 2.2, 0.42, '#f0e7d2']] as const) by(x, z, (at) => crop.add(k, x, at - 0.03, z, s, { skin: c }));
  crop.add(k, -8.5, ground(-8.5, -1.2) + 0.88, -1.2, 0.6);

  // ---- the farmer's old truck, its bed full
  within([k], -9.1, base(-9.1, -5.9, 2.6), -5.9, -0.75, () => {
    pickup(k, '#4f9aa0');
    for (let i = 0; i < 6; i++) crate(k, -2 + (i % 3) * 0.66, 1.07, i < 3 ? -0.38 : 0.38, 0, (at) => { for (let j = 0; j < 6; j++) k.add(ROCK, i % 2 ? '#c8352b' : '#e8c53c', { ...at((j % 3) / 2, j > 2 ? 0.8 : 0.2), sx: 0.22, sy: 0.2, sz: 0.22 }); }, 0.6);
  });

  // ---- a scarecrow behind
  within([k], 10.4, ground(10.4, -5.6), -5.6, 0.3, () => {
    k.add(BOX, WOOD, { y: -0.4, sx: 0.1, sy: 2.4, sz: 0.1 });
    k.add(SLAB, WOOD, { y: 1.42, sx: 1.9, sy: 0.09, sz: 0.09 });
    k.add(cyl(8, 0.4), '#3f5f8a', { y: 0.62, sx: 0.62, sy: 0.5, sz: 0.44 });
    k.add(cyl(8, 0.42), (_x, y) => (Math.floor(y * 6) % 2 ? '#b8342c' : '#8f2a24'), { y: 1.05, sx: 0.66, sy: 0.6, sz: 0.44 });
    for (const e of [-1, 1]) {
      k.add(cyl(6, 0.36), '#b8342c', { x: e * 0.24, y: 1.44, rz: e * -Math.PI * 0.5, sx: 0.32, sy: 0.6, sz: 0.3 });
      for (let i = 0; i < 5; i++) k.add(SLAB, '#dcb861', { x: e * 0.94, y: 1.42, rz: (i - 2) * 0.3, rx: i, sx: 0.32, sy: 0.03, sz: 0.03 });
    }
    k.add(BLOB, '#e6cf9c', { y: 1.92, sx: 0.42, sy: 0.46, sz: 0.4 });
    for (const e of [-0.08, 0.08]) k.add(ROCK, '#2b2a2c', { x: e, y: 1.97, z: 0.19, sx: 0.06, sy: 0.07, sz: 0.04 });
    k.add(SLAB, '#a8392c', { y: 1.82, z: 0.195, sx: 0.16, sy: 0.03, sz: 0.02 });
    k.add(CYL12, '#c29a4a', { y: 2.06, sx: 0.86, sy: 0.05, sz: 0.86 });
    k.add(CONE8, '#c29a4a', { y: 2.08, sx: 0.44, sy: 0.4, sz: 0.44 });
    // a crow that isn't afraid of it
    k.add(BLOB, '#25262b', { x: 0.62, y: 1.6, sx: 0.32, sy: 0.2, sz: 0.18 });
    k.add(BLOB, '#25262b', { x: 0.8, y: 1.72, sx: 0.16, sy: 0.16, sz: 0.15 });
    k.add(PRISM, '#d9a33a', { x: 0.9, y: 1.69, sx: 0.1, sy: 0.04, sz: 0.05 });
  });
  for (const [x, z, ry, c] of [[5.4, 6.1, 0.4, '#d8432f'], [6.6, 5.5, 0.55, '#2f7fd0']] as const) parkedBike(k, x, ground(x, z), z, ry, c);
  return y + floor;
}

/** where it's worn bare: before the stand, and along to the wagon and the truck */
export const STAND_WORN = {
  rounds: [[-1.4, 3.4, 3.4], [4.6, 0.4, 1.8], [-7.8, -4.6, 1.8]],
  ways: [[8.4, 4.2, -1.4, 3.4, 1.7], [-1.4, 3.4, 4.6, 0.4, 1.2], [-1.4, 3.4, -7.8, -4.6, 1.3]],
} as const;

const [CYCLIST, OTHER] = [{ x: 3.9, z: 6.8 }, { x: 7.4, z: 6.6 }];
/** those who sell it, those who buy it, and a child by the pumpkins */
export const STAND_FOLK: Local[] = [
  { ...inFrame(STAND, 0.6, -2.15), ry: STAND.ry, floor: true, does: 'cheer', wears: 'farmer', shirt: '#c8553d' },
  { ...inFrame(STAND, -1.5, -2.1), ry: STAND.ry + 0.3, floor: true, wears: 'picker', shirt: '#7fb0c8' },
  { ...inFrame(STAND, -1.3, 2.3), ry: STAND.ry + Math.PI, wears: 'shopper', shirt: '#8a4fb0' },
  { ...inFrame(STAND, 1.7, 2.4), ry: STAND.ry + Math.PI + 0.3, wears: 'shopper', shirt: '#3f7f8a' },
  { ...CYCLIST, ry: 0.3, does: 'cheer', wears: 'cyclist', shirt: '#e8c23a' },
  { ...OTHER, ry: -0.7, wears: 'cyclist', shirt: '#2f7fd0' },
  { x: 4, z: -1.4, ry: 0.2, does: 'jump', size: 0.62 },
];
