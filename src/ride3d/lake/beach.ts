/**
 * The beach on the south shore, and the row of hotels and cafés across the road from it. Everything is placed by how
 * far `along` the road from the middle of the beach it is, and how far `out` right of it, toward the water.
 */
import * as THREE from 'three';
import { routeAt } from '../../game/routes';
import { BLOB, BOX, CONE8, CYL8, Kit, pick, PRISM, rng } from '../kit';
import { Sweep } from '../sweep';
import { boat, HULLS, sailingBoat } from './boats';
import type { Person } from '../folk';
import { pane, quoins, shopFront } from '../openings';
import { block } from '../walls';
import { AWNINGS, house, Houses } from './houses';
import { HOTELS_HALF_M } from './land';
import type { Stage } from '../stage';

const BRIGHT = ['#e8483f', '#2f7fd0', '#f2b632', '#2fb0a8', '#e87aa4', '#f08a3c'];
const PASTEL = ['#f6d9c0', '#f4e3b4', '#cfe3df', '#f2c9c4', '#dfe6c8', '#fbf3e2'];
const WHITE = '#f6f1e4';
const PLANK = '#c79f6d';
const PALM_LEAVES = ['#4f9a45', '#5fae4c', '#3f8a40'];
const TURN = Math.PI * 2;
const CHILD = 0.68;
/** the boardwalk's outline, from the road's edge to the sand: [right of the road, up from it] (m) */
const BOARDWALK_HALF_M = 225;
const BOARDWALK: [number, number][] = [[5.6, -1.4], [5.6, -0.1], [10.6, -0.12], [10.6, -2.4]];
/** the paved front of the hotels, on the other side */
const FRONT: [number, number][] = [[-5.4, -1.4], [-5.4, -0.1], [-30, -0.14], [-30, -2.4]];
/** where the pier leaves the beach, and the volleyball court */
const PIER = 95;
const COURT = { along: -100, out: 32 };

interface Spot {
  x: number;
  y: number;
  z: number;
}

/** What the parts of the beach share. */
interface Shore {
  stage: Stage;
  rand: () => number;
  /** the way the road faces there: toward the water, for a thing's front (local +z) */
  lakeward: number;
  /** a spot on the ground, on the road's level (or `up` from it), and on the water */
  sand: (along: number, out: number) => Spot;
  paved: (along: number, out: number, up?: number) => Spot;
  afloat: (along: number, out: number, up?: number) => Spot;
  /** everyone there */
  list: Person[];
  /** one mesh for all but the sunshades */
  kit: Kit;
}

export function buildBeach(stage: Stage) {
  const { route, lake, ground } = stage.o;
  const mid = routeAt(route, lake.beachD);
  // the road is straight along here
  const at = (along: number, out: number) => ({ x: mid.x + mid.dx * along - mid.dz * out, z: mid.z + mid.dz * along + mid.dx * out });
  const shore: Shore = {
    stage,
    rand: rng(347),
    lakeward: Math.atan2(-mid.dz, mid.dx),
    sand: (along, out) => {
      const { x, z } = at(along, out);
      return { x, y: ground(x, z), z };
    },
    paved: (along, out, up = -0.12) => ({ ...at(along, out), y: routeAt(route, lake.beachD + along).y + up }),
    afloat: (along, out, up = 0) => ({ ...at(along, out), y: lake.level + up }),
    list: [],
    kit: new Kit(),
  };
  boardwalk(shore);
  sunbathers(shore);
  volleyball(shore);
  huts(shore);
  bathers(shore);
  pier(shore);
  boats(shore);
  hotels(shore);
  stage.put(shore.kit.build(stage.solid));
  stage.people(shore.list, 74);
}

/** Paving or planks along the road, closed at both ends. */
function deck({ stage }: Shore, half: number, outline: [number, number][], colors: string[]) {
  const { route, lake } = stage.o;
  const sweep = new Sweep({ at: (d) => routeAt(route, d) });
  const [from, to] = [lake.beachD - half, lake.beachD + half];
  sweep.carry(from, to, outline, colors, 5);
  for (const d of [from, to]) {
    const { y } = routeAt(route, d);
    const [a, b, c, e] = outline.map(([l, up]) => sweep.point(d, l, y + up));
    sweep.face(a, e, b, c, colors[0]);
  }
  stage.put(sweep.build(stage.solid), { casts: false });
}

