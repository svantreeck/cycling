/** Boats: sails out on the lake, those moored in the harbor (harbor.ts) and at the beach, and the steamer. */
import * as THREE from 'three/webgpu';
import { FALLS, lakeD, SQUARE } from '../../game/lakeLoop';
import { BLOB, BOX, CYL12, CYL8, Kit, pick, rng, shade, SLAB, WHEEL, type Col, type Xf } from '../kit';
import type { Stage } from '../stage';

export const HULLS = ['#ffffff', '#2f5f8a', '#b8432f', '#f1e6cc', '#3f7a68', '#7a4a32', '#e8b23a'];
const SAILS = ['#d9483b', '#e8b23a', '#2f7fb0', '#e07a4a', '#2fb0a8'];
/** along a hull 1 m long: how far from its middle (bow at +), half as wide as it is there, and the heights of its rail and its keel */
const RIBS: [number, number, number, number][] = [
  [-0.5, 0.115, 0.11, -0.01],
  [-0.3, 0.16, 0.1, -0.05],
  [0, 0.175, 0.095, -0.06],
  [0.25, 0.135, 0.105, -0.06],
  [0.42, 0.065, 0.122, -0.04],
  [0.55, 0.004, 0.14, 0.02],
];
/** the band under the rail, of the hull's height, and how deep the deck lies inside it */
const BAND = 0.02;
const DECK = 0.02;

