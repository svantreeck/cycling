/**
 * The jousters' camp, just before the faire as you come up the road: their spare horses in a pen, tents round a fire, and what
 * they practice on. All of it is counted from its middle: so far on along the road, and so far out from that.
 */
import { horse } from '../animals';
import { BLOB, BOX, CONE4, CONE8, cyl, CYL12, CYL8, shade, SLAB, type Kit } from '../kit';
import { FIRE } from '../lights';
import type { Worn } from '../worn';
import { ARMS, PAINTS, type Arms, type Paint } from './heraldry';
import { charger, HORSE_SIZE, leg, LEGS, type Trappings } from './horse';
import type { Faire } from './land';
import { wheel, type At, type Put } from './lists';
import { bale, DARK_OAK, finial, GOLD, IRON, lances, OAK, PALE_OAK, POLE, rails, shield, V, type FaireKits } from './props';
import { sheets, tent } from './tents';

/** the pen, and the fire */
export const PEN = { from: -14.5, to: 3, near: -12.5, far: -2.5 };
export const FIRE_AT = { u: 5.6, v: 2.2 };
/** logs to sit on by the fire: how far from it, where round it, and how high they are */
export const LOGS = { out: 2.35, turns: [-2.5, 0.25, 1.75], high: 0.44 };
/** a horse on wheels to learn on, what's in its way, and where its rider sits */
export const LEARNER = { u: 7.6, v: -9.4, seat: 1.12 };
const QUINTAIN = { u: 14.6, v: -9.4, h: 2.35 };

/** where each knight's tent is, and how wide */
const TENTS: { u: number; v: number; r: number; arms: Arms }[] = [
  { u: -13.4, v: 4.4, r: 1.7, arms: 'checks' },
  { u: -7.2, v: 9, r: 1.9, arms: 'willow' },
  { u: -0.4, v: 11.6, r: 2, arms: 'cross' },
  { u: 6.6, v: 10.8, r: 1.9, arms: 'chevrons' },
  { u: 13, v: 7.2, r: 1.75, arms: 'sun' },
];
/** which way something at (u, v) looks to see the spot (tu, tv): 0 is to the road, as Put has it */
export const toward = (u: number, v: number, tu: number, tv: number) => Math.atan2(tu - u, v - tv);

const colorsOf = (arms: Arms): [Paint, Paint] => [ARMS[arms].on, ARMS[arms].with];

/** A knight's horse that stands still. */
function standing(k: Kit, o: Trappings) {
  charger(k, o);
  for (const p of LEGS) {
    k.push(p.x, p.y, p.z);
    leg(k, o.coat);
    k.pop();
  }
}

