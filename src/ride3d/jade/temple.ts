/** The way up to the temple under rows of red gates, and at the top its halls, its pagoda, its bell and its monks. */
import * as THREE from 'three/webgpu';
import { JADE_AT } from '../../game/jadeLoop';
import { routeAt } from '../../game/routes';
import type { Person } from '../folk';
import { BLOB, BOX, cyl, CYL12, CYL8, Kit, pick, rng, shade, SLAB } from '../kit';
import { boulder } from '../rocks';
import { block, face, fitted } from '../walls';
import { smoke } from './gardens';
import { cherry, DARK_WOOD, eaves, gardenPine, gardenWall, GOLD, hall, JADE_TILES, pagoda, RED, STONE, stoneLantern, TILES, torii } from './parts';
import { kits, yard, type JadeStage, type Move } from './stage';

const MAPLE = ['#cf4a32', '#dd6a34', '#b93a2c'];
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** the gates over the road, from here to here, this far apart (m) */
const GATES = [
  [JADE_AT.foot + 40, JADE_AT.foot + 190, 10],
  [JADE_AT.top - 170, JADE_AT.top - 40, 13],
];

/** Red gates over the road, one after another: you ride up through them. */
export function buildGates(stage: JadeStage) {
  const { route } = stage.o;
  const at: THREE.Matrix4[] = [];
  const m = new THREE.Matrix4();
  for (const [from, to, step] of GATES)
    for (let d = from; d <= to; d += step) {
      const p = routeAt(route, d);
      at.push(m.clone().makeRotationY(Math.atan2(p.dx, p.dz)).setPosition(p.x, p.y, p.z));
    }
  const k = new Kit();
  torii(k, 11, 7.6, { feet: 1.6 });
  stage.many(k, at, { mat: stage.solid });
}

