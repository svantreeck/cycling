/** The far half of the faire: the maypole and those who play for the dance, the tavern's tent, and the archers with their targets. */
import * as THREE from 'three/webgpu';
import { BLOB, BOX, CONE4, cyl, CYL12, CYL8, Kit, shade, SLAB, type Col } from '../kit';
import { FIRE, LANTERN } from '../lights';
import { BLOOMS } from '../openings';
import { PAINTS, showing } from './heraldry';
import { RANGE } from './land';
import type { At, Put } from './lists';
import { cask } from './market';
import { bale, BALE, DARK_OAK, finial, IRON, OAK, PALE_OAK, POLE, rails, sign, V, type FaireKits } from './props';
import { sheets, tent } from './tents';

// ------------------------------------------------------------ the maypole

/** where it stands, how high it is, and how the dance goes round it: how far out, how many of them, and how fast (m, m/s) */
export const MAYPOLE = { a: 149, l: 24.5, h: 9 };
export const DANCE = { r: 3.7, n: 10, speed: 1.35, dir: 1 as const };
/** what each ribbon is held by: how high up the pole it's tied, and how high they hold it (m) */
const RIBBON = { top: MAYPOLE.h - 0.75, hand: 0.78, wide: 0.13 };
const RIBBONS: Col[] = [PAINTS.red, PAINTS.gold, PAINTS.blue, PAINTS.white, PAINTS.green, PAINTS.pink, PAINTS.purple, PAINTS.orange, PAINTS.teal, PAINTS.white];

function maypole({ k, fine, cloth }: FaireKits) {
  const { h } = MAYPOLE;
  // red and white, winding up it
  k.add(new THREE.CylinderGeometry(0.1, 0.15, h, 8, 30, true).translate(0, h / 2, 0), (x, y, z) => (((Math.atan2(x, z) / (Math.PI * 2) + y * 0.42) % 1) + 1) % 1 < 0.5 ? PAINTS.red : PAINTS.white);
  k.add(CYL12, OAK, { y: -0.3, sx: 0.9, sy: 0.5, sz: 0.9 });
  finial(k, 0, h, 0, 1.6);
  cloth.pennant(k.point(0, h + 0.1, 0), 2.5, 0.8, ['green', 'gold']);
  // a garland hung round it, and another on the ground
  const garland = (y: number, r: number, thick: number, n: number) => {
    k.add(new THREE.TorusGeometry(r, thick, 5, 20).rotateX(Math.PI / 2), '#4f7d3a', { y });
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      fine.add(BLOB, BLOOMS[i % BLOOMS.length], { x: Math.sin(t) * r, y: y + thick * 0.7, z: Math.cos(t) * r, sx: 0.26, sy: 0.22, sz: 0.26 });
    }
  };
  garland(RIBBON.top + 0.05, 0.72, 0.12, 14);
  for (let i = 0; i < 4; i++) k.tube(cyl(4), '#4f7d3a', V(0, RIBBON.top + 0.62, 0), V(Math.sin(i * 1.571) * 0.72, RIBBON.top + 0.08, Math.cos(i * 1.571) * 0.72), 0.04);
  garland(0.22, 0.55, 0.1, 10);
}

/** The ribbons, each from the top of it to where someone's hand is as they begin the dance. */
export function ribbons(): Kit {
  const k = new Kit();
  for (let i = 0; i < DANCE.n; i++) {
    const a = (i / DANCE.n) * Math.PI * 2;
    const at = (t: number): [number, number, number] => {
      const r = 0.12 + (DANCE.r - 0.32) * t;
      // it sags, and trails a little behind whoever holds it
      const back = a - 0.22 * Math.sin(t * Math.PI);
      return [Math.cos(back) * r, RIBBON.top + (RIBBON.hand - RIBBON.top) * t - 0.5 * Math.sin(t * Math.PI), Math.sin(back) * r];
    };
    const steps = 7;
    const [dx, dz] = [-Math.sin(a) * RIBBON.wide * 0.5, Math.cos(a) * RIBBON.wide * 0.5];
    k.add(sheets(...Array.from({ length: steps }, (_, j): [number, number, number][] => {
      const [p, q] = [at(j / steps), at((j + 1) / steps)];
      return [[p[0] - dx, p[1], p[2] - dz], [p[0] + dx, p[1] + 0.04, p[2] + dz], [q[0] + dx, q[1] + 0.04, q[2] + dz], [q[0] - dx, q[1], q[2] - dz]];
    })), RIBBONS[i]);
  }
  return k;
}
/** how long into the dance each of them starts, so that they're evenly round it (s) */
export const dancePhase = (i: number) => ((i / DANCE.n) * Math.PI * 2 * DANCE.r) / DANCE.speed;
/** how far round the ribbons are by then (rad) */
export const danceTurn = (time: number) => -((time * DANCE.speed) / DANCE.r) * DANCE.dir;