function pen(o: FaireKits, at: At, put: Put, rand: () => number) {
  const { k, signs, fine } = o;
  const { from, to, near, far } = PEN;
  const side = (u0: number, v0: number, u1: number, v1: number) => {
    const n = Math.round(Math.hypot(u1 - u0, v1 - v0) / 2.6);
    return Array.from({ length: n + 1 }, (_, i) => at(u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * i) / n));
  };
  rails(k, side(from, near, to, near), 1.2);
  rails(k, side(to, near, to, far), 1.2);
  rails(k, side(to, far, from, far), 1.2);
  rails(k, side(from, far, from, near), 1.2);
  // whose horses they are
  (['willow', 'checks', 'cross', 'sun'] as const).forEach((arms, i) => put(from + 2.2 + i * 4.4, near, 0, () => shield(k, signs, arms, 0, 0.8, 0.06, 0.84)));
  (['checks', 'willow'] as const).forEach((arms, i) => put(from, near + 3 + i * 4, -Math.PI / 2, () => shield(k, signs, arms, 0, 0.8, 0.06, 0.84)));

  put(-10.6, -8.6, -0.72, () => standing(k, { coat: '#2f2a2b', a: PAINTS.green, b: PAINTS.white, trim: PAINTS.gold }));
  put(-3.4, -8.2, -1.25, () => standing(k, { coat: '#b98a5a', a: PAINTS.gold, b: PAINTS.black, trim: PAINTS.red }));
  put(-7.2, -4.9, 1.9, () => horse(k, { s: HORSE_SIZE * 0.96, coat: '#cfcac2', dark: '#f2efe8', graze: true }, rand));
  put(0.4, -5.4, 0.35, () => horse(k, { s: HORSE_SIZE * 0.94, coat: '#6b3f22', dark: '#1f1a19', socks: true, graze: true }, rand));
  // water, and hay in a rack
  put(-1.8, far - 0.6, 0, () => {
    for (const z of [-0.32, 0.32]) k.add(SLAB, OAK, { y: 0.4, z, sx: 2, sy: 0.5, sz: 0.07 });
    for (const x of [-1, 1]) k.add(BOX, OAK, { x, y: -0.1, sx: 0.09, sy: 0.76, sz: 0.68 });
    fine.add(SLAB, '#7fa9b8', { y: 0.55, sx: 1.9, sy: 0.03, sz: 0.58 });
  });
  put(-11.6, far - 0.7, 0, () => {
    for (const x of [-0.9, 0.9]) for (const e of [-1, 1]) k.tube(BOX, OAK, V(x, -0.15, e * 0.1), V(x, 1.3, e * 0.55), 0.09);
    for (const e of [-1, 1]) for (let i = 0; i < 6; i++) k.tube(POLE, PALE_OAK, V(-0.75 + i * 0.3, 0.42, e * 0.2), V(-0.75 + i * 0.3, 1.3, e * 0.55), 0.045);
    k.add(BLOB, '#d3b15c', { y: 1, sx: 1.8, sy: 0.9, sz: 0.86 });
    k.add(BLOB, '#dcbd6c', { x: 0.3, y: 1.25, z: 0.05, sx: 1.1, sy: 0.6, sz: 0.7 });
  });
}

function tents(o: FaireKits, put: Put) {
  const { k, signs, cloth } = o;
  TENTS.forEach(({ u, v, r, arms }, i) => {
    const [a, b] = colorsOf(arms);
    // each looks half to the fire, and half to the road
    put(u, v, toward(u, v, FIRE_AT.u, FIRE_AT.v) * 0.55, () => {
      const top = tent(o, { r, wall: 1.9, roof: 2.35, stripes: [PAINTS[a], PAINTS[b]] });
      k.add(POLE, OAK, { y: top, sx: 0.08, sy: 1.35, sz: 0.08 });
      cloth.flag(k.point(0, top + 1.3, 0), 1.75, 1.15, arms);
      const e = i % 2 ? -1 : 1;
      k.add(BOX, OAK, { x: e * (r - 0.15), y: -0.2, z: r + 0.12, sx: 0.11, sy: 1.5, sz: 0.11 });
      shield(k, signs, arms, e * (r - 0.15), 0.98, r + 0.2, 0.86);
    });
  });
}

/** The fire, with a pot over it and logs round it. */
function fire({ k, lit }: FaireKits, dusk: boolean) {
  for (let i = 0; i < 10; i++) k.add(BLOB, i % 2 ? '#8d8579' : '#a39a8c', { x: Math.sin(i * 0.628) * 0.78, y: 0.06, z: Math.cos(i * 0.628) * 0.78, ry: i, sx: 0.42, sy: 0.32, sz: 0.36 });
  for (let i = 0; i < 4; i++) k.tube(CYL8, '#5a3d2a', V(Math.sin(i * 1.57) * 0.55, 0.02, Math.cos(i * 1.57) * 0.55), V(0, 0.4, 0), 0.13);
  for (const [x, z, s] of [[0.14, 0.05, 1], [-0.15, 0.1, 0.8], [0, -0.15, 0.9]]) lit.add(CONE8, dusk ? '#ff9a35' : '#e8782e', { x, y: 0.1, z, sx: 0.36 * s, sy: 0.72 * s, sz: 0.36 * s });
  lit.add(CONE8, dusk ? '#ffd27a' : '#f2b04a', { y: 0.1, sx: 0.24, sy: 0.56, sz: 0.24 });
  if (dusk) lit.lamp(0, 0.75, 0, FIRE);
  // an iron pot on three legs
  for (let i = 0; i < 3; i++) k.tube(CYL8, IRON, V(Math.sin(i * 2.094) * 0.95, -0.1, Math.cos(i * 2.094) * 0.95), V(0, 2, 0), 0.05);
  k.tube(CYL8, IRON, V(0, 1.98, 0), V(0, 1.28, 0), 0.025);
  k.add(BLOB, '#2b2c31', { y: 1.06, sx: 0.66, sy: 0.54, sz: 0.66 });
  k.add(CYL12, '#3a3c43', { y: 1.17, sx: 0.64, sy: 0.07, sz: 0.64 });
  k.add(CYL12, '#b5703a', { y: 1.2, sx: 0.54, sy: 0.05, sz: 0.54 });
  for (const t of LOGS.turns) {
    k.push(Math.sin(t) * LOGS.out, 0, Math.cos(t) * LOGS.out, t);
    k.add(cyl(9), (_x, y) => (y > 0.01 && y < 0.99 ? '#6f5038' : '#c9a877'), { x: 0.95, y: LOGS.high - 0.22, rz: Math.PI / 2, sx: 0.44, sy: 1.9, sz: 0.44 });
    k.pop();
  }
}