export function buildTemple(stage: JadeStage): Move {
  const { dusk } = stage.o;
  const at = yard(stage, 'temple');
  const rand = rng(1501);
  const [w, d] = [at.along, at.deep];

  const ground = kits(stage);
  ground.in(at, at.ry, () => {
    const { k, g } = ground;
    const pave = (color: string, x: number, z: number, sx: number, sz: number, up: number) => face(k, { of: 'flags', color }, fitted(new THREE.PlaneGeometry(sx, sz).rotateX(-Math.PI / 2).translate(x, 0, z)), { y: up });
    // from the gate to the great hall, with a round burner for incense in the middle
    pave('#b7b0a2', 0, 12, 9, 56, 0.06);
    pave('#b7b0a2', 0, 4, 78, 7, 0.05);
    block(k, STONE, 3.4, 0.7, 3.4, { y: -0.1, z: 8 });
    k.add(cyl(12, 0.42), '#8a6f3c', { y: 0.6, z: 8, sx: 2, sy: 1, sz: 2 });
    k.add(cyl(12), GOLD, { y: 1.55, z: 8, sx: 2.1, sy: 0.14, sz: 2.1 });
    for (let i = 0; i < 9; i++) k.add(BOX, '#b8382c', { x: Math.cos(i * 2.4) * 0.6, y: 1.6, z: 8 + Math.sin(i * 2.4) * 0.6, sx: 0.05, sy: 0.55, sz: 0.05 });
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) stoneLantern(k, g, dusk, { x: s * 6, z: 32 - i * 6.6, size: 1.35 });
    // raked gravel with rocks in it, to look at
    const [gx, gz] = [35, 20];
    k.add(BOX, '#8f887a', { x: gx, y: -0.2, z: gz, sx: 27, sy: 0.42, sz: 17 });
    k.add(BOX, '#e6dfcd', { x: gx, y: -0.2, z: gz, sx: 26, sy: 0.46, sz: 16 });
    for (let i = 0; i < 17; i++) k.add(BOX, '#d3cab4', { x: gx, y: 0.2, z: gz - 7.4 + i * 0.92, sx: 25.6, sy: 0.075, sz: 0.2 });
    for (const [x, z, s] of [[-7, -2, 1.7], [-5.2, -1, 1], [2, 3, 1.4], [8, -3, 2], [9.8, -1.6, 0.9]]) {
      for (let r = 0; r < 3; r++) k.add(RING, '#d3cab4', { x: gx + x, y: 0.27, z: gz + z, sx: s * (1.7 + r * 0.55), sy: 0.6, sz: s * (1.5 + r * 0.55) });
      boulder(k, pick(rand, ['#8f8a80', '#7f7b74']), { x: gx + x, y: 0.35, z: gz + z, ry: x, sx: s, sy: s * 1.2, sz: s * 0.8 }, 0.35);
    }
  });
  ground.done();

  const halls = kits(stage);
  halls.in(at.at(0, -d + 17), at.ry, () => {
    // the great hall: two roofs, one over the other
    const { k, g } = halls;
    hall(k, g, { w: 32, d: 17, h: 4.6, rise: 3, over: 2.4, base: 1.6, roof: JADE_TILES, bays: 7, screens: 'all', dusk });
    k.add(BOX, '#f3ecdc', { y: 8.2, sx: 20, sy: 3.4, sz: 9.4 });
    for (let i = 0; i <= 6; i++) for (const s of [-1, 1]) k.add(CYL8, RED, { x: -10 + (i * 20) / 6, y: 8, z: s * 4.75, sx: 0.34, sy: 3.6, sz: 0.34 });
    eaves(k, JADE_TILES, { w: 25.5, d: 14.6, top: [14, 0], h: 5.2, y: 11.4 });
    k.add(SLAB, '#26221f', { y: 5.7, z: 9.1, sx: 3.6, sy: 1.1, sz: 0.14 });
    for (let i = 0; i < 4; i++) k.add(SLAB, GOLD, { x: -1.2 + i * 0.8, y: 5.7, z: 9.2, rz: i % 2 ? 0.2 : -0.15, sx: 0.42, sy: 0.55, sz: 0.06 });
  });
  halls.in(at.at(-41, -d + 20), at.ry, () => hall(halls.k, halls.g, { w: 17, d: 10, h: 3.6, base: 0.8, roof: JADE_TILES, bays: 5, dusk }));
  halls.done();

  const tower = kits(stage);
  tower.in(at.at(39, -d + 19), at.ry, () => pagoda(tower.k, tower.g, { w: 11, stories: 5, roof: JADE_TILES, dusk }));
  tower.done();

  const front = kits(stage);
  front.in(at, at.ry, () => {
    const { k } = front;
    // the gate, with a room over it, and the wall either side
    k.push(0, 0, d - 6);
    for (const x of [-6, -2.6, 2.6, 6]) for (const z of [-2.2, 2.2]) k.add(CYL12, RED, { x, y: -0.3, z, sx: 0.62, sy: 5.2, sz: 0.62 });
    for (const s of [-1, 1]) k.add(BOX, '#f3ecdc', { x: s * 4.3, y: 0, sx: 3, sy: 4.8, sz: 3.6 });
    k.add(SLAB, RED, { y: 4.7, sx: 13, sy: 0.5, sz: 5 });
    eaves(k, JADE_TILES, { w: 17, d: 9, top: [11.5, 4.4], h: 1.5, y: 5 });
    k.add(BOX, '#f3ecdc', { y: 6.2, sx: 10.4, sy: 2.6, sz: 3.6 });
    for (let i = 0; i <= 5; i++) for (const s of [-1, 1]) k.add(CYL8, RED, { x: -5.2 + i * 2.08, y: 6.2, z: s * 1.85, sx: 0.28, sy: 2.6, sz: 0.28 });
    eaves(k, JADE_TILES, { w: 15.5, d: 8, top: [8.6, 0], h: 3.2, y: 8.7 });
    k.pop();
    for (const s of [-1, 1]) gardenWall(k, v(s * 6.6, 0, d - 6), v(s * (w - 2), 0, d - 6), 2.7, { roof: JADE_TILES });
    // steps down toward the road
    for (let i = 0; i < 9; i++) block(k, i % 2 ? '#b1ab9f' : '#a39d92', 9 + i * 0.35, 2, 0.95, { y: -2.05 - i * 0.24, z: d - 2.4 + i * 0.9 });

    // the bell under its roof, with the beam to strike it
    k.push(-36, 0, 20);
    block(k, STONE, 7.6, 1.5, 7.6, { y: -0.4 });
    for (const x of [-2.6, 2.6]) for (const z of [-2.6, 2.6]) k.tube(CYL12, DARK_WOOD, v(x * 1.1, 1, z * 1.1), v(x * 0.92, 5.2, z * 0.92), 0.46);
    k.add(SLAB, DARK_WOOD, { y: 4.9, sx: 5.4, sy: 0.4, sz: 0.4 });
    k.add(SLAB, DARK_WOOD, { y: 4.9, sx: 0.4, sy: 0.4, sz: 5.4 });
    k.add(cyl(12, 0.42), '#5f7f6d', { y: 2.2, sx: 1.9, sy: 2.1, sz: 1.9 });
    k.add(BLOB, '#5f7f6d', { y: 4.3, sx: 1.58, sy: 0.7, sz: 1.58 });
    for (const y of [2.3, 3, 3.7]) k.add(CYL12, '#4c6a5a', { y, sx: 1.94 - (y - 2.2) * 0.14, sy: 0.09, sz: 1.94 - (y - 2.2) * 0.14 });
    k.add(CYL8, '#8a6a4a', { y: 2.9, z: 1.2, rx: Math.PI / 2, sx: 0.32, sy: 2.6, sz: 0.32 });
    for (const z of [1.7, 3.2]) k.add(SLAB, '#3a2f2a', { y: 3.95, z, sx: 0.05, sy: 1.9, sz: 0.05 });
    eaves(k, JADE_TILES, { w: 9.4, d: 9.4, top: [2.2, 0], h: 2.9, y: 5.2 });
    k.pop();
    for (const [x, z, s] of [[-22, 27, 7], [22, 28, 6.4], [-51, 6, 7.6], [52, 26, 6.6], [-14, -4, 5.4], [18, -3, 6]]) cherry(k, rand, x, 0, z, s, MAPLE);
    for (const [x, z, s] of [[-25, 4, 5], [55, -6, 7], [21, 11, 4.4], [-54, 28, 6]]) gardenPine(k, rand, x, 0, z, s);
  });
  front.done();

  // monks: a line of them walking, rows of them sitting still, one at the bell and one with a broom
  const people: Person[] = [];
  const [a, b] = [at.at(-31, 4.4, 0.06), at.at(31, 4.4, 0.06)];
  for (let i = 0; i < 8; i++) people.push({ ...a, ry: 0, to: b, speed: 0.75, phase: i * 1.9, wears: 'bonze', shirt: '#d98a2b' });
  const cushions = kits(stage);
  cushions.in(at, at.ry, () => {
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 6; i++) {
        const [x, z] = [-24.5 + i * 2.1, 12 + row * 2.3];
        cushions.k.add(CYL12, '#8a3b34', { x, y: 0, z, sx: 1.15, sy: 0.16, sz: 1.15 });
        people.push({ ...at.at(x, z, 0.18), ry: at.turn(Math.PI), pose: 'sit', wears: 'bonze', shirt: '#d98a2b' });
      }
    // the one who leads them has a drum shaped like a fish's head, and a bigger cushion
    cushions.k.add(CYL12, '#c9a13a', { x: -19.2, y: 0, z: 7.6, sx: 1.4, sy: 0.26, sz: 1.4 });
    cushions.k.add(BLOB, '#a8432c', { x: -18, y: 0.35, z: 8.2, sx: 0.7, sy: 0.55, sz: 0.6 });
  });
  cushions.done({ x: at.x, z: at.z, m: 500 });
  people.push({ ...at.at(-19.2, 7.6, 0.28), ry: at.turn(0), pose: 'sit', wears: 'bonze', shirt: '#b8501f' });
  people.push({ ...at.at(-35.2, 24.3, 1.1), ry: at.turn(Math.PI), does: 'cheer', wears: 'bonze', shirt: '#d98a2b' });
  people.push({ ...at.at(9, 22), ry: at.turn(1), to: at.at(13, 30), speed: 0.5, wears: 'bonze', shirt: '#d98a2b' });
  for (let i = 0; i < 5; i++) people.push({ ...at.at(-3 + i * 1.5, 12.5 + (i % 2)), ry: at.turn(Math.PI), wears: i % 2 ? 'kimono' : undefined });
  for (const s of [-1, 1]) people.push({ ...at.at(s * 7.9, d + 1.5, -0.6), ry: at.turn(0), wears: 'bonze', shirt: '#d98a2b' });
  stage.people(people, 1502);

  buildLookout(stage);
  buildShrine(stage);
  return smoke(stage, at.at(0, 8, 2.1));
}
const RING = new THREE.TorusGeometry(0.5, 0.035, 4, 18).rotateX(Math.PI / 2);