// ------------------------------------------------------------ the minstrels' stage

export const STAGE = { a: 161, l: 32.5, way: -0.55, w: 4.8, d: 3, h: 0.62 };
function stage({ c, k, cloth }: FaireKits) {
  const { w, d, h } = STAGE;
  for (let i = 0; i < 10; i++) k.add(SLAB, shade(PALE_OAK, 0.92 + (i % 3) * 0.08), { x: (i - 4.5) * (w / 10), y: h - 0.05, sx: w / 10 - 0.02, sy: 0.1, sz: d });
  k.add(BOX, DARK_OAK, { y: -0.3, sx: w - 0.2, sy: h + 0.2, sz: d - 0.2 });
  for (let i = 0; i < 2; i++) k.add(BOX, OAK, { x: -w / 2 + 0.6, y: -0.3, z: d / 2 + 0.2 + i * 0.32, sx: 1, sy: 0.72 - i * 0.2, sz: 0.34 });
  // cloth round its foot, and hung behind it
  const n = 8;
  c.add(sheets(...Array.from({ length: n }, (_, i): [number, number, number][] => {
    const [x0, x1] = [i, i + 1].map((j) => -w / 2 + (w * j) / n);
    return [[x0, h, d / 2 + 0.03], [x0, 0.26, d / 2 + 0.04], [(x0 + x1) / 2, 0.04, d / 2 + 0.05], [x1, 0.26, d / 2 + 0.04], [x1, h, d / 2 + 0.03]];
  })), PAINTS.teal);
  for (const s of [0, 1]) c.add(sheets(...Array.from({ length: n }, (_, i) => i).filter((i) => i % 2 === s).map((i): [number, number, number][] => {
    const [x0, x1] = [i, i + 1].map((j) => -w / 2 + (w * j) / n);
    return [[x0, h, -d / 2], [x1, h, -d / 2], [x1, 3.5 + (i % 2) * 0.1, -d / 2 - 0.05], [x0, 3.5 + (i % 2) * 0.1, -d / 2 - 0.05]];
  })), s ? PAINTS.gold : PAINTS.teal);
  const tops = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => {
    const [px, pz] = [(x * w) / 2, (z * d) / 2];
    const high = z < 0 ? 3.7 : 3.2;
    k.add(POLE, OAK, { x: px, y: -0.3, z: pz, sx: 0.13, sy: high + 0.3, sz: 0.13 });
    finial(k, px, high, pz, 0.8);
    return k.point(px, high - 0.05, pz);
  });
  cloth.bunting(tops[2], tops[3], 0.35, ['red', 'gold', 'blue', 'white'], 0.5);
  cloth.bunting(tops[0], tops[2], 0.25, ['gold', 'red', 'white', 'blue'], 0.5);
  cloth.bunting(tops[1], tops[3], 0.25, ['blue', 'white', 'red', 'gold'], 0.5);
}

// ------------------------------------------------------------ the tavern

export const TAVERN = { a: 141.5, l: 43.6, way: -0.08, r: 3.4, long: 6.4 };
/** its tables, in its own frame: where, and how they're turned */
export const TABLES = [
  { x: -4.1, z: 4.2, ry: 0.25 },
  { x: 0.3, z: 5, ry: -0.12 },
  { x: 4.6, z: 4.1, ry: -0.3 },
];
/** a board on trestles, with a bench along each side (m) */
export const TABLE = { long: 2.5, wide: 0.82, high: 0.78, bench: { z: 0.82, high: 0.46 } };

