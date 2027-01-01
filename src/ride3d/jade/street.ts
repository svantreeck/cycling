/** Jadewater's street: wooden shops under tiled roofs, cherries, and lanterns strung over the road from end to end. */
import * as THREE from 'three/webgpu';
import { drape } from '../cloth';
import type { Person } from '../folk';
import { BLOB, BOX, cyl, CYL8, pick, rng, shade, SLAB, type Col, type Kit } from '../kit';
import { gable, lean } from '../roofs';
import { block, face, fitted } from '../walls';
import { lanternLight, type Lantern } from './lanternLight';
import { cherry, DARK_WOOD, eaves, GOLD, pagoda, paperLantern, PLASTER, screen, STONE, TILES, torii, windowLight } from './parts';
import { kits, yard, type JadeStage } from './stage';

/** the paving lies this far over the ground, which is 0.25 m under the road, and the curb over the road (m); the road is this far up, with the paint on it */
const PAVING_UP_M = 0.19;
const CURB_UP_M = 0.37;
const ROAD_UP_M = 0.32;
/** the shops' fronts stand this far from the middle of the road, and it's paved from its edge to there (m) */
const FRONT_M = 11;
/** and the cherries in it this far, clear of the shops' porches */
const TREE_M = 6.6;
const EDGE_M = 3.62;
/** the street from end to end, as the site has it: +x is back the way the rider came (m) */
const [FAR, NEAR] = [-252, 226];
/** the square for the parade, on the right of the road */
export const PLAZA = { x0: -132, x1: -22, z: -46 };
/** On each line over the road hang so many lanterns: none right over the rider, so that they have shadows on both sides. Red and gold take turns, along a line and from line to line */
const ON_LINE = 4;
/** what they cast on the road: purer than their paper, or red and gold would both look orange there */
const [RED_LIGHT, GOLD_LIGHT] = ['#ff5a38', '#ffce6e'];
/** a pool under each, next to one another */
const LINE_LIGHT = { reach: 15, pool: 3.2, strong: 2.6, lower: 2.5 };
const CLOTHS = ['#2f4f7f', '#a8322a', '#3f6b52', '#6b3f6f', '#c98a2b', '#23404f'];
const WALLS = [PLASTER, '#e6d3ae', '#8a5f42', '#efe2c8', '#77523b'];