/** A pavilion across the road, for the view back over the bamboo. */
function buildLookout(stage: JadeStage) {
  const { dusk } = stage.o;
  const at = yard(stage, 'lookout');
  const rand = rng(1511);
  const set = kits(stage);
  set.in(at, at.ry, () => {
    const { k, g } = set;
    k.push(0, 0, -2);
    block(k, STONE, 8.6, 1.1, 8.6, { y: -0.6 });
    k.add(BOX, shade(STONE, 1.1), { y: -0.6, z: 4.55, sx: 3, sy: 0.85, sz: 0.5 });
    for (const x of [-3.2, 3.2]) for (const z of [-3.2, 3.2]) k.add(CYL12, RED, { x, y: 0.5, z, sx: 0.4, sy: 3.7, sz: 0.4 });
    for (const s of [-1, 1]) {
      k.add(BOX, '#8a5f42', { x: s * 3, y: 0.95, sx: 0.6, sy: 0.1, sz: 5.6 });
      k.add(SLAB, RED, { x: s * 3.3, y: 1.6, sx: 0.1, sy: 0.1, sz: 6.2 });
    }
    k.add(SLAB, RED, { y: 4.1, z: 3.2, sx: 6.6, sy: 0.3, sz: 0.24 });
    k.add(SLAB, RED, { y: 4.1, z: -3.2, sx: 6.6, sy: 0.3, sz: 0.24 });
    eaves(k, TILES, { w: 10.4, d: 10.4, top: [0.5, 0.5], h: 3, y: 4.2 });
    k.add(BLOB, GOLD, { y: 7.4, sx: 0.6, sy: 0.8, sz: 0.6 });
    k.pop();
    for (const x of [-12, -7.5, 7.5, 12]) stoneLantern(k, g, dusk, { x, z: 5, size: 1.25 });
    cherry(k, rand, -20, 0, -2, 6.4, MAPLE);
    gardenPine(k, rand, 19, 0, -3, 6);
    cherry(k, rand, 27, 0, 3, 5.6, MAPLE);
  });
  set.done();
  stage.people([
    { ...at.at(-2.9, -2.5, 1.02), ry: at.turn(Math.PI / 2), pose: 'sit', wears: 'bonze', shirt: '#d98a2b' },
    { ...at.at(2.9, -1, 1.02), ry: at.turn(-Math.PI / 2), pose: 'sit', wears: 'kimono' },
    { ...at.at(0.5, 5.5), ry: at.turn(0), does: 'cheer' },
    { ...at.at(-2, 6), ry: at.turn(0.2), does: 'cheer', wears: 'kimono' },
  ], 1512);
}

