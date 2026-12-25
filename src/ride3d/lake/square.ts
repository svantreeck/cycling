/** The town square the road goes round: a fountain in the middle, a market, café tables, and people everywhere. */
import * as THREE from 'three/webgpu';
import { SQUARE } from '../../game/lakeLoop';
import { BLOB, BOX, CONE8, cyl, CYL12, CYL8, Kit, pick, rng, type Paint } from '../kit';
import type { Person } from '../folk';
import { block, drum, face, fitted } from '../walls';
import { AWNINGS } from './houses';
import type { Stage } from '../stage';
import { curb, pave, slab, streetTree } from './town';

const MID = { x: (SQUARE.x0 + SQUARE.x1) / 2, z: (SQUARE.z0 + SQUARE.z1) / 2 };
/** its floor reaches this far from the middle, clear of the road on the inside of the corners, and stands this high (m) */
const FLOOR_M = (SQUARE.x1 - SQUARE.x0) / 2 - 6.6;
const FLOOR_UP_M = 0.14;
const TILE_M = 9.6;
const BAND = '#a59a86';
const BAND_M = 0.7;

const STONE = ['#e6dcc8', '#d3c7af', '#c2b59b'];
const CYL16 = cyl(16);
/** a bowl: narrow at the foot */
const BOWL = new THREE.CylinderGeometry(0.5, 0.21, 1, 16).translate(0, 0.5, 0);
/** a rounded stone rim, 1 m across */
const RIM = new THREE.LatheGeometry([[0.45, -0.1], [0.5, -0.12], [0.512, 0.02], [0.5, 0.14], [0.45, 0.14]].map(([x, y]) => new THREE.Vector2(x, y)), 16);
/** carved in ribs, light and dark by turns */
const FLUTED: Paint = (x, y, z) => (y > 0.98 ? STONE[0] : Math.floor(((Math.atan2(z, x) + Math.PI) / TURN) * 16) % 2 ? STONE[0] : STONE[2]);
const CHILD = 0.68;
const TURN = Math.PI * 2;

export function buildSquare(stage: Stage) {
  const { lake, dusk } = stage.o;
  const rand = rng(337);
  const floor = new Kit();
  const y = lake.townY + FLOOR_UP_M;
  const [xs, zs] = [MID.x, MID.z].map((m): [number, number] => [m - FLOOR_M, m + FLOOR_M]);
  slab(floor, lake.townY, xs, zs, '#cfc5b0', FLOOR_UP_M - 0.05);
  // broad flagstones in two shades, with a band of setts between them and a ring of it round the fountain
  pave(floor, 'flags', '#d8cfbc', y - 0.02, xs, zs);
  for (let i = -4; i <= 4; i++)
    for (let j = -4; j <= 4; j++) {
      if ((i + j) % 2) continue;
      const [x, z] = [MID.x + i * TILE_M, MID.z + j * TILE_M];
      pave(floor, 'flags', '#c4b69b', y, [x - TILE_M / 2, x + TILE_M / 2], [z - TILE_M / 2, z + TILE_M / 2]);
    }
  for (let i = -4; i < 4; i++) {
    const [x, z] = [MID.x + (i + 0.5) * TILE_M, MID.z + (i + 0.5) * TILE_M];
    pave(floor, 'setts', BAND, y + 0.02, [x - BAND_M / 2, x + BAND_M / 2], zs);
    pave(floor, 'setts', BAND, y + 0.02, xs, [z - BAND_M / 2, z + BAND_M / 2]);
  }
  face(floor, { of: 'setts', color: BAND }, fitted(new THREE.RingGeometry(11.5, 14.6, 48).rotateX(-Math.PI / 2)), { x: MID.x, y: y + 0.04, z: MID.z });
  for (const s of [-1, 1]) {
    const edge = (m: number): [number, number] => [m + s * FLOOR_M - 0.2, m + s * FLOOR_M + 0.2];
    curb(floor, lake.townY, edge(MID.x), zs, FLOOR_UP_M + 0.04);
    curb(floor, lake.townY, xs, edge(MID.z), FLOOR_UP_M + 0.04);
  }
  stage.put(floor.build(stage.closed), { casts: false });

  // everything else is placed from the middle of the floor
  const [solid, lit, small] = [new Kit(), new Kit(), new Kit()];
  for (const k of [solid, lit, small]) k.push(MID.x, lake.townY + FLOOR_UP_M, MID.z);
  fountain(solid, rand, dusk);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      for (const [x, z] of [[36, 36], [36, 24], [24, 36]]) {
        streetTree(solid, rand, sx * x, 0, sz * z, { size: 5, wide: 3, high: 0.7 });
      }
      solid.add(CYL8, '#2e3a40', { x: sx * 17, z: sz * 17, sx: 0.18, sy: 4.4, sz: 0.18 });
      (dusk ? lit : solid).add(BLOB, dusk ? '#ffd98a' : '#f4ecd2', { x: sx * 17, y: 4.6, z: sz * 17, sx: 0.8, sy: 0.8, sz: 0.8 });
    }
  for (const [x, z, ry] of [[0, 15.5, 0], [0, -15.5, 0], [15.5, 0, Math.PI / 2], [-15.5, 0, Math.PI / 2]]) solid.add(BOX, '#7a5a40', { x, y: 0.35, z, ry, sx: 3.4, sy: 0.14, sz: 0.6 });

  const list: Person[] = [];
  const feet = lake.townY + FLOOR_UP_M + 0.12;
  const add: Add = (x, z, { up = 0, to, ...p } = {}) =>
    list.push({ x: MID.x + x, y: feet + up, z: MID.z + z, ry: rand() * TURN, ...(to && { to: { x: MID.x + to[0], y: feet, z: MID.z + to[1] } }), ...p });
  market(solid, rand, add);
  cafe(small, rand, add);
  crowd(small, rand, add);
  stage.put(solid.build(stage.solid));
  stage.putLights(lit.build(stage.glow));
  stage.put(small.build(stage.solid), { within: { ...MID, m: 420 } });
  stage.people(list, 71);
}