function boardwalk(shore: Shore) {
  const { kit, paved, sand, rand, list } = shore;
  deck(shore, BOARDWALK_HALF_M, BOARDWALK, ['#b08a5c', PLANK, '#8a6a4c']);
  const rail = (along: number, up: number) => {
    const p = paved(along, 10.4, up);
    return new THREE.Vector3(p.x, p.y, p.z);
  };
  const end = BOARDWALK_HALF_M - 3;
  for (let along = -end; along <= end; along += 6) {
    kit.add(BOX, '#f3ecdd', { ...paved(along, 10.4), sx: 0.12, sy: 1, sz: 0.12 });
    if (along < end) kit.tube(BOX, '#f3ecdd', rail(along, 0.82), rail(along + 6, 0.82), 0.1);
  }
  for (let along = -210; along <= 210; along += 30) if (Math.abs(along) > 12) palm(kit, rand, sand(along, 12.2), 6.5 + rand() * 2.5);
  for (let i = 0; i < 14; i++) {
    const along = -210 + rand() * 360;
    list.push({ ...paved(along, 9), ry: 0, to: paved(along + 40 + rand() * 40, 9), speed: 1 + rand() * 0.5 });
  }
}

/** Parasols in loose rows, with towels, loungers and people under them. */
function sunbathers({ stage, sand, rand, lakeward, list }: Shore) {
  const shades = new Kit();
  for (let row = 0; row < 4; row++)
    for (let along = -205; along < 205; along += 11 + rand() * 7) {
      const out = 22 + row * 8 + (rand() - 0.5) * 4;
      const onCourt = Math.abs(along - COURT.along) < 18 && out < COURT.out + 12;
      if (onCourt || Math.abs(along - PIER) < 5 || rand() < 0.14) continue;
      const { x, y, z } = sand(along, out);
      shades.add(CYL8, '#f3ecdd', { x, y, z, sx: 0.08, sy: 2.3, sz: 0.08, rz: 0.08 });
      shades.add(CONE8, pick(rand, BRIGHT), { x: x - 0.15, y: y + 1.95, z, rz: 0.08, sx: 2.9, sy: 0.7, sz: 2.9 });
      shades.add(CONE8, '#fff8ea', { x: x - 0.16, y: y + 2.22, z, rz: 0.08, sx: 1.75, sy: 0.46, sz: 1.75 });
      for (const side of [-1.3, 1.3]) {
        if (rand() < 0.15) continue;
        const p = sand(along + side, out + 0.4);
        const bed = rand() < 0.4;
        shades.add(BOX, bed ? WHITE : pick(rand, BRIGHT), { ...p, y: p.y - (bed ? 0 : 0.03), ry: lakeward, rx: 0.1, sx: 0.85, sy: bed ? 0.3 : 0.08, sz: 2 });
        const y = p.y + (bed ? 0.28 : 0.04);
        const luck = rand();
        if (luck < 0.5) list.push({ ...sand(along + side, out - 0.35), y: y + 0.06, ry: lakeward, pose: 'lie' });
        else if (luck < 0.8) list.push({ ...p, y, ry: lakeward + (rand() - 0.5) * 0.6, pose: 'sit' });
      }
    }
  // too small to see from across the lake
  const { x, z } = sand(0, 0);
  stage.put(shades.build(stage.solid), { within: { x, z, m: 1100 } });
}

function volleyball({ kit, sand, rand, lakeward, list }: Shore) {
  const { along, out } = COURT;
  const net = sand(along, out);
  for (const e of [-4.6, 4.6]) kit.add(CYL8, '#6b4a33', { ...sand(along, out + e), sx: 0.14, sy: 2.7, sz: 0.14 });
  kit.add(BOX, WHITE, { ...net, y: net.y + 1.6, ry: lakeward, sx: 0.05, sy: 0.9, sz: 9.2 });
  kit.add(BLOB, '#f2d14a', { x: net.x + 2.4, y: net.y + 4, z: net.z + 1, sx: 0.45, sy: 0.45, sz: 0.45 });
  for (const [da, dout] of [[-3, -2.4], [-6, 2], [-2.5, 2.2], [3, -2], [6.4, 0.6], [2.6, 2.6]]) list.push({ ...sand(along + da, out + dout), ry: lakeward - Math.sign(da) * (Math.PI / 2), does: 'jump' });
  for (let i = 0; i < 7; i++) list.push({ ...sand(along - 6 + i * 2, out - 6.6 + rand()), ry: lakeward + (rand() - 0.5) * 0.8, pose: rand() < 0.5 ? 'sit' : undefined });
}