/** A small pagoda in the woods halfway up, among stone lanterns. */
function buildShrine(stage: JadeStage) {
  const { dusk } = stage.o;
  const at = yard(stage, 'shrine');
  const rand = rng(1521);
  const set = kits(stage);
  set.in(at, at.ry, () => {
    const { k, g } = set;
    for (const kit of new Set([k, g])) kit.push(0, 0, -3);
    pagoda(k, g, { w: 5.6, stories: 3, dusk });
    for (let i = 0; i < 2; i++) k.add(BOX, shade(STONE, 1.1), { y: -0.6, z: 4.2 + i * 0.42, sx: 2.4, sy: 1.13 - i * 0.27, sz: 0.44 });
    for (const kit of new Set([k, g])) kit.pop();
    for (const s of [-1, 1]) for (const z of [3, 7]) stoneLantern(k, g, dusk, { x: s * 3, z, size: 1.2 });
    for (let i = 0; i < 9; i++) boulder(k, pick(rand, ['#8f8a80', '#a19a8c']), { x: -9 + rand() * 18, y: 0.1, z: -9 + rand() * 6, ry: i, sx: 1.3, sy: 0.9, sz: 1.1 }, 0.5);
    cherry(k, rand, -8, 0, 4, 5.6, MAPLE);
  });
  set.done();
  stage.people([{ ...at.at(0, 5), ry: at.turn(Math.PI), wears: 'bonze', shirt: '#d98a2b' }, { ...at.at(1.4, 5.6), ry: at.turn(Math.PI), wears: 'kimono' }], 1522);
}
