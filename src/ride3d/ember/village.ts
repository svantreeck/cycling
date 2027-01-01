/** The ski village at the top of Emberpeak: a lodge with a terrace, timber chalets, a tree with lights on, and people out in the snow. */
import * as THREE from 'three/webgpu';
import { EMBER_AT } from '../../game/emberLoop';
import { routeAt } from '../../game/routes';
import { parasol } from '../camp';
import { hemOf } from '../crowns';
import { FIR } from '../garden';
import { Houses } from '../lake/houses';
import { BLOB, BOX, CONE8, CYL12, CYL8, Kit, pick, PRISM, rng, ROCK, WHEEL, type Col, type Xf } from '../kit';
import { LOG_FIRE } from '../fire';
import { LAMPPOST, LANTERN } from '../lights';
import { door, pane } from '../openings';
import { write } from '../signs';
import { CAMPFIRE, CHIMNEY } from '../smoke';
import { DIP_FULL_M } from '../terrain';
import type { Person } from '../folk';
import { forSnow } from '../holidayClothes';
import { block, face, fitted } from '../walls';
import { facing, plate, putBoards } from './boards';
import { DECK, lodgeFront } from './lodge';
import type { EmberStage } from './stage';

const TIMBERS = ['#8a5a3a', '#7a4d32', '#9a6a45', '#6d4630'];
const STONE = ['#a39c92', '#948d84', '#b1aaa0'];
const SHUTTERS = ['#b8452a', '#2f6b52', '#33588a', '#e8dcc0'];
const EAVES = '#4d3527';
const LIT = '#ffcf7a';
const PANE = '#4a5a70';
const FLOOR_M = 3.2;
/** the tree with lights on it */
const TREE_M = 13.4;
/** paler than the snow on the ground, as it's fresh */
const FRESH = '#eef4ff';
/** a gable roof's snow, so long, high and wide */
const snowRoof = (k: Kit, size: [number, number, number], xf: Xf) => face(k, { of: 'snow', color: FRESH }, fitted(PRISM.clone().scale(...size)), xf);

export interface Chalet {
  /** along its front, and back from it (m) */
  wide: number;
  deep: number;
  floors: number;
  /** which of its long sides has windows: 1 the one at +x, -1 the other */
  sides?: (1 | -1)[];
  /** a fire is lit in it */
  warm?: boolean;
}

const colsFor = (wide: number) => Math.max(2, Math.round(wide / 3.6));
/** how far along its front a chalet's door is */
export const doorX = (wide: number) => -(colsFor(wide) - 1) * (wide / colsFor(wide)) * 0.5;

