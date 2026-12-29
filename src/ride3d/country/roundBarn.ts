/** Hollowbrook's round barn: red boards under a dome of shingles, a windpump that fills the trough, and cows with their calves in the paddock. */
import * as THREE from 'three/webgpu';
import { fence } from '../airfield/yard';
import { cow } from '../animals';
import { BLOB, BOX, cyl, CYL12, CYL8, Kit, ROCK, shade, SLAB } from '../kit';
import type { Local } from '../locals';
import { onWall, pane } from '../openings';
import { gable } from '../roofs';
import { turned } from '../rounded';
import { block, drum } from '../walls';
import { hollowBoard } from './sheets';
import { IRON, line, rungs, upright, V, WHITE, within, WOOD, type Yard } from './yard';

const [RED, STONE, SHINGLE, HAY] = ['#a83a2b', '#a29a8a', '#6f6a63', '#d9b45a'];
/** where its middle is, how far out its wall, how high that begins and ends, and how high the dome's top is (m) */
const BARN = { x: 5, z: -5.5, r: 7.6, low: 0.5, high: 5.7, top: 12.2 };
/** the great doors in the front */
const DOORS = { w: 4.2, h: 3.9 };
/** the windpump: how high its wheel is, and how large */
const PUMP = { x: -9.8, z: -11, h: 10.6, r: 1.75 };
const TROUGH = { x: -8.6, z: -6.2, r: 1.5 };