/** The lifeguard's chair, a row of beach huts, an ice-cream kiosk with its queue, and boards for hire. */
function huts({ kit, sand, rand, lakeward, list }: Shore) {
  const chair = sand(30, 50);
  kit.push(chair.x, chair.y, chair.z, lakeward);
  for (const x of [-0.9, 0.9]) for (const z of [-0.9, 0.9]) kit.add(BOX, WHITE, { x, z, y: -0.3, sx: 0.16, sy: 3, sz: 0.16 });
  kit.add(BOX, WHITE, { y: 2.6, sx: 2.4, sy: 0.14, sz: 2.4 });
  kit.add(BOX, BRIGHT[0], { y: 2.7, z: -0.5, sx: 2, sy: 1.1, sz: 1.2 });
  kit.add(BOX, BRIGHT[0], { y: 4.7, sx: 2.6, sy: 0.14, sz: 2.6 });
  for (const x of [-1.1, 1.1]) kit.add(BOX, WHITE, { x, y: 2.7, z: -1, sx: 0.1, sy: 2, sz: 0.1 });
  kit.pop();
  list.push({ ...chair, y: chair.y + 3.7, ry: lakeward, pose: 'sit', shirt: BRIGHT[0] });

  for (let i = 0; i < 11; i++) {
    const p = sand(142 + i * 5.2, 18);
    kit.push(p.x, p.y - 0.1, p.z, lakeward);
    kit.add(BOX, BRIGHT[i % 6], { y: -0.6, sx: 3, sy: 3.2, sz: 3 });
    kit.add(PRISM, WHITE, { y: 2.6, ry: Math.PI / 2, sx: 3.5, sy: 1.2, sz: 3.5 });
    kit.add(BOX, WHITE, { z: 1.51, sx: 1.1, sy: 2.1, sz: 0.06 });
    kit.pop();
  }

  const kiosk = sand(-30, 17.5);
  kit.push(kiosk.x, kiosk.y, kiosk.z, lakeward);
  kit.add(BOX, '#f8c9d8', { y: -0.5, sx: 4.6, sy: 3.2, sz: 3 });
  kit.add(BOX, '#39435c', { y: 1.1, z: 1.51, sx: 3.4, sy: 1.1, sz: 0.06 });
  for (let i = 0; i < 8; i++) kit.add(BOX, i % 2 ? '#fff8ea' : BRIGHT[0], { x: -2.1 + i * 0.6, y: 2.4, z: 2.1, rx: 0.3, sx: 0.6, sy: 0.1, sz: 1.6 });
  // a giant cone on the roof
  kit.add(CONE8, '#d9a35c', { y: 5.1, rx: Math.PI, sx: 1, sy: 1.7, sz: 1 });
  kit.add(BLOB, '#fff4e0', { y: 5.4, sx: 1.35, sy: 1.3, sz: 1.35 });
  kit.pop();
  for (let i = 0; i < 7; i++) list.push({ ...sand(-30 + (rand() - 0.5) * 0.7, 20.6 + i * 1.05), ry: lakeward + Math.PI, size: rand() < 0.35 ? CHILD : 1 });

  for (let i = 0; i < 9; i++) {
    const p = sand(62 + i * 1.5, 19);
    kit.add(BLOB, BRIGHT[i % 6], { ...p, y: p.y + 1.1, ry: lakeward, rx: -0.25, sx: 0.75, sy: 2.7, sz: 0.14 });
  }
}