/** A shop, `w` wide, its front to +z at z = 0, with rooms over it if `two`. */
export function shop(k: Kit, g: Kit, rand: () => number, w: number, two: boolean, dusk: boolean) {
  const deep = 8;
  const [wall, cloth] = [pick(rand, WALLS), pick(rand, CLOTHS)];
  const low = 3;
  /** where the roof starts: the walls go all the way up to it, or you'd look through between the two */
  const top = two ? 6.1 : 3.7;
  block(k, STONE, w, 0.9, deep, { y: -0.6, z: -deep / 2 });
  k.add(BOX, wall, { y: 0.3, z: -deep / 2 - 0.15, sx: w - 0.2, sy: two ? low : top - 0.3, sz: deep - 0.5 });
  const bays = Math.max(3, Math.round(w / 2.6));
  for (let i = 0; i <= bays; i++) k.add(BOX, DARK_WOOD, { x: -w / 2 + 0.12 + ((w - 0.24) * i) / bays, y: 0.3, z: -0.32, sx: 0.2, sy: low, sz: 0.24 });
  k.add(SLAB, DARK_WOOD, { y: 2.72, z: -0.3, sx: w, sy: 0.24, sz: 0.28 });
  // the way in, behind cloths that hang in strips, and paper screens or a counter beside it
  const door = Math.floor(rand() * bays);
  const bay = (w - 0.24) / bays;
  for (let i = 0; i < bays; i++) {
    const x = -w / 2 + 0.12 + bay * (i + 0.5);
    if (i === door) {
      g.add(SLAB, dusk ? windowLight('#e8a65a') : '#4a3427', { x, y: 1.5, z: -0.38, sx: bay - 0.2, sy: 2.3, sz: 0.06 });
      for (let j = 0; j < 4; j++) drape(k, cloth, (bay - 0.3) * 0.235, 1.05, 0.04, { x: x + (j - 1.5) * (bay - 0.3) * 0.25, y: 2.06, z: -0.1 });
      k.add(cyl(10), '#f6efdf', { x, y: 2.1, z: -0.075, rx: Math.PI / 2, sx: 0.5, sy: 0.02, sz: 0.5 });
      continue;
    }
    if ((i + door) % 3 === 2) {
      // goods on a slope
      const colors = pick(rand, [['#d9382c', '#e8912a'], ['#e9dcc0', '#7fb554'], ['#3f7f9a', '#e9dcc0'], ['#d98ab0', '#f2c63e']]);
      k.add(BOX, DARK_WOOD, { x, y: 0.2, z: 0.25, sx: bay - 0.3, sy: 0.75, sz: 0.9 });
      for (let j = 0; j < 8; j++) k.add(BLOB, pick(rand, colors), { x: x + ((j % 4) - 1.5) * bay * 0.2, y: 1.05, z: 0.05 + Math.floor(j / 4) * 0.4, sx: 0.36, sy: 0.3, sz: 0.34 });
      g.add(SLAB, dusk ? windowLight('#e8a65a') : '#5a4030', { x, y: 1.9, z: -0.38, sx: bay - 0.2, sy: 1.4, sz: 0.06 });
      continue;
    }
    for (const kit of new Set([k, g])) kit.push(x, 1.55, -0.42);
    screen(k, g, bay - 0.22, 2.1, dusk);
    for (const kit of new Set([k, g])) kit.pop();
  }
  lean(k, TILES, { w: w + 0.5, long: 1.95, y: 3.72, z: -0.35, tilt: 0.36 });
  k.add(SLAB, DARK_WOOD, { y: 3.02, z: 1.35, sx: w + 0.4, sy: 0.14, sz: 0.14 });
  for (const e of [-1, 1]) k.add(BOX, DARK_WOOD, { x: e * (w / 2 - 0.1), y: -0.3, z: 1.35, sx: 0.16, sy: 3.4, sz: 0.16 });
  if (two) {
    k.add(BOX, wall, { y: 3.3, z: -deep / 2 - 0.4, sx: w - 0.5, sy: top - 3.3, sz: deep - 1.1 });
    for (const kit of new Set([k, g])) kit.push(0, 4.95, -0.86);
    screen(k, g, w * 0.66, 1.35, dusk);
    for (const kit of new Set([k, g])) kit.pop();
    k.add(SLAB, DARK_WOOD, { y: 4.1, z: -0.5, sx: w * 0.76, sy: 0.12, sz: 0.7 });
    for (const up of [4.45, 4.75]) k.add(SLAB, DARK_WOOD, { y: up, z: -0.2, sx: w * 0.76, sy: 0.07, sz: 0.07 });
    for (let i = 0; i <= 6; i++) k.add(BOX, DARK_WOOD, { x: w * 0.76 * (i / 6 - 0.5), y: 4.1, z: -0.2, sx: 0.07, sy: 0.68, sz: 0.07 });
  }
  if (rand() < 0.5) eaves(k, TILES, { w: w + 1.3, d: deep + 1.2, top: [w * 0.62, 0], h: 2.3, y: top, z: -deep / 2 - 0.2 });
  else gable(k, TILES, { w: w - 0.5, d: deep - 1, h: 2.1, y: top, z: -deep / 2 - 0.3, over: 0.5, eaves: 0.7, wall, trim: DARK_WOOD });
  // the name of the place down a board, and its lanterns
  const e = rand() < 0.5 ? -1 : 1;
  k.add(SLAB, '#3a2a22', { x: e * (w / 2 - 0.5), y: 4.55, z: 0.95, sx: 0.1, sy: 1.7, sz: 0.62 });
  for (const f of [-1, 1]) for (let i = 0; i < 3; i++) k.add(SLAB, GOLD, { x: e * (w / 2 - 0.5) + f * 0.06, y: 5.02 - i * 0.46, z: 0.95, rx: i % 2 ? 0.3 : -0.2, sx: 0.02, sy: 0.24, sz: 0.36 - i * 0.05 });
  for (let i = 0; i < 2; i++) paperLantern(k, g, dusk, -e * (w / 2 - 0.7 - i * 1.1), 2.98, 1.35, 0.9, dusk ? '#ffb45e' : '#f1e3c2');
}