/** A post with an arm that turns: hit the shield, and the sack comes round behind you. */
function quintain({ k, signs }: FaireKits) {
  const { h } = QUINTAIN;
  for (const ry of [0, Math.PI / 2]) k.add(SLAB, DARK_OAK, { y: 0.07, ry, sx: 1.7, sy: 0.16, sz: 0.2 });
  for (let i = 0; i < 4; i++) k.tube(BOX, DARK_OAK, V(Math.sin(i * 1.571) * 0.72, 0.1, Math.cos(i * 1.571) * 0.72), V(0, 0.95, 0), 0.1);
  k.add(cyl(8), PALE_OAK, { sx: 0.2, sy: h, sz: 0.2 });
  for (const y of [0.9, 1.5]) k.add(cyl(8), PAINTS.red, { y, sx: 0.215, sy: 0.22, sz: 0.215 });
  finial(k, 0, h + 0.1, 0, 1.1);
  // the arm, not quite across the way they come
  for (const kit of [k, signs]) kit.push(0, h, 0, 0.16);
  k.add(SLAB, OAK, { y: 0.02, sx: 2.9, sy: 0.15, sz: 0.15 });
  k.add(BOX, OAK, { x: 1.2, y: -0.62, sx: 0.09, sy: 0.6, sz: 0.09 });
  shield(k, signs, 'target', 1.2, -0.62, 0.08, 1);
  k.add(cyl(4), '#cdbb93', { x: -1.3, y: -0.6, sx: 0.04, sy: 0.6, sz: 0.04 });
  k.add(BLOB, '#b79a68', { x: -1.3, y: -0.86, sx: 0.44, sy: 0.66, sz: 0.44 });
  k.add(CONE8, '#a88a58', { x: -1.3, y: -0.62, sx: 0.2, sy: 0.2, sz: 0.2 });
  for (const kit of [k, signs]) kit.pop();
}