/** A timber chalet on a stone ground floor, its gable to the front (+z), with a balcony and deep snow on the roof. */
export function chalet(h: Houses, rand: () => number, dusk: boolean, { wide, deep, floors, sides = [1, -1], warm = false }: Chalet) {
  const { solid, lit, fine } = h;
  const wood = pick(rand, TIMBERS);
  const high = floors * FLOOR_M;
  block(solid, pick(rand, STONE), wide, 3 + FLOOR_M, deep, { y: -3, z: -deep / 2 });
  if (floors > 1) block(solid, wood, wide + 0.3, high - FLOOR_M, deep + 0.3, { y: FLOOR_M, z: -deep / 2 }, 'planks');
  const roof = wide * 0.36;
  solid.add(PRISM, wood, { y: high, z: -deep / 2, ry: Math.PI / 2, sx: deep + 0.2, sy: roof, sz: wide + 0.3 });
  const gable = (color: Col, up: number, z: number, [long, tall, across]: [number, number, number]) =>
    face(solid, { of: 'planks', color }, fitted(PRISM.clone().scale(long, tall, across).rotateY(Math.PI / 2), high + up), { y: high + up, z });
  gable(EAVES, 0.12, -deep / 2 + 0.3, [deep + 2.4, roof * 1.16, wide + 3]);
  snowRoof(solid, [deep + 2.2, roof * 1.16, wide + 2.7], { y: high + 0.62, z: -deep / 2 + 0.3, ry: Math.PI / 2 });
  // a hollow in the front of the roof shows the gable: boards over the eaves instead of a solid end
  gable(wood, 0.1, 0.32, [2.55, roof * 1.02, wide + 1.2]);
  const [cx, cz] = [wide * 0.24, -deep * 0.68];
  block(solid, pick(rand, STONE), 1.1, roof + 1.6, 1.1, { x: cx, y: high + 0.6, z: cz });
  solid.add(BOX, FRESH, { x: cx, y: high + roof + 2.2, z: cz, sx: 1.3, sy: 0.3, sz: 1.3 });
  if (warm) solid.smokes(cx, high + roof + 2.4, cz, CHIMNEY);

  const cols = colsFor(wide);
  const shutter = pick(rand, SHUTTERS);
  for (let floor = 0; floor < floors; floor++)
    for (let c = 0; c < cols; c++) {
      if (!floor && c === 0) continue;
      const x = (c - (cols - 1) / 2) * (wide / cols);
      const y = 1 + floor * FLOOR_M;
      const front = floor ? 0.18 : 0.03;
      const on = rand() < (dusk ? 0.75 : 0.25);
      h.push(x, y + 0.7, front, 0);
      pane(fine, on ? lit : fine, 1.1, 1.4, { window: on ? LIT : PANE, trim: '#d9c39a', shutters: shutter });
      h.pop();
    }
  h.push(0, high + roof * 0.25 + 0.55, 1.6, 0);
  pane(fine, dusk || rand() < 0.4 ? lit : fine, 1.2, 1.1, { window: dusk ? LIT : PANE, trim: '#d9c39a' });
  h.pop();
  fine.push(doorX(wide), 0.05, 0);
  door(fine, 1.1, 2.2, shutter, STONE[1], '#d9c39a');
  fine.pop();
  // and down its sides, with luck of their own, so that nothing else changes
  const at = solid.point(0, 0, 0);
  const own = rng(Math.abs(Math.round(at.x * 17 + at.z * 31)));
  const rows = Math.max(2, Math.round(deep / 4.4));
  for (const s of sides)
    for (let floor = 0; floor < floors; floor++)
      for (let c = 0; c < rows; c++) {
        const on = own() < (dusk ? 0.55 : 0.15);
        h.push(s * (wide / 2 + (floor ? 0.18 : 0.03)), 1.7 + floor * FLOOR_M, ((c + 0.5) / rows - 1) * deep, (s * Math.PI) / 2);
        // small ones in the stone downstairs
        pane(fine, on ? lit : fine, floor ? 1.1 : 0.9, floor ? 1.4 : 1, { window: on ? LIT : PANE, trim: '#d9c39a', ...(floor ? { shutters: shutter } : { head: 'lintel' }) });
        h.pop();
      }
  if (floors > 1) {
    solid.add(BOX, EAVES, { y: FLOOR_M - 0.1, z: 0.9, sx: wide + 0.2, sy: 0.2, sz: 1.7 });
    block(solid, wood, wide + 0.2, 0.85, 0.12, { y: FLOOR_M + 0.1, z: 1.68 }, 'planks');
    fine.add(BOX, FRESH, { y: FLOOR_M + 0.95, z: 1.68, sx: wide + 0.2, sy: 0.14, sz: 0.24 });
    for (let x = -wide / 2 + 0.6; x < wide / 2; x += 1.4) fine.add(BLOB, pick(rand, ['#d9483b', '#3f7a44', '#3f7a44']), { x, y: FLOOR_M + 0.7, z: 1.85, sx: 0.7, sy: 0.5, sz: 0.4 });
  }
}