/** faces between one line of points and the next */
function skin(lines: [number, number, number][][]) {
  const pos: number[] = [];
  for (let i = 0; i + 1 < lines.length; i++)
    for (let j = 0; j + 1 < lines[i].length; j++) {
      const [a, b, c, d] = [lines[i][j], lines[i][j + 1], lines[i + 1][j], lines[i + 1][j + 1]];
      pos.push(...a, ...b, ...c, ...b, ...d, ...c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
/** Part of the sides of a boat 1 m long: from one line along it to the next, on both sides, and its flat stern. */
const strake = (from: Line, to: Line) =>
  [1, -1].map((e) => skin([RIBS[0], ...RIBS].map((rib, i) => [from, to].map((line) => line(...rib)).map(([x, y]) => [i ? e * x : 0, y, rib[0]] as [number, number, number]))));
type Line = (z: number, half: number, top: number, keel: number) => [number, number];
const RAIL: Line = (_z, half, top) => [half, top];
const UNDER_RAIL: Line = (_z, half, top) => [half * 0.99, top - BAND];
const WATERLINE: Line = (_z, half) => [half * 0.93, 0.03];
const BILGE: Line = (_z, half, _top, keel) => [half * 0.62, keel * 0.6];
const KEEL: Line = (_z, _half, _top, keel) => [0, keel];
const [BANDS, SIDES, BOTTOM] = [strake(RAIL, UNDER_RAIL), strake(UNDER_RAIL, WATERLINE), [...strake(WATERLINE, BILGE), ...strake(BILGE, KEEL)]];
const DECKING = skin(RIBS.map(([z, half, top]) => [[half, top - DECK, z], [-half, top - DECK, z]]));
/** the mole goes out from the promenade here (harbor.ts) */
export const MOLE_D = lakeD(SQUARE.x0, -150);
/** a rope or a wire */
export const LINE = new THREE.CylinderGeometry(0.5, 0.5, 1, 3).translate(0, 0.5, 0);
/** the wind: which way the boats under sail are heading, give or take */
const HEADING = 0.6;

function sailShape(...corners: [number, number, number][]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flat(), 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([1, 0, 0, 1, 0, 0, 1, 0, 0], 3));
  return g;
}
/** the mainsail and the jib of a boat 1 m long */
const MAIN = sailShape([0, 1.32, 0.06], [0, 0.2, 0.05], [0.12, 0.2, -0.5]);
const JIB = sailShape([0, 1.135, 0.1], [0, 0.18, 0.12], [0.08, 0.18, 0.6]);

export interface BoatSpec {
  x: number;
  /** the height of the water */
  y: number;
  z: number;
  ry: number;
  /** m */
  long: number;
  hull: string;
  /** none, if its sails are down */
  sail?: string;
  /** seen from close by: with its rigging, windows, fenders and the sail along its boom */
  near?: boolean;
}

function hullOf(k: Kit, hull: Col, deck: Col, size: Xf, band: Col = hull === '#ffffff' ? '#2f5f8a' : '#f6f1e4') {
  for (const [part, color] of [[BANDS, band], [SIDES, hull], [BOTTOM, '#8c3a30']] as const) for (const g of part) k.add(g, color, size);
  k.add(DECKING, deck, size);
}

/** A sailing boat, bow toward +z. */
export function boat(k: Kit, { x, y, z, ry, long, hull, sail, near }: BoatSpec) {
  k.push(x, y, z, ry);
  hullOf(k, hull, '#c79a68', { sx: long, sy: long, sz: long });
  const roof = long * 0.15;
  k.add(BOX, '#f3ecdc', { y: long * 0.075, z: long * 0.02, sx: long * 0.2, sy: roof - long * 0.075, sz: long * 0.36 });
  k.add(CYL8, '#d8cdb8', { y: long * 0.08, z: long * 0.08, sx: 0.14, sy: long * 1.29, sz: 0.14 });
  if (sail) {
    k.add(MAIN, sail, { sx: long, sy: long, sz: long });
    k.add(JIB, sail === '#ffffff' ? '#f4ead4' : '#ffffff', { sx: long, sy: long, sz: long });
  }
  if (near) {
    const wood = '#8a5f3c';
    k.add(BOX, wood, { y: roof, z: long * 0.02, sx: long * 0.215, sy: 0.05, sz: long * 0.375 });
    for (const e of [-1, 1]) for (const at of [-0.09, 0.02, 0.13]) k.add(SLAB, '#4b6d80', { x: e * long * 0.1, y: long * 0.116, z: long * at, sx: 0.04, sy: long * 0.03, sz: long * 0.07 });
    k.add(BOX, '#5b4030', { y: long * 0.08, z: -long * 0.162, sx: long * 0.08, sy: long * 0.06, sz: 0.04 });
    // the boom, with the sail in its cover along it
    k.add(CYL8, '#d8cdb8', { y: long * 0.245, z: long * 0.08, rx: -Math.PI / 2 - 0.02, sx: 0.1, sy: long * 0.5, sz: 0.1 });
    if (!sail) k.add(CYL8, hull === '#ffffff' ? '#2f5f8a' : '#efe7d4', { y: long * 0.262, z: long * 0.06, rx: -Math.PI / 2 - 0.02, sx: 0.24, sy: long * 0.45, sz: 0.3 });
    const top = new THREE.Vector3(0, long * 1.34, long * 0.08);
    for (const foot of [[0, 0.135, 0.53], [0, 0.11, -0.49], [0.165, 0.1, 0.05], [-0.165, 0.1, 0.05]]) k.tube(LINE, '#c9c9c4', top, new THREE.Vector3(...foot).multiplyScalar(long), 0.03);
    for (const e of [-1, 1]) {
      k.tube(LINE, '#d8cdb8', new THREE.Vector3(0, long * 0.95, long * 0.08), new THREE.Vector3(e * long * 0.09, long * 0.94, long * 0.07), 0.05);
      for (const at of [-0.28, 0.12]) k.add(CYL8, '#f4f1e8', { x: e * long * 0.176, y: long * 0.03, z: long * at, sx: 0.18, sy: 0.45, sz: 0.18 });
    }
    // the tiller, and the seats round it
    k.add(SLAB, wood, { y: long * 0.115, z: -long * 0.41, rx: 0.15, sx: 0.06, sy: 0.06, sz: long * 0.14 });
    k.add(BOX, wood, { y: long * 0.01, z: -long * 0.51, sx: 0.06, sy: long * 0.11, sz: long * 0.05 });
    for (const e of [-1, 1]) k.add(BOX, wood, { x: e * long * 0.105, y: long * 0.08, z: -long * 0.31, sx: long * 0.05, sy: long * 0.022, sz: long * 0.25 });
  }
  k.pop();
}

/** A fishing boat: a wheelhouse toward the bow, nets and floats on the open deck behind it. */
export function fishingBoat(k: Kit, rand: () => number, { x, y, z, ry, long, hull }: BoatSpec) {
  k.push(x, y, z, ry);
  hullOf(k, hull, '#a98a62', { sx: long * 1.12, sy: long, sz: long });
  const [deck, house] = [long * 0.075, long * 0.24];
  k.add(BOX, '#f6f1e6', { y: deck, z: long * 0.14, sx: long * 0.21, sy: house, sz: long * 0.2 });
  k.add(BOX, shade(hull, 0.9), { y: deck + house, z: long * 0.15, sx: long * 0.25, sy: 0.09, sz: long * 0.27 });
  k.add(SLAB, '#4b6d80', { y: deck + house * 0.7, z: long * 0.242, sx: long * 0.17, sy: house * 0.32, sz: 0.04 });
  for (const e of [-1, 1]) k.add(SLAB, '#4b6d80', { x: e * long * 0.106, y: deck + house * 0.7, z: long * 0.15, sx: 0.04, sy: house * 0.32, sz: long * 0.12 });
  // a mast with a boom for the nets
  k.add(CYL8, '#d8cdb8', { y: deck, z: long * 0.02, sx: 0.14, sy: long * 0.62, sz: 0.14 });
  k.tube(CYL8, '#d8cdb8', new THREE.Vector3(0, long * 0.28, long * 0.02), new THREE.Vector3(0, long * 0.52, -long * 0.38), 0.1);
  for (const foot of [[0, 0.135, 0.53], [0, 0.11, -0.49]]) k.tube(LINE, '#c9c9c4', new THREE.Vector3(0, long * 0.68, long * 0.02), new THREE.Vector3(...foot).multiplyScalar(long), 0.03);
  netPile(k, rand, 0, deck, -long * 0.26, long * 0.1);
  for (const e of [-1, 1]) for (const at of [-0.2, 0.1]) k.add(WHEEL, '#26282c', { x: e * long * 0.196, y: long * 0.05, z: long * at, ry: Math.PI / 2, sx: 0.6, sy: 0.6, sz: 1.6 });
  k.pop();
}

/** a heap of net with its floats */
export function netPile(k: Kit, rand: () => number, x: number, y: number, z: number, size: number) {
  const net = pick(rand, ['#3f7a72', '#5a7f4c', '#7f6f52']);
  for (const [dx, dz, s] of [[0, 0, 1], [0.55, 0.3, 0.7], [-0.4, 0.45, 0.65]]) k.add(BLOB, net, { x: x + dx * size, y: y + size * 0.16 * s, z: z + dz * size, ry: dx * 9, sx: size * 1.7 * s, sy: size * 0.9 * s, sz: size * 1.5 * s });
  for (let i = 0; i < 5; i++) k.add(BLOB, i % 2 ? '#e8743a' : '#f2c63e', { x: x + (rand() - 0.5) * size * 1.5, y: y + size * (0.35 + rand() * 0.2), z: z + (rand() - 0.4) * size * 1.2, sx: 0.2, sy: 0.2, sz: 0.2 });
}

/** A rowing boat, open, with its oars laid in it. */
export function rowingBoat(k: Kit, { x, y, z, ry, long, hull }: BoatSpec) {
  k.push(x, y, z, ry);
  // its inside is dark under the rail, with the seats across it
  hullOf(k, hull, '#7a5638', { sx: long * 1.2, sy: long, sz: long });
  for (const [at, wide] of [[-0.34, 0.3], [-0.02, 0.4], [0.24, 0.31]]) k.add(SLAB, '#c79a68', { y: long * 0.098, z: long * at, sx: long * wide, sy: 0.05, sz: long * 0.07 });
  for (const e of [-1, 1]) {
    k.add(CYL8, '#d9b98a', { x: e * long * 0.09, y: long * 0.115, z: -long * 0.36, rx: Math.PI / 2, sx: 0.06, sy: long * 0.62, sz: 0.06 });
    k.add(SLAB, '#d9b98a', { x: e * long * 0.09, y: long * 0.115, z: long * 0.31, sx: 0.16, sy: 0.04, sz: long * 0.12 });
  }
  k.pop();
}

/** One out sailing: most sails are white. */
export function sailingBoat(k: Kit, rand: () => number, at: { x: number; y: number; z: number }) {
  boat(k, { ...at, ry: HEADING + (rand() - 0.5) * 1.1, long: 6.5 + rand() * 5.5, hull: pick(rand, HULLS), sail: rand() < 0.65 ? '#ffffff' : pick(rand, SAILS) });
}

export function buildBoats(stage: Stage) {
  const { lake } = stage.o;
  const rand = rng(307);
  const y = lake.level;
  const k = new Kit();
  // all over the lake, more of them toward the shore, but not by the falls or in the harbor
  for (let i = 0, n = 0; i < 900 && n < 70; i++) {
    const [sx, sz] = pick(rand, lake.shoreline);
    const u = 0.1 + rand() ** 1.4 * 0.85;
    const at = { x: sx * (1 - 0.45 * u), y, z: sz + (80 - sz) * u };
    if (lake.edge(at.x, at.z) > -55 || Math.hypot(at.x - FALLS[0], at.z - FALLS[1]) < 170 || lake.town(at.x, at.z) < 110) continue;
    n++;
    sailingBoat(k, rand, at);
  }

  steamer(k, stage.side(MOLE_D, 330), y, stage);
  stage.put(k.build(stage.solid));
}

/** The paddle steamer that calls at the harbor, on its way in. */
function steamer(k: Kit, { x, z }: { x: number; z: number }, y: number, stage: Stage) {
  const [white, blue, wood, glass] = ['#f8f5ec', '#24425f', '#c79a68', '#3f5a6c'];
  const lit = new Kit();
  const glow = stage.o.dusk ? lit : k;
  const pane = stage.o.dusk ? '#ffdc8c' : glass;
  for (const kit of new Set([k, lit])) kit.push(x, y, z, 1.1);
  hullOf(k, white, wood, { sx: 24, sy: 22, sz: 36 }, blue);
  // two decks of cabins, each with a walk round it under the next
  for (const [up, wide, from, to] of [[1.9, 5.6, -12.5, 10], [4.5, 4.6, -10, 7]]) {
    const [mid, long] = [(from + to) / 2, to - from];
    k.add(BOX, white, { y: up, z: mid, sx: wide, sy: 2.3, sz: long });
    k.add(BOX, wood, { y: up + 2.3, z: mid, sx: wide + 1.9, sy: 0.16, sz: long + 2.4 });
    k.add(BOX, white, { y: up + 2.24, z: mid, sx: wide + 2, sy: 0.12, sz: long + 2.5 });
    for (const e of [-1, 1]) {
      for (let at = from + 1.2; at < to - 0.6; at += 1.7) glow.add(SLAB, pane, { x: (e * wide) / 2, y: up + 1.35, z: at, sx: 0.08, sy: 0.9, sz: 1 });
      for (let at = from - 1; at <= to + 1.01; at += (long + 2) / 10) {
        k.add(BOX, white, { x: e * (wide / 2 + 0.88), y: up, z: at, sx: 0.09, sy: 2.3, sz: 0.09 });
        k.add(BOX, white, { x: e * (wide / 2 + 0.88), y: up + 2.4, z: at, sx: 0.07, sy: 0.95, sz: 0.07 });
      }
      for (const h of [2.85, 3.35]) k.add(SLAB, white, { x: e * (wide / 2 + 0.88), y: up + h, z: mid, sx: 0.07, sy: 0.07, sz: long + 2 });
    }
    for (const at of [from - 1, to + 1]) for (const h of [2.85, 3.35]) k.add(SLAB, white, { y: up + h, z: at, sx: wide + 1.8, sy: 0.07, sz: 0.07 });
  }
  // the wheelhouse, the funnel, and the paddles in their boxes
  k.add(BOX, white, { y: 6.9, z: 4.4, sx: 3, sy: 2.2, sz: 2.6 });
  k.add(BOX, blue, { y: 9.1, z: 4.4, sx: 3.6, sy: 0.18, sz: 3.2 });
  glow.add(SLAB, pane, { y: 8.2, z: 5.72, sx: 2.6, sy: 0.9, sz: 0.08 });
  for (const e of [-1, 1]) glow.add(SLAB, pane, { x: e * 1.51, y: 8.2, z: 4.4, sx: 0.08, sy: 0.9, sz: 1.9 });
  for (const [up, high, color] of [[6.8, 4.6, '#c8402f'], [8.9, 0.8, white], [11.4, 1.1, '#24262b']] as const) k.add(CYL12, color, { y: up, z: -2, sx: up === 8.9 ? 2.06 : 2, sy: high, sz: up === 8.9 ? 2.06 : 2 });
  for (const e of [-1, 1]) {
    k.add(CYL12, blue, { x: e * 4.3 - 0.8, y: 1.7, z: -1.5, rz: -Math.PI / 2, sx: 6, sy: 1.6, sz: 6 });
    k.add(CYL12, '#c9a24a', { x: e * 5.13 - 0.03, y: 1.9, z: -1.5, rz: -Math.PI / 2, sx: 3, sy: 0.06, sz: 3 });
  }
  // masts fore and aft, dressed with flags from one to the other
  const tops = [new THREE.Vector3(0, 13, 13.5), new THREE.Vector3(0, 13.6, -2), new THREE.Vector3(0, 11, -15)];
  for (const top of [tops[0], tops[2]]) k.add(CYL8, wood, { y: 1.8, z: top.z, sx: 0.2, sy: top.y - 1.8, sz: 0.2 });
  tops.slice(1).forEach((b, i) => {
    k.tube(LINE, '#d8d4c8', tops[i], b, 0.05);
    for (let j = 1; j < 9; j++) {
      const p = tops[i].clone().lerp(b, j / 9);
      k.add(SLAB, ['#d9483b', '#f2c63e', '#2f7fb0', '#ffffff'][j % 4], { x: 0, y: p.y - 0.42, z: p.z, sx: 0.04, sy: 0.75, sz: 0.65 });
    }
  });
  k.pop();
  lit.pop();
  stage.putLights(lit.build(stage.glow));
}