function trestle({ k, fine, lit }: FaireKits, dusk: boolean, i: number) {
  const { long, wide, high, bench } = TABLE;
  k.add(SLAB, PALE_OAK, { y: high - 0.04, sx: long, sy: 0.08, sz: wide });
  for (const x of [-0.85, 0.85]) for (const e of [-1, 1]) k.tube(BOX, OAK, V(x + e * 0.02, -0.15, e * 0.36), V(x, high - 0.06, -e * 0.16), 0.09);
  for (const e of [-1, 1]) {
    k.add(SLAB, PALE_OAK, { y: bench.high - 0.04, z: e * bench.z, sx: long, sy: 0.08, sz: 0.32 });
    for (const x of [-0.95, 0.95]) k.add(BOX, OAK, { x, y: -0.15, z: e * bench.z, sx: 0.09, sy: bench.high + 0.1, sz: 0.28 });
  }
  // mugs, bread and cheese, and a candle
  for (let j = 0; j < 5; j++) {
    const [x, z] = [-0.95 + j * 0.47, (j % 2 ? 1 : -1) * 0.24];
    fine.add(CYL8, '#9a6a42', { x, y: high, z, sx: 0.16, sy: 0.19, sz: 0.16 });
    fine.add(BLOB, '#fff6df', { x, y: high + 0.2, z, sx: 0.17, sy: 0.09, sz: 0.17 });
  }
  fine.add(CYL12, '#7a5236', { x: 0.42 - i * 0.3, y: high, z: 0.02, sx: 0.46, sy: 0.035, sz: 0.46 });
  fine.add(BLOB, '#c98a45', { x: 0.36 - i * 0.3, y: high + 0.09, z: 0.02, ry: i, sx: 0.32, sy: 0.18, sz: 0.2 });
  fine.add(CONE4, '#eec84e', { x: 0.52 - i * 0.3, y: high + 0.03, z: 0.1, sx: 0.14, sy: 0.12, sz: 0.18 });
  k.add(CYL8, '#f3ecd8', { x: -0.3, y: high, z: 0.02, sx: 0.07, sy: 0.17, sz: 0.07 });
  lit.add(BLOB, dusk ? '#ffd27a' : '#f0b04a', { x: -0.3, y: high + 0.22, z: 0.02, sx: 0.06, sy: 0.12, sz: 0.06 });
  if (dusk) lit.lamp(-0.3, high + 0.5, 0.02, LANTERN);
}