/** Children at the water's edge, people walking along it, and swimmers, with a raft and a line of buoys. */
function bathers({ kit, sand, afloat, rand, lakeward, list }: Shore) {
  for (let i = 0; i < 12; i++) list.push({ ...sand(-190 + rand() * 380, 55 + rand() * 4), ry: rand() * TURN, size: 0.62 + rand() * 0.12, does: rand() < 0.6 ? 'jump' : undefined });
  for (let i = 0; i < 12; i++) {
    const along = -200 + rand() * 330;
    list.push({ ...sand(along, 55 + rand() * 3), ry: 0, to: sand(along + 35 + rand() * 40, 56), speed: 0.8 + rand() * 0.5 });
  }
  for (let i = 0; i < 30; i++) list.push({ ...afloat(-180 + rand() * 330, 66 + rand() ** 1.5 * 34), ry: rand() * TURN, pose: 'swim' });

  kit.add(BOX, '#d8b27c', { ...afloat(-55, 92, 0.1), ry: lakeward, sx: 6, sy: 0.4, sz: 5 });
  for (let i = 0; i < 4; i++) list.push({ ...afloat(-55 + (rand() - 0.5) * 4, 92 + (rand() - 0.5) * 3, 0.5), ry: rand() * TURN, pose: rand() < 0.4 ? 'sit' : undefined, does: rand() < 0.5 ? 'jump' : undefined });
  for (let i = 0; i <= 32; i++) {
    const along = -215 + i * 9;
    // curving in to the beach at both ends
    const out = 110 - Math.max(0, Math.abs(along + 67) - 138) * 3;
    kit.add(BLOB, i % 2 ? WHITE : BRIGHT[0], { ...afloat(along, out, 0.1), sx: 0.8, sy: 0.7, sz: 0.8 });
  }
}

/** Out over the water with a pavilion on the end, boats tied up along it and people strolling and sitting there. */
function pier({ kit, afloat, rand, lakeward, list }: Shore) {
  const UP = 1.35;
  const p = afloat(PIER, 88);
  kit.push(p.x, p.y, p.z, lakeward);
  kit.add(BOX, PLANK, { y: 1.1, sx: 3.2, sy: 0.25, sz: 74 });
  kit.add(BOX, PLANK, { y: 1.1, z: 40, sx: 14, sy: 0.25, sz: 9 });
  for (let z = -34; z < 44; z += 6) for (const x of [-1.4, 1.4]) kit.add(BOX, '#7d5e41', { x, y: -3.6, z, sx: 0.3, sy: 4.7, sz: 0.3 });
  kit.add(CYL8, '#fff8ea', { z: 40, y: UP, sx: 5, sy: 2.4, sz: 5 });
  kit.add(CONE8, BRIGHT[1], { z: 40, y: UP + 2.4, sx: 6.6, sy: 2, sz: 6.6 });
  kit.pop();
  for (let i = 0; i < 8; i++) list.push({ ...afloat(PIER - 1 + rand() * 2, 56 + rand() * 10, UP), ry: 0, to: afloat(PIER - 1 + rand() * 2, 90 + rand() * 28, UP), speed: 0.9 + rand() * 0.4 });
  for (let i = 0; i < 5; i++) list.push({ ...afloat(PIER - 5 + rand() * 10, 131, UP), ry: lakeward, pose: 'sit' });
  for (let out = 66; out < 120; out += 8)
    for (const side of [-1, 1]) if (rand() < 0.75) boat(kit, { ...afloat(PIER + side * 4.6, out), ry: lakeward + (Math.PI / 2) * side, long: 5.5 + rand() * 1.5, hull: pick(rand, HULLS) });
}

/** Pedalos and paddle boards close in, and a crowd of sails beyond. */
function boats({ stage, kit, afloat, rand, list }: Shore) {
  const { lake, low } = stage.o;
  for (let i = 0; i < 9; i++) {
    const p = afloat(-230 + i * 58 + rand() * 20, 122 + rand() * 30);
    if (i % 3 === 2) {
      kit.add(BLOB, pick(rand, BRIGHT), { ...p, y: p.y + 0.1, ry: rand() * 3, sx: 0.9, sy: 0.24, sz: 3.6 });
      list.push({ ...p, y: p.y + 0.2, ry: rand() * TURN });
      continue;
    }
    const ry = rand() * TURN;
    kit.push(p.x, p.y, p.z, ry);
    for (const x of [-0.8, 0.8]) kit.add(BOX, pick(rand, BRIGHT), { x, sx: 0.6, sy: 0.6, sz: 3.6 });
    kit.add(BOX, WHITE, { y: 0.5, sx: 2, sy: 0.3, sz: 2 });
    kit.pop();
    // side by side, facing forwards
    for (const x of [-0.45, 0.45]) list.push({ x: p.x + Math.cos(ry) * x, y: p.y + 0.8, z: p.z - Math.sin(ry) * x, ry, pose: 'sit' });
  }
  for (let i = 0, n = 0; i < 300 && n < (low ? 18 : 34); i++) {
    const at = afloat((rand() - 0.5) * 760, 160 + rand() ** 1.3 * 330);
    if (lake.edge(at.x, at.z) > -60) continue;
    n++;
    sailingBoat(kit, rand, at);
  }
}