export function buildStreet(stage: JadeStage) {
  const { dusk, low } = stage.o;
  const at = yard(stage, 'street');
  const rand = rng(1201);

  const paving = kits(stage);
  paving.in(at, at.ry, () => {
    const { k } = paving;
    const flags = (of: 'flags' | 'setts', color: string, [x0, x1]: number[], [z0, z1]: number[]) => face(k, { of, color }, fitted(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2)), { y: PAVING_UP_M });
    const LENGTH = 60;
    for (const s of [-1, 1]) {
      for (let x = FAR; x < NEAR; x += LENGTH) {
        const xs = [x, Math.min(NEAR, x + LENGTH)];
        flags('flags', '#b7b0a2', xs, s > 0 ? [EDGE_M, FRONT_M + 0.5] : [-FRONT_M - 0.5, -EDGE_M]);
        k.add(BOX, '#c9c2b2', { x: (xs[0] + xs[1]) / 2, y: -0.4, z: s * (EDGE_M + 0.12), sx: xs[1] - xs[0], sy: 0.4 + CURB_UP_M, sz: 0.24 });
      }
      for (const x of [FAR, NEAR]) k.add(BOX, '#c9c2b2', { x, y: -0.4, z: s * (EDGE_M + 4), sx: 0.3, sy: 0.4 + PAVING_UP_M + 0.06, sz: 8 });
    }
    flags('setts', '#c2b6a0', [PLAZA.x0, PLAZA.x1], [PLAZA.z, -FRONT_M - 0.5]);
    k.add(BOX, '#c9c2b2', { x: (PLAZA.x0 + PLAZA.x1) / 2, y: -0.4, z: PLAZA.z, sx: PLAZA.x1 - PLAZA.x0, sy: 0.4 + PAVING_UP_M + 0.1, sz: 0.4 });
  });
  paving.done();

  // the shops, in rows drawn a length at a time
  for (const s of [-1, 1]) {
    let set = kits(stage);
    let from = NEAR - 14;
    let two = false;
    for (let x = NEAR - 14; x > FAR + 14; ) {
      const w = 7.5 + rand() * 4.5;
      const mid = x - w / 2;
      if (s < 0 && mid - w / 2 < PLAZA.x1 + 1 && mid + w / 2 > PLAZA.x0 - 1) {
        x = PLAZA.x0 - 2;
        continue;
      }
      two = rand() < (two ? 0.45 : 0.75);
      set.in(at.at(mid, s * FRONT_M, PAVING_UP_M), at.ry + (s > 0 ? Math.PI : 0), () => shop(set.k, set.g, rand, w, two, dusk));
      x -= w + (rand() < 0.3 ? 3.5 : 0.5);
      if (from - x > 90) {
        set.done();
        [set, from] = [kits(stage), x];
      }
    }
    set.done();
  }

  // a gate at each end, and lanterns on lines between
  const over = kits(stage);
  const lines: number[] = [];
  const hung: Lantern[] = [];
  over.in(at, at.ry, () => {
    const { k, g } = over;
    for (const x of [NEAR - 5, FAR + 5]) {
      k.push(x, 0.25, 0, Math.PI / 2);
      torii(k, 13.4, 9.4);
      k.pop();
    }
    for (let x = NEAR - 22; x > FAR + 12; x -= 19) {
      for (const s of [-1, 1]) {
        k.add(CYL8, DARK_WOOD, { x, y: 0, z: s * 8.7, sx: 0.2, sy: 8.1, sz: 0.2 });
        k.add(BLOB, GOLD, { x, y: 8.15, z: s * 8.7, sx: 0.3, sy: 0.3, sz: 0.3 });
      }
      // the line sags
      const point = (u: number) => new THREE.Vector3(x, 7.95 - Math.sin(u * Math.PI) * 1.05, -8.7 + 17.4 * u);
      for (let i = 0; i < 8; i++) k.tube(LINE, '#3a2f2a', point(i / 8), point((i + 1) / 8), 0.035);
      for (let i = 0; i < ON_LINE; i++) {
        const p = point((i + 1) / (ON_LINE + 1));
        const gold = (i + lines.length) % 2 === 1;
        const color = gold ? (dusk ? '#ffc35e' : '#f0c25a') : dusk ? '#ff7a4a' : '#d8402f';
        const light = gold ? GOLD_LIGHT : RED_LIGHT;
        paperLantern(k, g, dusk, p.x, p.y, p.z, 1.05, color, { color: light, ...LINE_LIGHT });
        if (!lines.length) hung.push({ z: p.z, color: light });
      }
      lines.push(x);
    }
  });
  over.done();
  if (dusk && !low && !stage.o.lamplit) {
    const curb = EDGE_M + 0.24;
    const light = lanternLight(stage, lines, hung, [
      { z0: -EDGE_M, z1: EDGE_M, y: ROAD_UP_M },
      ...[-1, 1].flatMap((s) => [
        { z0: s * EDGE_M, z1: s * curb, y: CURB_UP_M },
        { z0: s * curb, z1: s * FRONT_M, y: PAVING_UP_M },
      ]),
    ]);
    light.position.set(at.x, at.y, at.z);
    light.rotation.y = at.ry;
    stage.group.add(light);
  }

  // cherries in the pavement, with a bench or a tub of flowers by some
  const green = kits(stage);
  green.in(at, at.ry, () => {
    const { k } = green;
    for (const s of [-1, 1])
      for (let x = NEAR - 31; x > FAR + 20; x -= 38) {
        // none between the riders and the dragon
        if (s < 0 && Math.abs(x - (PLAZA.x0 + PLAZA.x1) / 2) < 22) continue;
        k.add(cyl(10), '#8f887a', { x, y: 0, z: s * TREE_M, sx: 1.9, sy: PAVING_UP_M + 0.22, sz: 1.9 });
        k.add(cyl(10), '#5b4231', { x, y: 0, z: s * TREE_M, sx: 1.6, sy: PAVING_UP_M + 0.26, sz: 1.6 });
        cherry(k, rand, x, PAVING_UP_M + 0.2, s * TREE_M, 5.4, undefined, 0.86);
        // clear of the lanterns' lines
        k.add(BOX, '#7a5a40', { x: x + 3.4, y: PAVING_UP_M + 0.4, z: s * 8.6, sx: 1.9, sy: 0.09, sz: 0.55 });
        for (const e of [-0.75, 0.75]) k.add(BOX, shade('#7a5a40', 0.7), { x: x + 3.4 + e, y: 0, z: s * 8.6, sx: 0.12, sy: PAVING_UP_M + 0.42, sz: 0.5 });
      }
  });
  green.done();

  const tower = kits(stage);
  tower.in(at.at(PLAZA.x0 + 10, PLAZA.z + 11, PAVING_UP_M - 0.2), at.ry, () => pagoda(tower.k, tower.g, { w: 7.4, stories: 3, dusk }));
  tower.done();

  // out for a stroll
  const people: Person[] = [];
  const robes: Col[] = ['#d98ab0', '#4f7fae', '#7fa65a', '#c9543f', '#8a6fb8', '#e0a84a', '#3f8f8a'];
  for (let i = 0; i < (low ? 26 : 52); i++) {
    const s = rand() < 0.5 ? -1 : 1;
    const x = FAR + 20 + rand() * (NEAR - FAR - 40);
    const walk = rand() < 0.55;
    // those out for a walk are on the side of the road, clear of the cherries
    const z = s * (walk ? 4.35 + rand() * 0.7 : 9.6 + rand() * 0.8);
    const there = at.at(x, z, PAVING_UP_M);
    const on = at.at(x + (rand() < 0.5 ? -1 : 1) * (18 + rand() * 25), z, PAVING_UP_M);
    people.push({ ...there, ry: at.turn(walk ? 0 : rand() * 1.4 - 0.7 + (s > 0 ? 0 : Math.PI)), ...(walk && { to: on, speed: 0.8 + rand() * 0.5 }), ...(!walk && rand() < 0.4 && { does: 'cheer' as const }), shirt: pick(rand, robes) as string, wears: pick(rand, ['kimono', 'kimono', 'kimono', 'drummer', 'bonze', 'ricer', undefined, undefined]) });
  }
  stage.people(people, 1202);
}
const LINE = cyl(3);
