/** The palace behind its moat: walls with towers at their corners, a gatehouse, courts with samurai in rows, and the great hall under golden roofs. */
import * as THREE from 'three/webgpu';
import { lit, SPAN_M } from '../coverings';
import type { Person } from '../folk';
import { BLOB, BOX, cyl, CYL12, CYL8, rng, SLAB, type Kit } from '../kit';
import { block, face, fitted } from '../walls';
import { banner, cherry, eaves, gardenPine, gardenWall, GOLD, GOLD_TILES, hall, pagoda, paperLantern, PLASTER, RED, STONE, stoneLantern } from './parts';
import { nearestAlong } from '../pathPlan';
import { DIP_FULL_M } from '../terrain';
import { SITES } from './land';
import { kits, yard, type JadeStage } from './stage';

const MARBLE = '#ece6da';
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** the wall along the moat, and how high it is (m); the road is 141 m in front of the middle, and 0.5 m lower */
const WALL_Z = 86;
const WALL_M = 5.6;
const HALF = 164;
/** the bridge over the moat, from the wall to the road's side */
const BRIDGE = { z0: WALL_Z + 3, z1: 121.5, half: 3.2, rise: 1.9 };
const ROAD_Y = -0.62;
/** the great hall: far enough forward and up to show over the wall */
const HALL_Z = -14;
const TERRACE_M = 2.5;

/** a corner tower: white walls on a stone foot under two golden roofs */
function tower(k: Kit, g: Kit, x: number, z: number, dusk: boolean) {
  k.push(x, 0, z);
  g !== k && g.push(x, 0, z);
  k.add(cyl(4, 0.44), STONE, { y: -4.5, ry: Math.PI / 4, sx: 19, sy: 8, sz: 19 });
  k.add(BOX, PLASTER, { y: 3.4, sx: 10, sy: 3.6, sz: 10 });
  eaves(k, GOLD_TILES, { w: 14, d: 14, top: [7.6, 7.6], h: 1.9, y: 7 });
  k.add(BOX, PLASTER, { y: 8.6, sx: 7.4, sy: 3.4, sz: 7.4 });
  eaves(k, GOLD_TILES, { w: 11.6, d: 11.6, top: [4.6, 0], h: 3.6, y: 12 });
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    for (const e of [-1, 0, 1]) g.add(SLAB, dusk ? '#ffd48a' : '#4a3a32', { x: Math.sin(a) * 3.72 + Math.cos(a) * e * 2, y: 10.4, z: Math.cos(a) * 3.72 - Math.sin(a) * e * 2, ry: a, sx: 0.9, sy: 1.2, sz: 0.1 });
    for (const s of [-1, 1]) k.add(SLAB, RED, { x: Math.sin(a) * 5.02 + Math.cos(a) * s * 4.8, y: 5.2, z: Math.cos(a) * 5.02 - Math.sin(a) * s * 4.8, ry: a, sx: 0.4, sy: 3.6, sz: 0.16 });
    k.add(SLAB, RED, { x: Math.sin(a) * 5.02, y: 6.7, z: Math.cos(a) * 5.02, ry: a, sx: 10, sy: 0.4, sz: 0.16 });
  }
  k.pop();
  if (g !== k) g.pop();
}

/** a row of short posts and a rail in white stone, from a to b on the level */
function balustrade(k: Kit, x0: number, x1: number, y: number, z: number) {
  const n = Math.max(1, Math.round((x1 - x0) / 2.6));
  k.add(BOX, MARBLE, { x: (x0 + x1) / 2, y: y + 0.62, z, sx: x1 - x0, sy: 0.16, sz: 0.24 });
  k.add(BOX, '#d9d2c4', { x: (x0 + x1) / 2, y, z, sx: x1 - x0, sy: 0.5, sz: 0.1 });
  for (let i = 0; i <= n; i++) k.add(BOX, MARBLE, { x: x0 + ((x1 - x0) * i) / n, y, z, sx: 0.28, sy: 1.02, sz: 0.28 });
}