/** A small hotel, guest houses, cafés and shops, set back behind a paved front. */
function hotels(shore: Shore) {
  const { stage, kit, paved, rand, lakeward, list } = shore;
  const { dusk } = stage.o;
  deck(shore, HOTELS_HALF_M, FRONT, ['#ddd4c2', '#cfc4ae', '#a89f8e']);
  const row = new Houses();
  const HOUSES: [along: number, wide: number, floors: number, shop: boolean][] = [
    [-112, 11, 2, true],
    [-96, 9, 3, false],
    [-78, 10, 2, true],
    [48, 10, 2, true],
    [66, 9, 3, false],
    [84, 11, 3, true],
    [108, 10, 2, false],
  ];
  for (const [along, wide, floors, shop] of HOUSES) {
    const p = paved(along, -15.5, -0.15);
    row.push(p.x, p.y, p.z, lakeward);
    const sides = house(row, rand, dusk, { wide, deep: 10, floors, shop, walls: PASTEL });
    row.pop();
    sides([-1, 1]);
  }
  const h = paved(-14, -17, -0.15);
  row.push(h.x, h.y, h.z, lakeward);
  hotel(row, rand, dusk);
  row.pop();
  hotelSign(stage, h, lakeward);
  const mid = paved(0, 0);
  stage.putHouses(row, mid.x, mid.z);

  for (const along of [-60, -45, 22, 34, 120]) palm(kit, rand, paved(along, -11, -0.15), 6 + rand() * 2);
  // café tables out front, in two groups, and people at them
  for (let i = 0; i < 8; i++) {
    const p = paved(-122 + (i % 4) * 5 + (i > 3 ? 160 : 0), -11.5, -0.15);
    kit.add(CYL8, '#f3ecdd', { ...p, y: p.y + 0.72, sx: 1.2, sy: 0.08, sz: 1.2 });
    kit.add(CYL8, '#8a8276', { ...p, sx: 0.1, sy: 2.5, sz: 0.1 });
    kit.add(CONE8, BRIGHT[i % 6], { ...p, y: p.y + 2.2, sx: 3, sy: 0.7, sz: 3 });
    for (let j = 0; j < 3; j++) {
      const a = j * 2.1 + i;
      const [x, z] = [Math.cos(a), Math.sin(a)];
      list.push({ x: p.x + x * 1.2, y: p.y + 0.4, z: p.z + z * 1.2, ry: Math.atan2(-x, -z), pose: 'sit' });
    }
  }
  for (let i = 0; i < 10; i++) {
    const along = -115 + rand() * 170;
    list.push({ ...paved(along, -9.6, -0.15), ry: 0, to: paved(along + 30 + rand() * 30, -9.6, -0.15), speed: 1 + rand() * 0.4 });
  }
}

const HOTEL = { wide: 30, floors: 4, floorM: 3.3 };