function tavern(o: FaireKits, dusk: boolean) {
  const { k, fine, lit, signs, cloth, c } = o;
  const { r, long } = TAVERN;
  const top = tent(o, { r, long, wall: 2.75, roof: 3, stripes: [PAINTS.orange, PAINTS.white], open: true });
  for (const e of [-1, 1]) {
    k.add(POLE, OAK, { x: (e * long) / 2, y: top, sx: 0.09, sy: 1.5, sz: 0.09 });
    cloth.pennant(k.point((e * long) / 2, top + 1.45, 0), 2.3, 0.8, ['orange', 'white']);
  }
  // casks on racks behind the bar, and mugs on it
  for (let i = 0; i < 5; i++) cask(k, -2.6 + i * 1.3, 0.45, -1.7, 0.5, 1.15);
  for (let i = 0; i < 4; i++) cask(k, -1.95 + i * 1.3, 1.32, -1.7, 0.5, 1.15);
  for (const z of [-2.1, -1.3]) k.add(BOX, OAK, { y: -0.1, z, sx: 6.6, sy: 0.6, sz: 0.2 });
  k.add(BOX, OAK, { y: -0.1, z: 0.2, sx: 6.2, sy: 1.12, sz: 0.5 });
  k.add(SLAB, PALE_OAK, { y: 1.06, z: 0.24, sx: 6.5, sy: 0.09, sz: 0.76 });
  for (let i = 0; i < 9; i++) {
    fine.add(CYL8, i % 3 ? '#9a6a42' : '#a9b2b8', { x: -2.8 + i * 0.7, y: 1.1, z: 0.3, sx: 0.17, sy: 0.21, sz: 0.17 });
    if (i % 2) fine.add(BLOB, '#fff6df', { x: -2.8 + i * 0.7, y: 1.32, z: 0.3, sx: 0.18, sy: 0.1, sz: 0.18 });
  }
  // its name over the front, and lanterns to each side of that
  sign(k, signs, 'tavern', 3.7, 0.896, 0, 3.02, r + 0.42, DARK_OAK);
  for (const x of [-2.6, 2.6]) {
    fine.add(SLAB, IRON, { x, y: 2.62, z: r + 0.2, sx: 0.03, sy: 0.3, sz: 0.03 });
    lit.add(BOX, dusk ? '#ffcf6b' : '#f1e3b8', { x, y: 2.2, z: r + 0.2, sx: 0.2, sy: 0.3, sz: 0.2 });
    fine.add(CONE4, IRON, { x, y: 2.5, z: r + 0.2, sx: 0.3, sy: 0.15, sz: 0.3 });
    if (dusk) lit.lamp(x, 2.3, r + 0.3, LANTERN);
  }
  if (dusk) lit.lamp(0, 2.4, 0.6, { ...LANTERN, reach: 12 });
  TABLES.forEach(({ x, z, ry }, i) => {
    const all = [...new Set([k, fine, lit, c])];
    all.forEach((kit) => kit.push(x, 0, z, ry));
    trestle(o, dusk, i);
    all.forEach((kit) => kit.pop());
  });
  // a pig on the spit beside it
  k.push(8.4, 0, 2.2, 0.35);
  if (lit !== k) lit.push(8.4, 0, 2.2, 0.35);
  for (let i = 0; i < 9; i++) k.add(BLOB, i % 2 ? '#8d8579' : '#a39a8c', { x: Math.sin(i * 0.698) * 0.85, y: 0.05, z: Math.cos(i * 0.698) * 0.62, sx: 0.4, sy: 0.32, sz: 0.36 });
  for (const e of [-1, 1]) {
    k.tube(BOX, DARK_OAK, V(e * 1.35, -0.1, 0.35), V(e * 1.35, 1.5, -0.05), 0.09);
    k.tube(BOX, DARK_OAK, V(e * 1.35, -0.1, -0.35), V(e * 1.35, 1.5, 0.05), 0.09);
  }
  k.tube(CYL8, IRON, V(-1.6, 1.38, 0), V(1.7, 1.38, 0), 0.06);
  k.add(BLOB, '#b5652f', { y: 1.38, sx: 1.4, sy: 0.6, sz: 0.62 });
  k.add(BLOB, '#a85a2a', { x: 0.78, y: 1.4, sx: 0.46, sy: 0.4, sz: 0.4 });
  k.add(CYL8, '#c57a45', { x: 0.93, y: 1.39, rz: -Math.PI / 2, sx: 0.2, sy: 0.16, sz: 0.2 });
  for (const e of [-1, 1]) k.add(CONE4, '#a85a2a', { x: 0.72, y: 1.56, z: e * 0.13, sx: 0.12, sy: 0.18, sz: 0.06 });
  for (const e of [-1, 1]) lit.add(BLOB, dusk ? '#ff8a2a' : '#e0702a', { x: e * 0.24, y: 0.3, z: 0.02, sx: 0.55, sy: 0.55, sz: 0.4 });
  for (const e of [-1, 1]) k.tube(CYL8, '#5a3d2a', V(e * 0.6, 0.02, -0.25), V(-e * 0.4, 0.24, 0.2), 0.14);
  if (dusk) lit.lamp(0, 0.7, 0.3, FIRE);
  k.pop();
  if (lit !== k) lit.pop();
}

// ------------------------------------------------------------ the archers

/** how far from the road each of them stands and shoots (m) */
export const LANES = [22, 27, 32, 37];
/** a target's middle is so high, and it's this far across; it leans back a little (m, rad) */
export const TARGET = { y: 1.2, r: 0.66, back: 0.12 };