/** skis standing in a rack, `n` pairs along x */
function rack(k: Kit, rand: () => number, n: number) {
  k.add(BOX, EAVES, { y: 0.95, sx: n * 0.42 + 0.4, sy: 0.12, sz: 0.12 });
  for (const s of [-1, 1]) k.add(BOX, EAVES, { x: s * (n * 0.21 + 0.1), y: -0.3, sx: 0.12, sy: 1.3, sz: 0.5 });
  for (let i = 0; i < n; i++) {
    const [x, c] = [(i - (n - 1) / 2) * 0.42, pick(rand, ['#e8483f', '#2f7fd0', '#f2b632', '#3f9d5b', '#e87aa4', '#f6f1e4'])];
    for (const s of [-0.07, 0.07]) k.add(BOX, c, { x: x + s, y: 0, z: 0.16, rx: -0.12, sx: 0.1, sy: 1.75, sz: 0.04 });
  }
}

function snowman(k: Kit) {
  for (const [y, s] of [[0.4, 1.1], [1.15, 0.82], [1.72, 0.56]]) k.add(BLOB, '#ffffff', { y, sx: s, sy: s, sz: s });
  k.add(CONE8, '#f08a3c', { y: 1.72, z: 0.25, rx: Math.PI / 2, sx: 0.12, sy: 0.42, sz: 0.12 });
  for (const x of [-0.1, 0.1]) k.add(ROCK, '#1c1a22', { x, y: 1.84, z: 0.24, sx: 0.08, sy: 0.08, sz: 0.08 });
  for (const y of [1, 1.2, 1.4]) k.add(ROCK, '#1c1a22', { y, z: 0.4, sx: 0.09, sy: 0.09, sz: 0.09 });
  k.add(CYL12, '#c8452e', { y: 1.42, sx: 0.66, sy: 0.14, sz: 0.66 });
  k.add(CYL12, '#1c1a22', { y: 1.96, sx: 0.66, sy: 0.05, sz: 0.66 });
  k.add(CYL12, '#1c1a22', { y: 1.98, sx: 0.42, sy: 0.4, sz: 0.42 });
  for (const s of [-1, 1]) k.add(BOX, EAVES, { x: s * 0.35, y: 1.2, rz: s * -1, sx: 0.05, sy: 0.75, sz: 0.05 });
}