export function roundBarn({ k, g, art, round, ground, base, glow, rand, turns }: Yard) {
  const [boards, shingles] = [round('planks'), round('asphalt')];
  const { x, z, r, low, high, top } = BARN;
  within([k, g, art, boards, shingles], x, base(x, z, r * 1.6), z, 0, () => {
    // ---- the wall: stone at its foot, then boards that stand upright, between white rings
    drum(k, STONE, (r + 0.25) * 2, 4 + low, { y: -4 }, (r + 0.25) * 2, 36);
    boards.add(upright(turned([[r, low], [r, high]], 44)), RED);
    for (const [y, h, out] of [[low, 0.26, 0.08], [high - 0.42, 0.42, 0.1]]) boards.add(turned([[r + out, y], [r + out, y + h]], 44), WHITE);
    // ---- the dome, and the light on top of it
    shingles.add(turned([[r - 0.1, high - 0.02], [r + 0.72, high - 0.26]], 44), shade(SHINGLE, 0.5));
    shingles.add(turned([[r + 0.75, high - 0.28], [r + 0.42, high + 0.62], [r - 0.42, high + 2.2], [r - 1.75, high + 3.8], [r - 3.5, high + 5.2], [r - 5.3, high + 6.1], [1.3, top]], 44, true), SHINGLE);
    drum(k, WHITE, 2.7, 1.9, { y: top - 0.35 }, 2.7, 10, 'planks');
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      onWall(k, g, Math.sin(a) * 1.29, top + 0.7, Math.cos(a) * 1.29, a, () => pane(k, g, 0.62, 0.95, { window: glow, trim: RED }));
    }
    shingles.add(turned([[1.8, top + 1.5], [1.42, top + 1.95], [0.7, top + 2.6], [0.24, top + 3.3], [0, top + 3.5]], 20, true), SHINGLE);
    // a rooster, to say where the wind is
    k.push(0, top + 3.4, 0, 0.5);
    k.add(BOX, IRON, { sx: 0.07, sy: 1.3, sz: 0.07 });
    k.add(SLAB, IRON, { y: 0.55, sx: 1.2, sy: 0.06, sz: 0.06 });
    k.add(BLOB, '#c79a3a', { y: 1.5, sx: 0.62, sy: 0.42, sz: 0.12 });
    k.add(BLOB, '#c79a3a', { x: 0.3, y: 1.8, sx: 0.22, sy: 0.32, sz: 0.1 });
    k.add(ROCK, '#c79a3a', { x: -0.38, y: 1.72, sx: 0.36, sy: 0.6, sz: 0.08 });
    k.pop();

    // ---- windows all the way round, but for the doors and what's painted beside them
    const about = 15;
    for (let i = 2; i < about - 1; i++) {
      const a = (i / about) * Math.PI * 2;
      onWall(k, g, Math.sin(a) * r, 2.75, Math.cos(a) * r, a, () => pane(k, g, 0.95, 1.15, { window: glow, trim: WHITE }));
    }
    for (const [a, what] of [[-0.62, 'star'], [0.62, 'rose']] as const)
      within([k, art], Math.sin(a) * (r - 0.06), 2.9, Math.cos(a) * (r - 0.06), a, () => {
        k.add(SLAB, WHITE, { z: 0.06, sx: 2.3, sy: 2.3, sz: 0.24 });
        art.add(hollowBoard(what, 2.1, 2.1), '#ffffff', { z: 0.19 });
      });

    // ---- the doors, each with a cross on it, up a ramp of earth and stone
    k.add(BOX, WHITE, { y: low - 0.1, z: r - 0.12, sx: DOORS.w + 0.5, sy: DOORS.h + 0.35, sz: 0.6 });
    for (const e of [-1, 1]) {
      const [mid, wide] = [(e * DOORS.w) / 4, DOORS.w / 2 - 0.1];
      block(k, shade(RED, 0.86), wide, DOORS.h, 0.1, { x: mid, y: low, z: r + 0.2 }, 'planks');
      for (const y of [0.09, DOORS.h / 2, DOORS.h - 0.09]) k.add(SLAB, WHITE, { x: mid, y: low + y, z: r + 0.28, sx: wide, sy: 0.18, sz: 0.08 });
      for (const s of [-1, 1]) k.add(SLAB, WHITE, { x: mid + s * (wide / 2 - 0.09), y: low + DOORS.h / 2, z: r + 0.28, sx: 0.18, sy: DOORS.h, sz: 0.08 });
      for (const [a, b] of [[0.18, DOORS.h / 2 - 0.09], [DOORS.h / 2 + 0.09, DOORS.h - 0.18]]) k.tube(BOX, WHITE, V(mid - e * (wide / 2 - 0.18), low + a, r + 0.27), V(mid + e * (wide / 2 - 0.18), low + b, r + 0.27), 0.13);
    }
    k.push(0, low + 0.02, r + 0.1, 0, 0.17);
    block(k, shade(STONE, 0.9), DOORS.w + 0.7, 1.6, 3.6, { y: -1.6, z: 1.8 });
    k.pop();
    art.add(hollowBoard('barn', 4.1, 0.56), '#ffffff', { y: low + DOORS.h + 0.62, z: r + 0.24 });
    k.add(SLAB, WHITE, { y: low + DOORS.h + 0.62, z: r + 0.1, sx: 4.3, sy: 0.7, sz: 0.24 });

    // ---- the loft over them, open for the hay, and a bale on its way up
    within([k], 0, high + 0.25, r - 1.7, Math.PI / 2, () => {
      const [long, wide, up] = [3.4, 2.7, 1.8];
      block(k, RED, long, up, wide, {}, 'planks');
      gable(k, { of: 'asphalt', color: SHINGLE }, { w: long, d: wide, h: 1.3, y: up, over: 0.5, eaves: 0.35, trim: WHITE, wall: RED });
    });
    k.push(0, high + 0.25, r + 0.02);
    k.add(BOX, WHITE, { y: 0.12, sx: 1.9, sy: 1.75, sz: 0.1 });
    k.add(BOX, '#2f2320', { y: 0.22, z: 0.02, sx: 1.6, sy: 1.55, sz: 0.1 });
    k.add(BLOB, HAY, { y: 0.55, z: 0.1, sx: 1.5, sy: 0.9, sz: 0.5 });
    k.add(BOX, WOOD, { y: 2.4, z: 0.9, sx: 0.16, sy: 0.18, sz: 1.5 });
    k.add(BOX, '#c9b78f', { y: 0.72, z: 1.45, sx: 0.04, sy: 1.7, sz: 0.04 });
    k.add(CYL12, HAY, { x: 0.5, y: 0.16, z: 1.45, rz: Math.PI / 2, sx: 1.1, sy: 1, sz: 1.1 });
    k.pop();
  });
  // milk cans by the doors
  for (const [cx, cz] of [[1.6, 3.1], [2.15, 3.5], [1.2, 3.7]]) {
    k.push(cx, ground(cx, cz), cz);
    k.add(turned([[0.24, -0.1], [0.25, 0.55], [0.14, 0.74], [0.17, 0.86]], 12), '#c3cacd');
    k.add(CYL8, '#aeb6ba', { y: 0.85, sx: 0.38, sy: 0.06, sz: 0.38 });
    k.pop();
  }

  // ---- the paddock, with a gate toward the barn
  fence(k, line(ground, 2.5, [-4.4, -2.6], [-6.6, -9.4], [-13.4, -11.4], [-17.6, -5], [-16.4, 7.2], [-7.4, 11.6], [-3.2, 7.4], [-3.6, 2.6]));
  fence(k, line(ground, 2.4, [-3.6, 2.6], [-6, 1.5]));
  const herd = [
    { x: -13.6, z: 5.2, ry: 0.7, s: 1.02, graze: false },
    { x: -9, z: 6.6, ry: -1.1, s: 1, graze: true },
    { x: -13.9, z: -3, ry: 2.2, s: 1, graze: true },
    { x: -11.4, z: 3.4, ry: 1.2, s: 0.62, graze: false },
    { x: -7.4, z: 3.9, ry: -0.3, s: 0.6, graze: false },
    { x: -10.4, z: -4.2, ry: 2.6, s: 0.98, graze: false },
  ];
  herd.forEach(({ x: cx, z: cz, ry, ...how }, i) => {
    k.push(cx, ground(cx, cz), cz, ry);
    cow(k, { ...how, coat: i % 3 === 2 ? '#a8643c' : '#f4efe6', dark: i % 3 === 2 ? '#8f4f2e' : '#2b2a2c', patched: i % 3 !== 2 }, rand);
    k.pop();
  });

  // ---- the trough, and the windpump that fills it
  k.push(TROUGH.x, base(TROUGH.x, TROUGH.z, 2.6), TROUGH.z);
  k.add(turned([[TROUGH.r, -0.2], [TROUGH.r, 0.72], [TROUGH.r - 0.1, 0.72], [TROUGH.r - 0.1, 0.5]], 20), '#aeb8bb');
  k.add(cyl(20), '#6f9fb0', { y: 0.5, sx: TROUGH.r * 2 - 0.2, sy: 0.08, sz: TROUGH.r * 2 - 0.2 });
  k.pop();
  const y = base(PUMP.x, PUMP.z, 2.4);
  within([k, art], PUMP.x, y, PUMP.z, 0.12, () => {
    const leg = (a: number, b: number, up: number) => V(a, up, b).multiply(V(1.25 - (up / PUMP.h) * 1.05, 1, 1.25 - (up / PUMP.h) * 1.05));
    const feet = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const floors = [0.1, 2.4, 4.5, 6.4, 8.1, PUMP.h - 0.5];
    feet.forEach(([a, b], i) => {
      const [c, d] = feet[(i + 1) % 4];
      k.tube(BOX, '#b9c2c5', leg(a, b, -0.4), leg(a, b, PUMP.h - 0.2), 0.12);
      floors.forEach((up, j) => {
        if (!j) return;
        k.tube(BOX, '#aab4b8', leg(a, b, up), leg(c, d, up), 0.07);
        k.tube(BOX, '#aab4b8', leg(a, b, floors[j - 1]), leg(c, d, up), 0.045);
      });
    });
    rungs(k, V(0, 0.3, 1.24), V(0, PUMP.h - 1.2, 0.36), V(0.42, 0, 0), '#8f9a9e');
    k.add(SLAB, WOOD, { y: PUMP.h - 1, sx: 1.5, sy: 0.08, sz: 1.5 });
    k.tube(CYL8, '#8f9a9e', V(0, 0, 0), V(0, PUMP.h, 0), 0.08);
    // what the wheel is on, and the vane that turns it into the wind
    k.add(BOX, '#8f3a2c', { y: PUMP.h - 0.2, z: 0.1, sx: 0.36, sy: 0.5, sz: 0.9 });
    k.add(SLAB, '#aab4b8', { y: PUMP.h + 0.05, z: -1.2, sx: 0.07, sy: 0.07, sz: 2.2 });
    for (const e of [-1, 1]) art.add(hollowBoard('vane', 2.2, 0.8), '#ffffff', { x: e * 0.03, y: PUMP.h + 0.08, z: -2.9, ry: (e * Math.PI) / 2 });
    // the pipe to the trough
    k.tube(CYL8, '#8f9a9e', V(0, 0.55, 0), V(1.1, 0.85, 3.6), 0.09);
  });
  const wheel = new Kit();
  const blade = new THREE.BoxGeometry(0.2 * PUMP.r, 0.62 * PUMP.r, 0.02).translate(0, 0.67 * PUMP.r, 0).rotateY(0.55);
  for (let i = 0; i < 18; i++) wheel.add(blade, i % 6 ? '#d5dcde' : '#b9483a', { rz: (i / 18) * Math.PI * 2 });
  for (const at of [0.42, 0.93]) wheel.add(new THREE.TorusGeometry(at * PUMP.r, 0.022, 3, 24), '#9aa5a9', { z: -0.05 });
  for (let i = 0; i < 6; i++) wheel.add(BOX, '#9aa5a9', { z: -0.06, rz: (i / 6) * Math.PI * 2, sx: 0.045, sy: 0.95 * PUMP.r, sz: 0.03 });
  wheel.add(CYL12, '#8f3a2c', { z: -0.12, rx: Math.PI / 2, sx: 0.3, sy: 0.24, sz: 0.3 });
  turns(wheel, PUMP.x + Math.sin(0.12) * 0.72, y + PUMP.h + 0.05, PUMP.z + Math.cos(0.12) * 0.72, 0.12, -1.7);
}

/** where it's worn bare: before the doors, and round the trough */
export const BARN_WORN = {
  rounds: [[BARN.x, 6.4, 3], [TROUGH.x, TROUGH.z, 2.9], [-5.2, 3.6, 1.8]],
  ways: [[BARN.x, 3, BARN.x, 6.4, 2.2], [BARN.x, 6.4, -5.2, 3.6, 1.1], [-5.2, 3.6, TROUGH.x, TROUGH.z, 0.9]],
} as const;

/** the farmer at the doors, and two who came to see the calves */
export const BARN_FOLK: Local[] = [
  { x: 2.9, z: 6.6, ry: -0.2, does: 'cheer', wears: 'farmer', shirt: '#4f7fa8' },
  { x: -2.3, z: 5.2, ry: -1.6, wears: 'picker', shirt: '#c8a53d' },
  { x: -2.1, z: 4.1, ry: -1.5, size: 0.62 },
  { x: 8.2, z: 5.4, to: [3.6, 8.6], size: 0.62 },
];