/** A horse of wood on four wheels, and a rope to pull it by. It faces +z. */
function hobby(k: Kit) {
  const y = 0.72;
  k.add(SLAB, OAK, { y: 0.34, sx: 0.66, sy: 0.1, sz: 1.7 });
  for (const e of [-1, 1])
    for (const z of [-0.6, 0.6]) {
      k.push(e * 0.4, 0, z, Math.PI / 2);
      wheel(k, 0, 0.26, 0, 0.28);
      k.pop();
      k.tube(BOX, PALE_OAK, V(e * 0.22, 0.36, z * 1.05), V(e * 0.12, y + 0.05, z * 0.72), 0.11);
    }
  k.add(cyl(10), (_x, up) => (up > 0.01 && up < 0.99 ? '#c9a06a' : '#e2c593'), { y: y + 0.14, z: -0.72, rx: Math.PI / 2, sx: 0.48, sy: 1.44, sz: 0.48 });
  k.tube(BOX, '#c9a06a', V(0, y + 0.16, 0.6), V(0, y + 0.82, 0.86), 0.24);
  k.push(0, y + 0.86, 0.94, 0, 0.45);
  k.add(SLAB, '#c9a06a', { z: 0.12, sx: 0.2, sy: 0.26, sz: 0.56 });
  for (const e of [-1, 1]) {
    k.add(CONE4, '#a87f4c', { x: e * 0.07, y: 0.1, z: -0.06, sx: 0.08, sy: 0.18, sz: 0.06 });
    k.add(BLOB, '#2b2523', { x: e * 0.105, y: 0.04, z: 0.08, sx: 0.03, sy: 0.06, sz: 0.06 });
  }
  k.pop();
  // a mane and a tail of rope, and a blanket under whoever's on it
  for (let i = 0; i < 4; i++) k.add(BLOB, PAINTS.red, { y: y + 0.42 + i * 0.15, z: 0.54 + i * 0.07, sx: 0.12, sy: 0.18, sz: 0.16 });
  k.tube(CYL8, PAINTS.red, V(0, y + 0.22, -0.72), V(0, y - 0.24, -0.98), 0.1);
  k.add(cyl(10), PAINTS.blue, { y: y + 0.14, z: -0.36, rx: Math.PI / 2, sx: 0.52, sy: 0.56, sz: 0.52 });
  for (const e of [-1, 1]) k.tube(cyl(4), '#d8cba8', V(e * 0.2, 0.36, 0.84), V(e * 0.42, 0.62, 3.3), 0.035);
}

/** A wagon under a striped cover. It faces +z. */
function wagon({ k, c }: FaireKits) {
  const [w, long, floor] = [1.7, 3.3, 0.86];
  k.add(SLAB, OAK, { y: floor, sx: w, sy: 0.12, sz: long });
  for (const e of [-1, 1]) {
    k.add(SLAB, PAINTS.red, { x: e * (w / 2), y: floor + 0.34, sx: 0.08, sy: 0.6, sz: long });
    k.add(SLAB, GOLD, { x: e * (w / 2 + 0.01), y: floor + 0.67, sx: 0.12, sy: 0.08, sz: long + 0.08 });
    for (const [z, r] of [[-1.05, 0.62], [1.1, 0.5]]) {
      k.push(e * (w / 2 + 0.16), 0, z, Math.PI / 2);
      wheel(k, 0, r - 0.04, 0, r);
      k.pop();
    }
  }
  for (const z of [-long / 2, long / 2]) k.add(SLAB, PAINTS.red, { y: floor + 0.34, z, sx: w, sy: 0.6, sz: 0.08 });
  k.tube(BOX, OAK, V(0, floor - 0.12, long / 2), V(0, 0.2, long / 2 + 1.9), 0.12);
  // hoops with the cover over them, in bands
  const [n, bands] = [10, 5];
  const at = (i: number, z: number): [number, number, number] => {
    const t = (i / n) * Math.PI;
    return [Math.cos(t) * (w / 2 + 0.06), floor + 0.72 + Math.sin(t) ** 0.8 * 1.5, z];
  };
  for (let b = 0; b < bands; b++) {
    const [z0, z1] = [b, b + 1].map((i) => -long / 2 - 0.1 + ((long + 0.2) * i) / bands);
    c.add(sheets(...Array.from({ length: n }, (_, i): [number, number, number][] => [at(i, z0), at(i + 1, z0), at(i + 1, z1), at(i, z1)])), PAINTS[b % 2 ? 'blue' : 'white']);
  }
  c.add(sheets(Array.from({ length: n + 1 }, (_, i) => at(i, -long / 2 + 0.05))), shade(PAINTS.white, 0.62));
  c.add(sheets(Array.from({ length: n + 1 }, (_, i) => at(i, long / 2 - 0.12))), '#4a4038');
}