/** Someone at a spot from the middle of the square, `up` off the floor, strolling to another if there is one. */
type Add = (x: number, z: number, p?: Partial<Omit<Person, 'x' | 'y' | 'z' | 'to'>> & { up?: number; to?: [number, number] }) => void;
/** facing one spot from another, give or take a little */
const facing = (rand: () => number, x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z) + (rand() - 0.5) * 0.5;

/** Two steps, a basin 19 m across, two bowls, and a jet 12 m high. */
function fountain(k: Kit, rand: () => number, dusk: boolean) {
  const wet = dusk ? '#8d9cc0' : '#5bb8d6';
  const foam = dusk ? ['#f0dce8', '#c9b3d6'] : ['#ffffff', '#dff3fa', '#bfe5f2'];
  drum(k, STONE[2], 24, 0.22, {}, 24, 16);
  drum(k, STONE[1], 21.6, 0.22, { y: 0.22 }, 21.6, 16);
  // the basin, with pilasters round it and a smooth rim to sit on
  drum(k, STONE[1], 18.4, 0.95, { y: 0.44 }, 18.4, 16);
  k.add(RIM, STONE[0], { y: 1.32, sx: 18.8, sy: 1, sz: 18.8 });
  k.add(RIM, STONE[2], { y: 0.42, sx: 19, sy: 1, sz: 19 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TURN;
    block(k, STONE[0], 0.8, 0.86, 0.4, { x: Math.sin(a) * 9.16, y: 0.5, z: Math.cos(a) * 9.16, ry: a });
  }
  k.add(CYL16, wet, { y: 1.3, sx: 17, sy: 0.12, sz: 17 });
  drum(k, STONE[1], 3.2, 2.2, { y: 1.3 }, 4, 16);
  k.add(BOWL, FLUTED, { y: 3.3, sx: 9.4, sy: 1.3, sz: 9.4 });
  k.add(CYL16, wet, { y: 4.52, sx: 8.6, sy: 0.12, sz: 8.6 });
  k.add(RIM, STONE[0], { y: 4.56, sx: 9.6, sy: 0.9, sz: 9.6 });
  drum(k, STONE[1], 1.5, 2.1, { y: 4.5 }, 2.1, 12);
  k.add(BOWL, FLUTED, { y: 6.4, sx: 4.6, sy: 0.9, sz: 4.6 });
  k.add(CYL12, wet, { y: 7.22, sx: 4.1, sy: 0.1, sz: 4.1 });
  k.add(RIM, STONE[0], { y: 7.24, sx: 4.75, sy: 0.7, sz: 4.75 });
  // the jet
  k.add(CONE8, foam[0], { y: 7.2, sx: 0.9, sy: 5.2, sz: 0.9 });
  for (let i = 0; i < 10; i++) {
    const [a, r] = [rand() * TURN, rand() * 0.9];
    k.add(BLOB, pick(rand, foam), { x: Math.cos(a) * r, y: 9 + rand() * 3.4, z: Math.sin(a) * r, sx: 0.5, sy: 0.6, sz: 0.5 });
  }
  // water falling off the rim of each bowl
  const curtain = (r: number, top: number, bottom: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TURN;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      k.add(BOX, pick(rand, foam), { x, y: bottom, z, ry: -a, sx: 0.12, sy: top - bottom, sz: ((TURN * r) / n) * (0.45 + rand() * 0.4) });
      if (i % 2) k.add(BLOB, foam[0], { x, y: bottom + 0.05, z, sx: 0.8, sy: 0.4, sz: 0.8 });
    }
  };
  curtain(2.32, 7.2, 4.6, 14);
  curtain(4.75, 4.5, 1.4, 26);
  // arcs in from the edge of the basin
  const ARCS = 12;
  const BITS = 7;
  for (let i = 0; i < ARCS; i++) {
    const a = (i / ARCS) * TURN;
    const at = (u: number) => new THREE.Vector3(Math.cos(a) * (8.3 - u * 2.9), 1.5 + 9 * u * (1 - u), Math.sin(a) * (8.3 - u * 2.9));
    for (let j = 0; j < BITS; j++) k.tube(CYL8, pick(rand, foam), at(j / BITS), at((j + 1) / BITS), 0.16);
  }
}