function range(o: FaireKits, put: Put, at: At) {
  const { k, fine, signs, cloth } = o;
  const { from, to } = RANGE;
  for (const l of LANES) {
    put(to, l, -Math.PI / 2, () => {
      const { y, r, back } = TARGET;
      for (const e of [-1, 1]) k.tube(BOX, OAK, V(e * 0.62, -0.1, 0.22), V(e * 0.12, 2.1, -0.14), 0.1);
      k.tube(BOX, OAK, V(0, -0.1, -1), V(0, 2, -0.16), 0.1);
      k.push(0, y, 0.1, 0, -back);
      k.add(CYL12, '#d9b45c', { z: -0.16, rx: Math.PI / 2, sx: r * 2.2, sy: 0.32, sz: r * 2.2 });
      for (const s of [0.82, 0.55]) k.add(new THREE.TorusGeometry(r * s * 1.32, 0.03, 4, 18), '#b48c3e', { z: 0.02 });
      k.pop();
      signs.push(0, y, 0.1, 0, -back);
      signs.add(showing(new THREE.CircleGeometry(0.5, 24), 'target'), '#ffffff', { z: 0.17, sx: r * 2, sy: r * 2 });
      signs.pop();
    });
    // a stand for the bow, and arrows in the ground
    put(from + 0.7, l + 1.1, -Math.PI / 2, () => {
      k.add(cyl(8, 0.6), '#7a4a2e', { sx: 0.3, sy: 0.6, sz: 0.3 });
      for (let i = 0; i < 6; i++) {
        const [x, z] = [Math.cos(i * 1.05) * 0.08, Math.sin(i * 1.05) * 0.08];
        fine.add(POLE, '#d9b98a', { x, y: 0.3, z, sx: 0.025, sy: 0.66, sz: 0.025 });
        fine.add(SLAB, i % 2 ? PAINTS.red : PAINTS.white, { x, y: 0.88, z, ry: i, sx: 0.09, sy: 0.15, sz: 0.014 });
      }
    });
  }
  // what stops those that miss
  const back = to + 3.4;
  for (let row = 0; row < 3; row++) {
    const n = 18 - row;
    for (let i = 0; i < n; i++) put(back, (RANGE.near + RANGE.far) / 2 + (i - (n - 1) / 2) * (BALE.long + 0.04), -Math.PI / 2, () => bale(k, 0, row * BALE.high, 0, ((i * 7 + row * 3) % 5) * 0.02 - 0.04));
  }
  for (const [i, l] of [RANGE.near - 0.5, 30, RANGE.far + 0.5].entries())
    put(back - 1, l, 0, () => {
      k.add(POLE, OAK, { y: -0.3, sx: 0.12, sy: 4.6, sz: 0.12 });
      finial(k, 0, 4.25, 0);
      cloth.pennant(k.point(0, 4.2, 0), 2.1, 0.72, (['red', 'green', 'blue'] as const).map((x) => [x, 'white'] as const)[i]);
    });
  // the line they shoot from, a rail along the side, and the board that says so
  put(from + 1.2, (RANGE.near + RANGE.far) / 2, -Math.PI / 2, () => k.add(SLAB, PAINTS.white, { y: 0.045, sx: RANGE.far - RANGE.near - 1, sy: 0.03, sz: 0.12 }));
  const n = 11;
  rails(k, Array.from({ length: n + 1 }, (_, i) => at(from - 1 + ((to - from + 2) * i) / n, RANGE.near - 1.2)), 0.95);
  put(from - 1.6, RANGE.near - 1.4, -0.95, () => {
    sign(k, signs, 'archery', 2.55, 0.68, 0, 2.35, 0.08, DARK_OAK);
    for (const x of [-1.15, 1.15]) {
      k.add(BOX, OAK, { x, y: -0.4, z: -0.02, sx: 0.13, sy: 3.3, sz: 0.13 });
      finial(k, x, 2.86, -0.02, 0.75);
    }
  });
}

/** All of that. */
export function green(o: FaireKits, put: Put, at: At, dusk: boolean) {
  put(MAYPOLE.a, MAYPOLE.l, 0, () => maypole(o));
  put(STAGE.a, STAGE.l, STAGE.way, () => stage(o));
  put(TAVERN.a, TAVERN.l, TAVERN.way, () => tavern(o, dusk));
  range(o, put, at);
}