/** Someone's armor on a stand, to be polished. */
function armor(k: Kit) {
  const steel = '#b9c1c8';
  for (const ry of [0, Math.PI / 2]) k.add(SLAB, OAK, { y: 0.04, ry, sx: 0.8, sy: 0.08, sz: 0.1 });
  k.add(BOX, OAK, { sx: 0.09, sy: 1.6, sz: 0.09 });
  k.add(SLAB, OAK, { y: 1.18, sx: 0.78, sy: 0.08, sz: 0.08 });
  k.add(BLOB, steel, { y: 0.98, sx: 0.58, sy: 0.72, sz: 0.44 });
  k.add(CYL12, shade(steel, 0.82), { y: 0.6, sx: 0.5, sy: 0.12, sz: 0.38 });
  k.add(cyl(10, 0.78), shade(steel, 0.92), { y: 0.36, sx: 0.66, sy: 0.28, sz: 0.5 });
  for (const e of [-1, 1]) k.add(BLOB, shade(steel, 1.08), { x: e * 0.36, y: 1.18, sx: 0.32, sy: 0.24, sz: 0.32 });
  k.add(cyl(12, 0.86), steel, { y: 1.42, sx: 0.4, sy: 0.36, sz: 0.44 });
  k.add(BLOB, steel, { y: 1.78, sx: 0.36, sy: 0.24, sz: 0.4 });
  k.add(SLAB, '#26272d', { y: 1.63, z: 0.2, sx: 0.28, sy: 0.05, sz: 0.06 });
  for (let i = 0; i < 3; i++) k.add(CONE8, PAINTS.purple, { y: 1.86, z: -0.03 - i * 0.07, rx: -0.5 - i * 0.45, sx: 0.12, sy: 0.4, sz: 0.1 });
}

/** All of it, round (a, l) = `mid` of the faire. */
export function paddock(o: FaireKits, mid: { a: number; l: number }, putAt: Put, spot: At, dusk: boolean, rand: () => number) {
  const { k, signs } = o;
  const put: Put = (u, v, way, draw) => putAt(mid.a + u, mid.l + v, way, draw);
  const at: At = (u, v) => spot(mid.a + u, mid.l + v);
  pen(o, at, put, rand);
  tents(o, put);
  put(FIRE_AT.u, FIRE_AT.v, 0, () => fire(o, dusk));
  put(QUINTAIN.u, QUINTAIN.v, -Math.PI / 2, () => quintain(o));
  put(LEARNER.u, LEARNER.v, Math.PI / 2, () => hobby(k));
  put(14.9, 0.6, -0.8, () => wagon(o));
  put(-1.6, 5.2, 0.25, () => lances(k, signs, 'purple', 'gold', 'chevrons'));
  put(2.4, 7.2, -0.35, () => armor(k));
  put(-5.8, 1.6, 0.3, () => {
    bale(k, 0, 0, 0);
    bale(k, 1.16, 0, 0.06, 0.06);
    bale(k, 0.5, 0, -0.62, -0.08);
    bale(k, 0.56, 0.5, -0.12, 0.1);
  });
}

/** what they've worn bare there: round the fire and before the tents, in the pen, and where they practice */
export function paddockGround(faire: Faire, mid: { a: number; l: number }): Worn[] {
  const at = (u: number, v: number) => faire.at(mid.a + u, mid.l + v);
  const way = (u0: number, v0: number, u1: number, v1: number, half: number) => ({ from: at(u0, v0), to: at(u1, v1), half });
  const { u, v } = FIRE_AT;
  return [
    {
      rounds: [{ ...at(u, v), r: 3.7 }, { ...at(-1.8, PEN.far - 1.6), r: 2.2 }, { ...at(-11.6, PEN.far - 1.8), r: 2 }],
      ways: [...TENTS.map((t) => way(t.u + (u - t.u) * 0.3, t.v + (v - t.v) * 0.3, u + (t.u - u) * 0.25, v + (t.v - v) * 0.25, 0.8)), way(-13, PEN.near + 1.6, 1.4, PEN.near + 1.6, 1)],
      fire: { ...at(u, v), r: 1.5 },
    },
    { rounds: [{ ...at(QUINTAIN.u, QUINTAIN.v), r: 2.2 }], ways: [way(LEARNER.u - 1.5, LEARNER.v, QUINTAIN.u, QUINTAIN.v, 1.1)] },
  ];
}