/** Stalls under striped awnings, a stallholder behind each and customers in front. */
function market(k: Kit, rand: () => number, add: Add) {
  for (let i = 0; i < 5; i++) {
    const [x, z] = [-20 + i * 10, 37];
    for (const dx of [-1.6, 1.6]) for (const dz of [-1.2, 1.2]) k.add(BOX, '#6b4a33', { x: x + dx, z: z + dz, sx: 0.12, sy: 2.4, sz: 0.12 });
    k.add(BOX, '#8a6a4c', { x, z, sx: 3.4, sy: 0.95, sz: 1.8 });
    for (let s = 0; s < 6; s++) {
      k.add(BOX, s % 2 ? '#f6f0e2' : AWNINGS[i], { x: x - 1.75 + s * 0.7, y: 2.45, z, rx: 0.16, sx: 0.7, sy: 0.1, sz: 3.6 });
      k.add(BLOB, pick(rand, ['#d9483b', '#e8b23a', '#5f9f4c', '#e07a4a']), { x: x - 1.3 + s * 0.52, y: 1.1, z, sx: 0.5, sy: 0.4, sz: 0.9 });
    }
    add(x, 38.6, { ry: Math.PI });
    for (let j = 0, n = 2 + Math.floor(rand() * 3); j < n; j++) add(x - 1.5 + j * 1.1, 34.6 - rand() * 1.6, { ry: (rand() - 0.5) * 0.9 });
  }
}

/** Tables under parasols, with people sitting at them. */
function cafe(k: Kit, rand: () => number, add: Add) {
  for (let i = 0; i < 6; i++) {
    const [x, z] = [-19 + i * 7.6, -34 + (i % 2) * 4.5];
    k.add(CYL8, '#f3ecdd', { x, y: 0.72, z, sx: 1.3, sy: 0.08, sz: 1.3 });
    k.add(CYL8, '#8a8276', { x, z, sx: 0.12, sy: 2.6, sz: 0.12 });
    k.add(CONE8, i % 2 ? '#d9483b' : '#f2efe6', { x, y: 2.3, z, sx: 3.4, sy: 0.8, sz: 3.4 });
    for (let j = 0, n = 2 + Math.floor(rand() * 3); j < n; j++) {
      const a = (j / n) * TURN + i;
      const [cx, cz] = [Math.cos(a) * 1.25, Math.sin(a) * 1.25];
      k.add(BOX, '#6b4a33', { x: x + cx, z: z + cz, sx: 0.45, sy: 0.45, sz: 0.45 });
      add(x + cx, z + cz, { up: 0.32, ry: facing(rand, cx, cz, 0, 0), pose: 'sit' });
    }
  }
}