export function buildVillage(stage: EmberStage) {
  const { dusk, ground, ember, route, terrain } = stage.o;
  const rand = rng(557);
  const h = new Houses();
  const k = new Kit();
  const glow = new Kit();
  const people: Person[] = [];
  const middle = ember.villageD;
  /** how high the snow is: near the road it's the verge, over the ground */
  const snowAt = (x: number, z: number, d: number, l: number) => (Math.abs(l) < DIP_FULL_M ? Math.max(ground(x, z), terrain.vergeAt(d, l)) : ground(x, z));
  /** the same for a spot that's somewhere near d on the road */
  const snowNear = (x: number, z: number, d: number) => {
    let l = 0;
    for (let i = 0; i < 4; i++) {
      const p = routeAt(route, d);
      l = (z - p.z) * p.dx - (x - p.x) * p.dz;
      d += (x - p.x) * p.dx + (z - p.z) * p.dz;
    }
    return snowAt(x, z, d, l);
  };
  /** a spot by the road, on the snow, and the way that faces the road there */
  const by = (d: number, l: number) => {
    const p = stage.side(d, l);
    const q = stage.side(d, 0);
    return { x: p.x, y: snowAt(p.x, p.z, d, l), z: p.z, ry: Math.atan2(q.x - p.x, q.z - p.z) };
  };

  // the lodge: three gables side by side, the middle one tallest and all glass
  const LODGE_D = middle - 45;
  const lodge = by(LODGE_D, 30);
  h.push(lodge.x, lodge.y, lodge.z, lodge.ry);
  for (const s of [-1, 1] as const) {
    h.push(s * 13, 0, -1.5, 0);
    // its inner side is against the middle one
    chalet(h, rand, dusk, { wide: 13, deep: 14, floors: 3, sides: [s], warm: true });
    h.pop();
  }
  block(h.solid, STONE[0], 13.4, 6.4, 16, { y: -3, z: -8 });
  block(h.solid, TIMBERS[1], 13.4, 6.4, 16, { y: 3.4, z: -8 }, 'planks');
  h.solid.add(PRISM, TIMBERS[1], { y: 9.8, z: -8, ry: Math.PI / 2, sx: 16, sy: 6.2, sz: 13.4 });
  h.solid.add(PRISM, EAVES, { y: 9.9, z: -7.4, ry: Math.PI / 2, sx: 19, sy: 7.4, sz: 17 });
  snowRoof(h.solid, [18.8, 7.4, 16.6], { y: 10.5, z: -7.4, ry: Math.PI / 2 });
  lodgeFront(h, dusk, TIMBERS[1], FRESH);
  // glass doors on to the terrace, under the balcony
  for (const x of [-4.4, -0.85, 0.85, 4.4]) {
    h.push(x, 1.45, 0, 0);
    pane(h.fine, dusk ? h.lit : h.fine, Math.abs(x) < 1 ? 1.4 : 2.2, 2.4, { window: dusk ? LIT : PANE, trim: '#d9c39a' });
    h.pop();
  }
  h.pop();

  // its terrace, down to the road
  k.push(lodge.x, lodge.y, lodge.z, lodge.ry);
  k.add(BOX, '#8d6b4c', { y: -0.5, z: 11, sx: 34, sy: 0.72, sz: 13 });
  const spot = (x: number, z: number) => new THREE.Vector3(x, 0.22, z).applyMatrix4(k.frame);
  for (const [i, x] of [-13.5, -8, -2.8, 2.8, 8, 13.5].entries())
    for (const z of [8, 13.5]) {
      if (Math.abs(x) < 4 && z < 10) continue;
      k.add(BOX, TIMBERS[2], { x, y: 0.95, z, sx: 2, sy: 0.12, sz: 0.95 });
      k.add(BOX, EAVES, { x, y: 0.2, z, sx: 0.9, sy: 0.8, sz: 0.3 });
      for (const s of [-1, 1]) k.add(BOX, TIMBERS[2], { x, y: 0.62, z: z + s * 1.05, sx: 2, sy: 0.1, sz: 0.42 });
      if ((i + (z > 10 ? 1 : 0)) % 2) {
        // a parasol, against the glare off the snow
        k.add(CYL8, '#e9e2d2', { x, y: 0.2, z, sx: 0.1, sy: 2.9, sz: 0.1 });
        const color = pick(rand, ['#d9483b', '#f2b632', '#2f7fb0']);
        k.push(x, 2.7, z);
        parasol(k, [color, color], 3.4);
        k.pop();
      }
      for (const s of [-1, 1])
        for (const e of [-0.55, 0.55]) {
          if (rand() < 0.35) continue;
          const p = spot(x + e, z + s * 1.05);
          people.push({ x: p.x, y: p.y + 0.42, z: p.z, ry: lodge.ry + (s > 0 ? Math.PI : 0), pose: 'sit' });
        }
    }
  // and a few up on the balcony
  for (const [x, size] of [[-5.2, 1], [-4.3, 0.95], [5.6, 1]]) {
    const p = new THREE.Vector3(x, DECK.y, DECK.out - 0.7).applyMatrix4(k.frame);
    people.push({ x: p.x, y: p.y, z: p.z, ry: lodge.ry, does: 'cheer', size });
  }
  // a fire to stand round, in the middle of it
  for (let i = 0; i < 9; i++) k.add(ROCK, pick(rand, STONE), { x: Math.cos(i * 0.7) * 0.9, y: 0.35, z: 13.6 + Math.sin(i * 0.7) * 0.9, sx: 0.6, sy: 0.45, sz: 0.6 });
  glow.push(lodge.x, lodge.y, lodge.z, lodge.ry);
  k.burns(0, 0.42, 13.6, LOG_FIRE);
  k.smokes(0, 1.6, 13.6, CAMPFIRE);
  // strings of lamps over the terrace
  for (const z of [6, 11, 16.5])
    for (let i = 0; i <= 16; i++) {
      const u = i / 16;
      glow.add(BLOB, '#ffdc94', { x: -16.5 + 33 * u, y: 3.9 - 0.9 * (1 - (2 * ((u * 2) % 1) - 1) ** 2), z, sx: 0.2, sy: 0.24, sz: 0.2 });
    }
  if (dusk) for (const z of [6, 11, 16.5]) for (const x of [-8.25, 8.25]) glow.lamp(x, 3.1, z, { ...LANTERN, reach: 13, pool: 7 });
  glow.pop();
  for (const z of [6, 11, 16.5]) for (const x of [-16.5, 0, 16.5]) k.add(BOX, EAVES, { x, y: 0, z, sx: 0.14, sy: 4, sz: 0.14 });
  for (const a of [0.4, 1.7, 2.9, 4.1, 5.3]) {
    const p = spot(Math.cos(a) * 2.1, 13.6 + Math.sin(a) * 2.1);
    people.push({ x: p.x, y: p.y, z: p.z, ry: lodge.ry + Math.atan2(-Math.cos(a), -Math.sin(a)), does: 'cheer' });
  }
  for (const x of [-10.8, 10.8]) {
    k.push(x, 0.2, 5, 0);
    rack(k, rand, 9);
    k.pop();
  }
  k.pop();

  // chalets on both sides of the road, and a second row behind
  const homes: [d: number, l: number, Chalet][] = [
    [-190, 25, { wide: 10, deep: 9, floors: 2 }],
    [-168, 27, { wide: 9, deep: 9, floors: 3 }],
    [-184, 54, { wide: 11, deep: 10, floors: 2 }],
    [0, 26, { wide: 9, deep: 9, floors: 2 }],
    [22, 25, { wide: 10, deep: 9, floors: 3 }],
    [12, 54, { wide: 10, deep: 10, floors: 2 }],
    [74, 27, { wide: 11, deep: 10, floors: 2 }],
    [98, 24, { wide: 8.5, deep: 8, floors: 2 }],
    [124, 26, { wide: 10, deep: 9, floors: 3 }],
    [86, 54, { wide: 10, deep: 9, floors: 2 }],
    [116, 57, { wide: 9, deep: 9, floors: 2 }],
    [112, -24, { wide: 10, deep: 9, floors: 2 }],
    [136, -26, { wide: 9, deep: 9, floors: 3 }],
    [162, -24, { wide: 10, deep: 9, floors: 2 }],
    [124, -53, { wide: 11, deep: 10, floors: 3 }],
    [152, -55, { wide: 9, deep: 9, floors: 2 }],
  ];
  for (const [i, [d, l, size]] of homes.entries()) {
    const p = by(middle + d, l + (rand() - 0.5) * 2);
    h.push(p.x, p.y, p.z, p.ry + (rand() - 0.5) * 0.16);
    chalet(h, rand, dusk, { ...size, warm: i % 2 === 0 });
    h.pop();
    // logs under the eaves
    k.push(p.x, p.y, p.z, p.ry);
    for (let i = 0; i < 12; i++) k.add(CYL8, pick(rand, ['#b98d5e', '#a87a4c', '#8f6540']), { x: size.wide / 2 + 0.5 + (i % 4) * 0.3, y: 0.12 + Math.floor(i / 4) * 0.28, z: -2.5, rx: Math.PI / 2, sx: 0.3, sy: 1.6, sz: 0.3 });
    k.pop();
  }

  // across the road, by the foot of the slope: ski hire, with a rack outside, and somewhere to buy a lift pass
  for (const [d, l, wide] of [[-70, -17, 8], [-92, -16, 5.5], [48, -18, 7]]) {
    const p = by(middle + d, l);
    k.push(p.x, p.y, p.z, p.ry);
    k.add(BOX, pick(rand, TIMBERS), { y: -1, z: -2.4, sx: wide, sy: 3.9, sz: 4.8 });
    k.add(PRISM, EAVES, { y: 2.85, z: -2.2, sx: wide + 1.4, sy: 1.7, sz: 7 });
    snowRoof(k, [wide + 1.2, 1.7, 6.7], { y: 3.2, z: -2.2 });
    k.add(BOX, pick(rand, SHUTTERS), { x: -wide * 0.3, y: 0.05, z: 0.03, sx: 1.1, sy: 2.1, sz: 0.1 });
    for (const s of [-1, 1]) k.add(BOX, '#d9c39a', { x: s * (wide / 2), y: 0.95, z: -2.4, sx: 0.08, sy: 1.4, sz: 1.8 });
    k.push(wide * 0.12, 0, 1.6, 0);
    rack(k, rand, 7);
    k.pop();
    k.pop();
    glow.push(p.x, p.y, p.z, p.ry);
    glow.add(BOX, LIT, { x: wide * 0.15, y: 1.05, z: 0.03, sx: wide * 0.45, sy: 1.2, sz: 0.1 });
    for (const s of [-1, 1]) glow.add(BOX, LIT, { x: s * (wide / 2), y: 1.05, z: -2.4, sx: 0.14, sy: 1.2, sz: 1.6 });
    glow.pop();
    for (let i = 0; i < 5; i++) people.push({ ...by(middle + d - 3 + i * 1.3, l + 4.6), ry: p.ry + Math.PI + (rand() - 0.5) });
  }

  // the tree, with lights and a star
  const tree = by(middle + 47, 17);
  k.grow('fir', tree.x, tree.y, tree.z, TREE_M, { color: '#2b6644', snow: 0.35 });
  for (let i = 0; i < FIR.tiers - 1; i++) {
    const { foot, reach } = hemOf(FIR, i);
    const n = 13 - Math.round(i * 1.3);
    for (let j = 0; j < n; j++) {
      const a = (j / n) * Math.PI * 2 + i;
      glow.add(BLOB, pick(rand, ['#ffd45e', '#ff7a5c', '#7fd0ff', '#ffe9b0']), { x: tree.x + Math.cos(a) * reach * TREE_M, y: tree.y + (foot + 0.02) * TREE_M, z: tree.z + Math.sin(a) * reach * TREE_M, sx: 0.3, sy: 0.3, sz: 0.3 });
    }
  }
  if (dusk) glow.lamp(tree.x, tree.y + 4, tree.z, { ...LAMPPOST, pool: 8 });
  for (const rz of [0, Math.PI / 4]) glow.add(BOX, '#ffe27a', { x: tree.x, y: tree.y + TREE_M * 1.06, z: tree.z, ry: tree.ry, rz, sx: 0.75, sy: 0.75, sz: 0.2 });
  const ring = Array.from({ length: 25 }, (_, i) => snowNear(tree.x + Math.cos((i / 24) * Math.PI * 2) * 6.4, tree.z + Math.sin((i / 24) * Math.PI * 2) * 6.4, middle + 47));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    people.push({ x: tree.x + Math.cos(a) * 6.4, y: tree.y, z: tree.z + Math.sin(a) * 6.4, ry: 0, round: { x: tree.x, z: tree.z, r: 6.4, dir: 1 }, ups: ring, speed: 1.1, size: 0.62 + rand() * 0.4 });
  }

  for (const [d, l] of [[-104, 14], [60, 13], [146, 13], [98, -14]]) {
    const p = by(middle + d, l);
    k.push(p.x, p.y, p.z, p.ry);
    snowman(k);
    k.pop();
    for (const s of [-1, 1]) {
      const q = by(middle + d + s * 1.6, l + Math.sign(l) * 0.4);
      people.push({ ...q, does: 'jump', size: 0.62 });
    }
  }
  // out for a walk, and waiting to see you by
  for (let i = 0; i < 16; i++) {
    const l = (i % 3 ? 1 : -1) * (9.5 + rand() * 2.5);
    const from = middle - 150 + rand() * 280;
    const [a, b] = [by(from, l), by(from + 14 + rand() * 18, l)];
    const ups = Array.from({ length: 13 }, (_, j) => snowNear(a.x + ((b.x - a.x) * j) / 12, a.z + ((b.z - a.z) * j) / 12, from + j));
    people.push({ ...a, to: b, ups, speed: 0.8 + rand() * 0.5, size: rand() < 0.2 ? 0.65 : 1 });
  }
  for (let i = 0; i < 22; i++) people.push({ ...by(middle - 160 + rand() * 330, (rand() < 0.65 ? 1 : -1) * (8 + rand() * 1.5)), does: 'cheer', size: rand() < 0.25 ? 0.65 : 1 });

  // a sledge or two, and bikes that got here first
  for (const [d, l] of [[-90, 13], [36, 13]]) {
    const p = by(middle + d, l);
    k.push(p.x, p.y, p.z, p.ry + 0.6);
    k.add(BOX, '#c8452e', { y: 0.28, sx: 0.6, sy: 0.07, sz: 1.3 });
    for (const s of [-1, 1]) k.add(BOX, EAVES, { x: s * 0.24, y: 0, sx: 0.06, sy: 0.28, sz: 1.4 });
    k.pop();
  }
  for (let i = 0; i < 4; i++) {
    const p = by(LODGE_D - 21 + i * 1.3, 15);
    k.push(p.x, p.y, p.z, p.ry + Math.PI / 2);
    const c = pick(rand, ['#e8483f', '#2f7fd0', '#f2b632', '#3f9d5b']);
    for (const x of [-0.5, 0.5]) k.add(WHEEL, '#22242c', { x, y: 0.36 });
    k.add(BOX, c, { y: 0.62, sx: 0.75, sy: 0.06, sz: 0.05 });
    k.add(BOX, c, { x: -0.25, y: 0.36, rz: -0.5, sx: 0.05, sy: 0.5, sz: 0.05 });
    k.add(BOX, c, { x: 0.38, y: 0.4, rz: 0.25, sx: 0.05, sy: 0.5, sz: 0.05 });
    k.pop();
  }

  const at = stage.side(middle, 20);
  stage.putHouses(h, at.x, at.z);
  stage.put(k.build(stage.closed));
  stage.putLights(glow.build(stage.glow));
  stage.people(forSnow(people, 563), 561);

  const paint = (title: string, sub: string, fill: string) => (g: CanvasRenderingContext2D, W: number, H: number) =>
    plate(g, W, H, fill, '#f7eed6', () => {
      write(g, title, W / 2, H * 0.4, H * 0.42, W * 0.86, 900, '#ffffff');
      write(g, sub, W / 2, H * 0.73, H * 0.21, W * 0.86, 700, '#ffe3b8');
    });
  putBoards(stage, [
    { ...facing(stage, EMBER_AT.top + 62, 8.5), w: 4.2, h: 1.5, draw: paint('EMBERPEAK', `ski village · ${Math.round(ember.villageY)} m`, '#8a3a2a') },
    { ...facing(stage, LODGE_D - 26, 11), w: 3, h: 1.2, draw: paint('THE LODGE', 'hot chocolate · waffles', '#2f5b4a') },
    { ...facing(stage, middle - 60, -9), w: 3, h: 1.2, draw: paint('CHAIRLIFT', 'Emberhorn · 640 m', '#2f4f86') },
  ]);
}