/** Three floors of balconies over a lobby. The middle of its front is at the frame's origin, and it faces +z. */
function hotel(h: Houses, rand: () => number, dusk: boolean) {
  const { solid, lit, fine } = h;
  const { wide, floors, floorM } = HOTEL;
  const glass = '#4a6478';
  block(solid, '#fbf3e2', wide, 3 + floors * floorM, 13, { y: -3, z: -6.5 }, 'plaster');
  block(solid, '#c9bda4', wide + 0.1, floorM + 2.8, 13.1, { y: -3, z: -6.5 });
  // windows up its ends, and stone at the corners
  for (const e of [-1, 1] as const) {
    h.push((e * wide) / 2, 0, -6.5, (e * Math.PI) / 2);
    for (let floor = 1; floor < floors; floor++)
      for (const x of [-4.2, -1.4, 1.4, 4.2]) {
        const on = dusk && (floor * 7 + Math.round(x)) % 3 === 0;
        h.push(x, floor * floorM + 1.5, 0, 0);
        pane(fine, on ? lit : fine, 1.1, 1.6, { window: on ? '#ffd27a' : glass, trim: WHITE, shutters: '#5f9aa8', head: 'lintel' });
        h.pop();
      }
    h.pop();
    fine.push((e * wide) / 2, floorM, 0);
    quoins(fine, (floors - 1) * floorM - 0.1, '#e9dcc0', e);
    fine.pop();
  }
  solid.add(BOX, '#e3a08a', { y: floors * floorM, z: -5.8, sx: wide + 0.8, sy: 0.7, sz: 15.6 });
  for (let floor = 1; floor < floors; floor++) {
    const y = floor * floorM;
    solid.add(BOX, '#efe2c8', { y: y - 0.2, z: 0.8, sx: wide - 1, sy: 0.2, sz: 1.7 });
    fine.add(BOX, '#7fb7c4', { y, z: 1.6, sx: wide - 1, sy: 0.9, sz: 0.06 });
    for (let i = 0; i < 7; i++) {
      const x = -wide / 2 + 2.6 + i * 4.13;
      const on = dusk && rand() < 0.55;
      h.push(x, y + 1.2, 0, 0);
      pane(fine, on ? lit : fine, 1.8, 2.2, { window: on ? '#ffd27a' : glass, trim: WHITE });
      h.pop();
      fine.add(BOX, WHITE, { x: x + 2.06, y, z: 0.8, sx: 0.12, sy: 2.6, sz: 1.6 });
      if (rand() < 0.3) fine.add(BOX, pick(rand, AWNINGS), { x, y: y + 2.45, z: 0.8, rx: 0.3, sx: 2.4, sy: 0.08, sz: 1.5 });
    }
  }
  for (let i = 0; i < 6; i++) {
    h.push(-12 + i * 4.8, 0.05, 0.05, 0);
    shopFront(fine, dusk ? lit : fine, 3.7, 2.85, '#3f7f8c', dusk ? '#ffcf80' : glass);
    h.pop();
  }
  // a porch over the door
  solid.add(BOX, '#e3a08a', { y: 2.7, z: 1.6, sx: 8, sy: 0.25, sz: 3.4 });
  for (const x of [-3.6, 3.6]) solid.add(CYL8, WHITE, { x, z: 3, sx: 0.3, sy: 2.7, sz: 0.3 });
}

/** its name, standing on the roof */
function hotelSign(stage: Stage, { x, y, z }: Spot, ry: number) {
  const map = stage.picture(1024, 128, (g) => {
    g.fillStyle = stage.o.dusk ? '#ffe2a0' : '#c2543f';
    g.font = "700 96px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('HOTEL SILVERMERE', 512, 68);
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(20, 2.5), new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide }));
  sign.position.set(x + Math.sin(ry) * 0.2, y + HOTEL.floors * HOTEL.floorM + 2.1, z + Math.cos(ry) * 0.2);
  sign.rotation.y = ry;
  stage.group.add(sign);
}

/** A palm `high` meters tall, leaning a little, with eight fronds. */
function palm(k: Kit, rand: () => number, { x, y, z }: Spot, high: number) {
  const lean = rand() * TURN;
  const trunk = (u: number) => new THREE.Vector3(x + Math.cos(lean) * u * u * 1.3, y + u * high - 0.2, z + Math.sin(lean) * u * u * 1.3);
  for (let i = 0; i < 4; i++) k.tube(CYL8, i % 2 ? '#9a7a55' : '#8a6b48', trunk(i / 4), trunk((i + 1) / 4 + 0.02), 0.42 - i * 0.05);
  const top = trunk(1);
  for (let i = 0; i < 8; i++) k.add(FROND, pick(rand, PALM_LEAVES), { x: top.x, y: top.y, z: top.z, ry: -((i / 8) * TURN + lean) });
}
/** one frond, reaching out along +x: up a little, then drooping to a point */
const FROND = (() => {
  const g = new THREE.BufferGeometry();
  // [out, up, half its width]
  const [root, bend, tip] = [[0, 0, 0.12], [1.5, 0.55, 0.42], [3, -0.5, 0.06]];
  const piece = ([ax, ay, aw]: number[], [bx, by, bw]: number[]) => [ax, ay, -aw, ax, ay, aw, bx, by, -bw, ax, ay, aw, bx, by, bw, bx, by, -bw];
  g.setAttribute('position', new THREE.Float32BufferAttribute([...piece(root, bend), ...piece(bend, tip)], 3));
  g.computeVertexNormals();
  return g;
})();