/** Everyone else: round the fountain, listening to a busker, buying balloons, talking, strolling, and cheering you on. */
function crowd(k: Kit, rand: () => number, add: Add) {
  // looking at the fountain, or sitting on its steps with their backs to it
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * TURN + rand() * 0.2;
    const sit = rand() < 0.4;
    const r = sit ? 11.2 : 13 + rand() * 2.5;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    if (sit) add(x, z, { ry: facing(rand, 0, 0, x, z), pose: 'sit' });
    else add(x, z, { ry: facing(rand, x, z, 0, 0), size: rand() < 0.3 ? CHILD : 1, does: rand() < 0.15 ? 'jump' : undefined });
  }
  // a busker, and people stopped to listen
  add(-25, -4, { ry: Math.PI / 2, shirt: '#39435c' });
  for (let i = 0; i < 13; i++) {
    const a = -1.1 + (i / 12) * 2.2 + (rand() - 0.5) * 0.1;
    const r = 4.5 + rand() * 2;
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    add(-25 + x, -4 + z, { ry: facing(rand, x, z, 0, 0), size: rand() < 0.2 ? CHILD : 1 });
  }
  // a balloon seller with children, and pigeons
  add(22, 6, { shirt: '#f6f1e4' });
  for (let i = 0; i < 9; i++) {
    const b = new THREE.Vector3(22 + (rand() - 0.5) * 1.5, 3.2 + rand() * 1.3, 6 + (rand() - 0.5) * 1.5);
    k.add(BLOB, AWNINGS[i % 4], { x: b.x, y: b.y, z: b.z, sx: 0.55, sy: 0.7, sz: 0.55 });
    k.tube(BOX, '#8a8276', new THREE.Vector3(22.3, 1.2, 6), b.setY(b.y - 0.3), 0.02);
  }
  for (let i = 0; i < 3; i++) add(23.5 + rand() * 1.5, 5 + i, { size: 0.65, ry: -Math.PI / 2, does: 'jump' });
  for (let i = 0; i < 26; i++) {
    const [a, r] = [rand() * TURN, rand() * 3.5];
    k.add(BLOB, pick(rand, ['#8d95a3', '#6f7888', '#c9ccd2']), { x: 16 + Math.cos(a) * r, y: 0.12, z: -17 + Math.sin(a) * r, ry: a, sx: 0.2, sy: 0.2, sz: 0.36 });
  }
  // twos and threes talking
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TURN + 0.4;
    const [gx, gz] = [Math.cos(a) * (22 + rand() * 6), Math.sin(a) * (20 + rand() * 6)];
    for (let j = 0, n = 2 + Math.floor(rand() * 2); j < n; j++) {
      const b = (j / n) * TURN + i;
      add(gx + Math.cos(b) * 0.8, gz + Math.sin(b) * 0.8, { ry: facing(rand, Math.cos(b), Math.sin(b), 0, 0) });
    }
  }
  // strolling round the fountain, and across
  for (let i = 0; i < 14; i++) add(0, 0, { round: { ...MID, r: 17 + rand() * 10, dir: rand() < 0.5 ? 1 : -1 }, speed: 0.9 + rand() * 0.6 });
  for (let i = 0; i < 8; i++) {
    const x = -30 + i * 8.5;
    add(x, -40, { to: [x + (rand() - 0.5) * 12, -26], speed: 0.9 + rand() * 0.5 });
  }
  // along each side of the square, by the curb: outwards, and which way along it they stand
  for (const [x, z, ry, dx, dz] of [
    [-42, -20, -Math.PI / 2, 0, 1],
    [-42, 6, -Math.PI / 2, 0, 1],
    [-10, -42, Math.PI, 1, 0],
    [18, -42, Math.PI, 1, 0],
    [42, -12, Math.PI / 2, 0, 1],
    [42, 16, Math.PI / 2, 0, 1],
    [8, 42, 0, 1, 0],
    [-22, 42, 0, 1, 0],
  ])
    for (let j = 0; j < 3; j++) add(x + dx * j * 1.1, z + dz * j * 1.1, { ry, does: 'cheer', size: rand() < 0.25 ? CHILD : 1 });
}