export function buildPalace(stage: JadeStage) {
  const { dusk, low, jade, terrain } = stage.o;
  const at = yard(stage, 'palace');
  const rand = rng(1701);
  const people: Person[] = [];
  const guard = (x: number, z: number, up: number, a = 0, wears: 'samurai' | 'retainer' = 'samurai') => people.push({ ...at.at(x, z, up), ry: at.turn(a), wears, shirt: '#4a4038' });
  /** how high the ground is there, or the verge beside the road */
  const ground = (x: number, z: number) => {
    const p = at.at(x, z);
    const { d, l } = nearestAlong(jade.route, p.x, p.z, SITES.palace.d);
    const y = stage.o.ground(p.x, p.z);
    return (Math.abs(l) < DIP_FULL_M ? Math.max(y, terrain.vergeAt(d, l)) : y) - at.y;
  };
  /** a part of it on its own, `dx`, `dz` from the middle */
  const part = (dx: number, dz: number, a: number, draw: (k: Kit, g: Kit) => void) => {
    const set = kits(stage);
    set.in(at.at(dx, dz), at.turn(a), () => draw(set.k, set.g));
    set.done();
  };

  // the wall along the moat, a side at a time, with a tower at the end
  for (const s of [-1, 1])
    part(0, 0, 0, (k, g) => {
      const [a, b] = [12.5, HALF - 8];
      block(k, STONE, b - a, 7, 2.6, { x: (s * (a + b)) / 2, y: -5.4, z: WALL_Z });
      gardenWall(k, v(s * a, 0.6, WALL_Z), v(s * b, 0.6, WALL_Z), WALL_M - 0.6, { roof: GOLD_TILES, foot: 1.1 });
      for (let x = a + 12; x < b - 4; x += 17) {
        for (const kit of new Set([k, g])) kit.push(s * x, 0, WALL_Z + 0.3);
        k.add(SLAB, RED, { y: 5, z: 0.1, sx: 0.12, sy: 0.12, sz: 0.7 });
        paperLantern(k, g, dusk, 0, 5, 0.4, 1.15);
        for (const kit of new Set([k, g])) kit.pop();
      }
      tower(k, g, s * (HALF - 1), WALL_Z - 1, dusk);
      gardenWall(k, v(s * HALF, 0, WALL_Z - 8), v(s * HALF, 0, -84), WALL_M, { roof: GOLD_TILES });
      gardenWall(k, v(s * HALF, 0, -84), v(0, 0, -84), WALL_M, { roof: GOLD_TILES });
    });

  // the gatehouse
  part(0, WALL_Z - 1.5, 0, (k, g) => {
    for (const s of [-1, 1]) {
      block(k, STONE, 9, 11, 9, { x: s * 8.4, y: -5.4 });
      k.add(BOX, MARBLE, { x: s * 8.4, y: 5.5, sx: 9.4, sy: 0.3, sz: 9.4 });
      // one leaf of the great doors, open, with its rows of studs
      k.push(s * 3.8, 0, 3.6, s * 1.15);
      k.add(BOX, RED, { x: 0, y: 0.1, z: 1.7, sx: 0.3, sy: 4.9, sz: 3.4 });
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) k.add(BLOB, GOLD, { x: -s * 0.18, y: 0.9 + i * 1.15, z: 0.6 + j * 1.1, sx: 0.24, sy: 0.24, sz: 0.24 });
      k.pop();
    }
    k.add(BOX, RED, { y: 5, sx: 8.2, sy: 0.85, sz: 8.6 });
    const y = 5.8;
    k.add(BOX, PLASTER, { y, sx: 22, sy: 3.6, sz: 6 });
    for (let i = 0; i <= 8; i++) for (const s of [-1, 1]) k.add(CYL12, RED, { x: -11 + i * 2.75, y, z: s * 3.1, sx: 0.44, sy: 3.6, sz: 0.44 });
    for (let i = 0; i < 8; i++) g.add(SLAB, dusk ? '#ffd48a' : '#7a5a3c', { x: -9.6 + i * 2.75, y: y + 1.7, z: 3.04, sx: 1.7, sy: 2, sz: 0.1 });
    for (const s of [-1, 1]) for (const up of [0.4, 1]) k.add(SLAB, RED, { y: y + up, z: s * 4.3, sx: 25, sy: 0.13, sz: 0.13 });
    eaves(k, GOLD_TILES, { w: 28, d: 13, top: [18, 4], h: 1.9, y: y + 3.6 });
    k.add(BOX, PLASTER, { y: y + 5.3, sx: 16, sy: 2.6, sz: 3.6 });
    eaves(k, GOLD_TILES, { w: 23, d: 10.5, top: [13, 0], h: 4, y: y + 7.7 });
    // its name
    k.add(SLAB, '#23365c', { y: y + 4.2, z: 6.2, rx: 0.2, sx: 4.6, sy: 1.5, sz: 0.2 });
    for (let i = 0; i < 4; i++) k.add(SLAB, GOLD, { x: -1.5 + i, y: y + 4.2, z: 6.34, rx: 0.2, rz: i % 2 ? 0.25 : -0.2, sx: 0.55, sy: 0.75, sz: 0.06 });
    for (const s of [-1, 1]) {
      paperLantern(k, g, dusk, s * 6.3, 5.3, 5.4, 1.7);
      k.add(SLAB, RED, { x: s * 6.3, y: 5.32, z: 5, sx: 0.16, sy: 0.16, sz: 1.2 });
    }
  });

  // the bridge to it, arched so that boats can pass, and the stone way from the road
  part(0, 0, 0, (k, g) => {
    const { z0, z1, half, rise } = BRIDGE;
    const N = 16;
    const deck = (i: number) => {
      const u = i / N;
      return v(0, 0.02 + (ROAD_Y - 0.02) * u + Math.sin(u * Math.PI) * rise, z0 + (z1 - z0) * u);
    };
    /** how far along it the boards have got (m) */
    let laid = 0;
    for (let i = 0; i < N; i++) {
      const [a, b] = [deck(i), deck(i + 1)];
      const mid = a.clone().add(b).multiplyScalar(0.5);
      const tilt = -Math.atan2(b.y - a.y, b.z - a.z);
      const long = a.distanceTo(b) + 0.03;
      // boards across it, which go on from one piece to the next
      const boards = fitted(new THREE.BoxGeometry(half * 2, 0.24, long));
      const uv = boards.getAttribute('uv');
      for (let c = 0; c < uv.count; c++) uv.setY(c, uv.getY(c) + (laid + long / 2) / SPAN_M);
      laid += a.distanceTo(b);
      k.cover('planks', boards, lit({ of: 'planks', color: '#c4a077' }), { y: mid.y - 0.12, z: mid.z, rx: tilt });
      for (const s of [-1, 1]) {
        k.add(SLAB, RED, { x: s * half, y: mid.y - 0.32, z: mid.z, rx: tilt, sx: 0.34, sy: 0.72, sz: long });
        for (const up of [0.55, 1.05]) k.add(SLAB, RED, { x: s * half, y: mid.y + up, z: mid.z, rx: tilt, sx: 0.14, sy: 0.16, sz: long });
      }
    }
    for (let i = 0; i <= N; i += 2)
      for (const s of [-1, 1]) {
        const p = deck(i);
        k.add(CYL8, RED, { x: s * half, y: p.y - 0.3, z: p.z, sx: 0.3, sy: 1.6, sz: 0.3 });
        k.add(BLOB, GOLD, { x: s * half, y: p.y + 1.45, z: p.z, sx: 0.36, sy: 0.46, sz: 0.36 });
      }
    // what it stands on, at both ends
    block(k, STONE, 8.4, 6, 2.4, { y: -6.1, z: z0 - 0.6 });
    block(k, STONE, 8, 4.9, 3.4, { y: ROAD_Y - 5, z: z1 + 1 });
    face(k, { of: 'flags', color: '#c2b9a8' }, fitted(new THREE.BoxGeometry(8.4, 2.6, 136.4 - z1).translate(0, -1.3, (136.4 + z1) / 2)), { y: ROAD_Y + 0.02 });
    for (const s of [-1, 1]) for (const z of [124.5, 130.5]) stoneLantern(k, g, dusk, { x: s * 5.6, y: ground(s * 5.6, z) - 0.05, z, size: 1.5 });
    for (const s of [-1, 1]) {
      // lions, or something like them, one on each side
      k.push(s * 5.7, ROAD_Y, 134.4);
      block(k, STONE, 1.3, 1.5, 1.6, { y: -0.6 });
      k.add(BLOB, '#c9c2b2', { y: 1.35, z: -0.1, sx: 0.8, sy: 1.1, sz: 1 });
      k.add(BLOB, '#d6cfbf', { y: 2, z: 0.22, sx: 0.86, sy: 0.8, sz: 0.8 });
      for (let i = 0; i < 7; i++) k.add(BLOB, '#b9b2a2', { x: Math.sin(i * 0.9) * 0.4, y: 2.02 + Math.cos(i * 0.9) * 0.36, z: 0, sx: 0.3, sy: 0.3, sz: 0.34 });
      for (const e of [-1, 1]) k.add(BLOB, '#c9c2b2', { x: e * 0.26, y: 1.05, z: 0.45, sx: 0.26, sy: 0.5, sz: 0.4 });
      k.pop();
    }
  });

  // banners and cherries along the water, with those who stand guard
  part(0, 0, 0, (k) => {
    for (const s of [-1, 1])
      for (let i = 0; i < 7; i++) {
        const x = s * (17 + i * 13);
        const z = 131.8;
        if (i % 2) cherry(k, rand, x, ROAD_Y - 0.55, z - 1.6, 5.2);
        else {
          k.push(x + 1.1, ROAD_Y - 0.6, z);
          banner(k, 5.2, i % 4 ? '#2b3f66' : RED);
          k.pop();
        }
        if (!low || i % 2) guard(x - 0.8, z + 1, ground(x - 0.8, z + 1), 0, i % 2 ? 'samurai' : 'retainer');
      }
  });
  for (const s of [-1, 1]) {
    guard(s * 3.5, 128, ROAD_Y + 0.05, -s * 0.5);
    guard(s * 2.9, WALL_Z + 6.2, 0.55, 0);
    guard(s * 4.4, WALL_Z - 8, 0.05, 0, 'retainer');
  }

  // the court, and in it two companies in rows
  part(0, 0, 0, (k, g) => {
    face(k, { of: 'flags', color: '#cfc6b4' }, fitted(new THREE.PlaneGeometry(74, 60).rotateX(-Math.PI / 2).translate(0, 0, 49)), { y: 0.05 });
    face(k, { of: 'flags', color: MARBLE }, fitted(new THREE.PlaneGeometry(7, 60).rotateX(-Math.PI / 2).translate(0, 0, 49)), { y: 0.09 });
    for (const s of [-1, 1]) for (const z of [24, 38, 52, 66]) stoneLantern(k, g, dusk, { x: s * 6, y: 0, z, size: 1.6 });
  });
  for (const s of [-1, 1]) for (let row = 0; row < (low ? 2 : 4); row++) for (let i = 0; i < 5; i++) guard(s * (14 + i * 3.4), 38 + row * 3.8, 0.08, 0, row % 2 ? 'retainer' : 'samurai');

  // the great hall, on three terraces of white stone
  part(0, HALL_Z, 0, (k, g) => {
    for (let i = 0; i < 3; i++) {
      const [w, d] = [84 - i * 8, 48 - i * 7];
      block(k, MARBLE, w, i ? TERRACE_M + 0.1 : TERRACE_M + 1.6, d, { y: i ? i * TERRACE_M - 0.1 : -1.6 }, 'flags');
      const y = TERRACE_M * (i + 1);
      for (const s of [-1, 1]) balustrade(k, s < 0 ? -w / 2 + 0.3 : 6.6, s < 0 ? -6.6 : w / 2 - 0.3, y, d / 2 - 0.3);
    }
    for (let i = 0; i < 20; i++) k.add(BOX, i % 2 ? '#f3eee3' : '#ddd6c8', { y: -0.4, z: 17 + i * 0.6, sx: 12, sy: 0.4 + 3 * TERRACE_M * (1 - i / 20), sz: 0.62 });
    for (const kit of new Set([k, g])) kit.push(0, 3 * TERRACE_M, 0);
    hall(k, g, { w: 56, d: 24, h: 7.6, rise: 4.4, over: 3.6, base: 0.05, roof: GOLD_TILES, bays: 11, screens: 'all', dusk });
    k.add(BOX, PLASTER, { y: 9.4, sx: 40, sy: 5.4, sz: 13.4 });
    for (let i = 0; i <= 10; i++) for (const s of [-1, 1]) k.add(CYL12, RED, { x: -20 + i * 4, y: 9.4, z: s * 6.8, sx: 0.5, sy: 5.4, sz: 0.5 });
    for (let i = 0; i < 10; i++) g.add(SLAB, dusk ? '#ffd48a' : '#8a6a46', { x: -18 + i * 4, y: 13.2, z: 6.74, sx: 2.6, sy: 1.7, sz: 0.1 });
    eaves(k, GOLD_TILES, { w: 49, d: 21.5, top: [30, 0], h: 8, y: 14.7 });
    for (const kit of new Set([k, g])) kit.pop();
  });
  for (const s of [-1, 1]) {
    // a hall each side of the court, facing it, and a pagoda in each garden
    part(s * 66, 26, -s * (Math.PI / 2), (k, g) => hall(k, g, { w: 34, d: 13, h: 4.4, base: 1.4, roof: GOLD_TILES, bays: 7, screens: 'all', dusk }));
    part(s * 112, -38, 0, (k, g) => pagoda(k, g, { w: 12, stories: 5, roof: GOLD_TILES, dusk }));
    part(s * 116, 34, 0, (k, g) => {
      k.add(cyl(16), '#5fa3b0', { y: -0.2, sx: 26, sy: 0.3, sz: 17 });
      k.add(cyl(16), '#b7b0a2', { y: -0.25, sx: 27.4, sy: 0.3, sz: 18.4 });
      for (let i = 0; i < 6; i++) stoneLantern(k, g, dusk, { x: Math.cos(i * 1.05) * 16, z: Math.sin(i * 1.05) * 11, size: 1.3 });
      for (const [x, z, size, pine] of [[-22, 8, 7, 0], [20, -10, 8, 1], [22, 14, 7, 0], [-20, -14, 7, 1], [4, 22, 7.6, 0], [-6, -20, 6.6, 0]]) (pine ? gardenPine : cherry)(k, rand, x, 0, z, size);
    });
  }
  // someone at the top of the steps, with their court
  people.push({ ...at.at(0, HALL_Z + 16.4, 3 * TERRACE_M + 0.05), ry: at.turn(0), wears: 'kimono', shirt: '#d9a72e', size: 1.15 });
  for (const s of [-1, 1]) {
    people.push({ ...at.at(s * 1.9, HALL_Z + 16, 3 * TERRACE_M + 0.05), ry: at.turn(0), wears: 'kimono', shirt: '#8a2f5a' });
    guard(s * 4.4, HALL_Z + 16.4, 3 * TERRACE_M + 0.05);
    people.push({ ...at.at(s * 84, 44, 0), ry: 0, to: at.at(s * 84, -10, 0), speed: 0.7, wears: 'kimono', shirt: '#3f8f8a' });
  }
  stage.people(people, 1702);
}
