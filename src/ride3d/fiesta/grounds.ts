/** What stands on the ground of the balloon festival: the way in, what's for sale, flags, blankets, and what the crews brought. */
import * as THREE from 'three/webgpu';
import { camperVan, LINE as ROPE } from '../camp';
import { pickup } from '../elevator';
import { canopy } from '../faire/tents';
import { BLOB, BOX, CONE8, CYL12, CYL8, shade, SLAB, type Col, type Kit } from '../kit';
import { dimmed, LANTERN } from '../lights';
import { basket } from './envelope';
import { ARCH, BLANKETS, BOARD, FILLING, LINE, PICKUPS, STALLS, TETHERED, VAN, type Fiesta } from './land';
import { flatSign, type Sign } from './signs';

export interface FiestaKits {
  k: Kit;
  /** cloth, seen from both sides */
  c: Kit;
  /** too small to see from far off */
  fine: Kit;
  /** what's lit after dark, or `fine` by day */
  lit: Kit;
  signs: Kit;
}
/** draw at a spot on the ground, facing the road, or turned from that toward the way you ride: +x is that way */
export type Put = (a: number, l: number, way: number, draw: () => void) => void;

const [WOOD, STEEL, CREAM, DARK] = ['#8a6a4d', '#c5ccd1', '#fbf4e2', '#2b2e36'];
const GAY = ['#e2453a', '#f6c644', '#2f9fa8', '#f08a3c', '#7d459c', '#57a844'];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** tall flags along the road, shaped like feathers: how far along, and how far out (m) */
export const FEATHERS: [a: number, l: number][] = [...[14, 25, 36, 47].map((a): [number, number] => [a, 11.6]), ...[72, 108, 119, 130, 141].map((a): [number, number] => [a, 11.6])];
/** a basket on ropes is held by three, out to here (m) */
export const STAKES_M = 6.5;
/** the fan that fills a balloon, by its mouth */
export const FAN = { a: FILLING.a + 2.1, l: FILLING.l - 1.9 };
/** what holds the line people stay behind (m apart) */
const POSTS_M = 5.5;

export function lineOf() {
  const [g0, g1] = LINE.gate;
  const part = (from: number, to: number) => {
    const n = Math.round((to - from) / POSTS_M);
    return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  };
  return [part(LINE.from, g0), part(g1, LINE.to)];
}

export function grounds(kits: FiestaKits, fiesta: Fiesta, ground: (x: number, z: number) => number, put: Put, dusk: boolean) {
  const { k, c, fine, lit } = kits;
  put(BOARD.a, BOARD.l, BOARD.way, () => board(kits, dusk));
  put(ARCH.a, ARCH.l, 0, () => arch(kits, dusk));
  FEATHERS.forEach(([a, l], i) => put(a, l, -0.75, () => feather(kits, GAY[i % GAY.length], GAY[(i + 2) % GAY.length])));
  (['popcorn', 'lemonade', 'kites'] as const).forEach((what, i) => put(STALLS[i].a, STALLS[i].l, 0, () => stall(kits, what, dusk)));
  // coffee, out of a van
  put(VAN.a, VAN.l, 0, () => camperVan(k, lit, '#2f9fa8', dusk ? dimmed('#ffd98a', 0.05) : '#33414b'));
  BLANKETS.forEach(({ a, l, way }, i) => put(a, l, way, () => blanket(k, fine, GAY[(i * 2 + 1) % GAY.length], i)));
  PICKUPS.forEach(({ a, l, way }, i) =>
    put(a, l, way, () => {
      pickup(k, ['#d9483b', '#f3f1ea', '#3d6fa5', '#e0a32e'][i]);
      // the bag an envelope goes in
      k.add(BLOB, ['#3f6f8a', '#7d459c', '#c8553d', '#4f7a5a'][i], { x: -1.35, y: 1.36, sx: 1.4, sy: 0.85, sz: 1.35 });
    }),
  );
  // the line to stay behind, with small flags on it
  for (const part of lineOf()) {
    const at = part.map((a) => {
      const { x, z } = fiesta.at(a, LINE.l);
      return V(x, ground(x, z), z);
    });
    at.forEach((p, i) => {
      fine.add(CYL8, CREAM, { x: p.x, y: p.y - 0.2, z: p.z, sx: 0.07, sy: 1.2, sz: 0.07 });
      const next = at[i + 1];
      if (!next) return;
      const [from, to] = [p.clone().add(V(0, 0.95, 0)), next.clone().add(V(0, 0.95, 0))];
      const on = (u: number) => from.clone().lerp(to, u).add(V(0, -0.5 * u * (1 - u), 0));
      for (let j = 0; j < 4; j++) fine.tube(ROPE, DARK, on(j / 4), on((j + 1) / 4), 0.03);
      for (let j = 0; j < 7; j++) {
        const [q, r] = [on((j + 0.2) / 7), on((j + 0.8) / 7)];
        c.add(flag3([q, r, q.clone().lerp(r, 0.5).add(V(0, -0.42, 0))]), GAY[(i + j) % GAY.length]);
      }
    });
  }
  filling(put, k);
  for (const { a, l } of TETHERED)
    for (const s of stakes(a, l)) put(s.a, s.l, 0, () => k.add(BOX, DARK, { y: -0.2, sx: 0.14, sy: 0.55, sz: 0.14 }));
}

/** where the ropes of a basket are tied down */
export const stakes = (a: number, l: number) => [0.5, 2.6, 4.7].map((turn) => ({ a: a + Math.sin(turn) * STAKES_M, l: l + Math.cos(turn) * STAKES_M }));

function flag3(at: THREE.Vector3[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at.flatMap((p) => p.toArray()), 3));
  g.computeVertexNormals();
  return g;
}

/** What it's called, for who comes along the road. */
function board({ k, lit, signs }: FiestaKits, dusk: boolean) {
  const [w, h] = [4.2, 2.94];
  for (const e of [-1, 1]) k.add(BOX, WOOD, { x: e * (w / 2 + 0.14), y: -0.7, sx: 0.24, sy: 5, sz: 0.24 });
  k.add(SLAB, WOOD, { y: 2.45, z: -0.06, sx: w + 0.1, sy: h + 0.14, sz: 0.1 });
  signs.add(flatSign('board', w, h), '#ffffff', { y: 2.45, z: 0.01 });
  for (const e of [-1, 1]) {
    lit.add(BLOB, dusk ? '#ffd98a' : '#f7f0d8', { x: e * (w / 2 + 0.14), y: 4.45, sx: 0.34, sy: 0.4, sz: 0.34 });
    if (dusk) lit.lamp(e * (w / 2 + 0.1), 4.3, 0.4, LANTERN);
  }
}

/** The way in: a sign between two masts, with bulbs along it and a small balloon on each. */
function arch({ k, c, lit, signs }: FiestaKits, dusk: boolean) {
  const { w, h } = ARCH;
  for (const e of [-1, 1]) {
    k.add(CYL12, CREAM, { x: (e * w) / 2, y: -0.4, sx: 0.32, sy: h + 0.7, sz: 0.32 });
    for (let i = 0; i < 5; i++) k.add(CYL12, '#e2453a', { x: (e * w) / 2, y: 0.35 + i * 0.85, sx: 0.35, sy: 0.4, sz: 0.35 });
    c.add(BLOB, (x, _y, z) => (Math.floor((Math.atan2(z, x) / Math.PI) * 4 + 8) % 2 ? '#f6c644' : '#e2453a'), { x: (e * w) / 2, y: h + 1.25, sx: 1.3, sy: 1.5, sz: 1.3 });
    k.add(BOX, WOOD, { x: (e * w) / 2, y: h + 0.3, sx: 0.28, sy: 0.22, sz: 0.28 });
  }
  k.add(SLAB, '#27407c', { y: h - 0.55, sx: w - 0.3, sy: 0.98, sz: 0.12 });
  signs.add(flatSign('arch', w - 0.4, 0.94), '#ffffff', { y: h - 0.55, z: 0.07 });
  signs.add(flatSign('arch', w - 0.4, 0.94), '#ffffff', { y: h - 0.55, z: -0.07, ry: Math.PI });
  for (let i = 0; i < 12; i++) lit.add(BLOB, dusk ? '#ffd98a' : '#f7f0d8', { x: ((i + 0.5) / 12 - 0.5) * (w - 0.5), y: h + 0.03, sx: 0.17, sy: 0.2, sz: 0.17 });
  if (dusk) for (const e of [-1, 1]) lit.lamp(e * w * 0.28, h - 0.2, 0.5, LANTERN);
}

/** A tall flag on a bent pole, with a stripe down it. */
function feather({ k, c }: FiestaKits, color: Col, trim: Col) {
  k.add(CYL8, DARK, { y: -0.3, sx: 0.07, sy: 3.4, sz: 0.07 });
  k.tube(CYL8, DARK, V(0, 3.05, 0), V(0.22, 4.2, 0), 0.06);
  k.tube(CYL8, DARK, V(0.22, 4.18, 0), V(0.75, 4.75, 0), 0.05);
  const sail = (points: [number, number][]) => new THREE.ShapeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))));
  c.add(sail([[0.03, 0.9], [0.3, 0.75], [0.3, 4.28], [0.22, 4.2], [0.04, 3.1]]), trim);
  c.add(sail([[0.3, 0.75], [0.95, 0.95], [1.12, 3.6], [1.02, 4.4], [0.75, 4.75], [0.3, 4.28]]), color);
}

const STALL = { w: 4, d: 2.6, h: 2.4, counter: 1 };
const LOOKS: Record<'popcorn' | 'lemonade' | 'kites', readonly [Col, Col]> = { popcorn: ['#d8372f', CREAM], lemonade: ['#f4cf4a', CREAM], kites: ['#2f9fa8', CREAM] };

function stall({ k, c, fine, lit, signs }: FiestaKits, what: keyof typeof LOOKS & Sign, dusk: boolean) {
  const { w, d, h, counter } = STALL;
  const stripes = LOOKS[what];
  canopy({ c, k }, { w, d, h, rise: 0.95, stripes });
  k.add(SLAB, shade(stripes[0], 0.8), { y: h / 2, z: -d / 2, sx: w, sy: h, sz: 0.06 });
  const front = d / 2 - 0.35;
  k.add(BOX, stripes[0], { z: front, sx: w - 0.3, sy: counter - 0.08, sz: 0.6 });
  for (let i = 0; i < 4; i++) k.add(SLAB, stripes[1], { x: ((i + 0.5) / 4 - 0.5) * (w - 0.3), y: counter / 2 - 0.05, z: front + 0.31, sx: 0.42, sy: counter - 0.1, sz: 0.03 });
  k.add(SLAB, '#a5825c', { y: counter - 0.04, z: front, sx: w - 0.1, sy: 0.08, sz: 0.76 });
  signs.add(flatSign(what, 2.6, 0.65), '#ffffff', { y: h + 0.42, z: d / 2 + 0.24, rx: -0.1 });
  k.add(SLAB, WOOD, { y: h + 0.42, z: d / 2 + 0.18, rx: -0.1, sx: 2.7, sy: 0.74, sz: 0.06 });
  for (const e of [-1, 1]) lit.add(BLOB, dusk ? '#ffd98a' : '#f7f0d8', { x: e * 1.5, y: h - 0.42, z: d / 2 - 0.1, sx: 0.2, sy: 0.26, sz: 0.2 });
  if (dusk) lit.lamp(0, h - 0.4, d / 2 + 0.2, LANTERN);
  if (what === 'popcorn') {
    // the machine it's made in, and bags of it
    k.add(BOX, '#d8372f', { x: -1.05, y: counter, z: front - 0.05, sx: 0.8, sy: 0.18, sz: 0.55 });
    k.add(BLOB, '#f8e7a8', { x: -1.05, y: counter + 0.26, z: front - 0.05, sx: 0.74, sy: 0.42, sz: 0.5 });
    for (const e of [-1, 1]) for (const s of [-1, 1]) k.add(BOX, '#d9ac3f', { x: -1.05 + e * 0.37, y: counter, z: front - 0.05 + s * 0.25, sx: 0.05, sy: 0.8, sz: 0.05 });
    k.add(BOX, '#d8372f', { x: -1.05, y: counter + 0.8, z: front - 0.05, sx: 0.9, sy: 0.16, sz: 0.64 });
    for (let i = 0; i < 6; i++) {
      const [x, z] = [0.1 + (i % 3) * 0.36, front + (i < 3 ? 0.14 : -0.16)];
      fine.add(CONE8, i % 2 ? '#d8372f' : CREAM, { x, y: counter + 0.4, z, rx: Math.PI, sx: 0.28, sy: 0.55, sz: 0.28 });
      fine.add(BLOB, '#f8e7a8', { x, y: counter + 0.36, z, sx: 0.27, sy: 0.2, sz: 0.27 });
    }
  } else if (what === 'lemonade') {
    for (const x of [-1.2, -0.6]) {
      k.add(CYL12, '#f6dc6a', { x, y: counter + 0.1, z: front, sx: 0.4, sy: 0.52, sz: 0.4 });
      k.add(CYL12, STEEL, { x, y: counter + 0.62, z: front, sx: 0.43, sy: 0.07, sz: 0.43 });
      k.add(CYL12, STEEL, { x, y: counter, z: front, sx: 0.43, sy: 0.1, sz: 0.43 });
    }
    for (const [x, y, z] of [[0, 0, 0], [0.2, 0, 0], [0.4, 0, 0], [0.1, 0, 0.17], [0.3, 0, 0.17], [0.1, 0.15, 0.08], [0.3, 0.15, 0.08], [0.2, 0.3, 0.09]]) fine.add(BLOB, '#f4cf2e', { x: x + 0.1, y: counter + 0.1 + y, z: front - 0.08 + z, sx: 0.23, sy: 0.19, sz: 0.19 });
    for (let i = 0; i < 4; i++) fine.add(CYL8, i % 2 ? '#fff6c2' : '#f6dc6a', { x: 0.95 + (i % 2) * 0.28, y: counter, z: front + (i < 2 ? 0.12 : -0.14), sx: 0.17, sy: 0.27, sz: 0.17 });
  } else {
    // hung up behind the counter, and one that's flying over it
    const kite = (x: number, y: number, z: number, s: number, a: Col, b: Col, tilt = 0) => {
      for (const [e, color] of [[-1, a], [1, b]] as const) c.add(flag3([V(x, y + 0.6 * s, z), V(x + e * 0.42 * s, y + 0.15 * s, z + tilt), V(x, y - 0.65 * s, z)]), color);
    };
    for (let i = 0; i < 4; i++) kite((i - 1.5) * 0.92, 1.6, -d / 2 + 0.1, 0.95, GAY[i], GAY[(i + 3) % GAY.length]);
    for (let i = 0; i < 3; i++) fine.add(CYL8, GAY[i * 2], { x: (i - 1) * 0.9, y: counter + 0.08, z: front, rz: -Math.PI / 2 + 0.05 * i, sx: 0.14, sy: 0.7, sz: 0.14 });
    const up = V(3.2, 10.5, -4);
    fine.tube(ROPE, CREAM, V(1.6, 2.2, d / 2), up.clone().add(V(0, -0.4, 0)), 0.02);
    kite(up.x, up.y, up.z, 2.2, '#e2453a', '#f6c644', 0.5);
    for (let i = 0; i < 5; i++) c.add(flag3([V(up.x + i * 0.35, up.y - 1.6 - i * 0.42, up.z), V(up.x + 0.3 + i * 0.35, up.y - 1.55 - i * 0.42, up.z), V(up.x + 0.12 + i * 0.35, up.y - 1.95 - i * 0.42, up.z)]), GAY[i]);
  }
}

/** A blanket with a stripe round it, and what they brought to eat. */
function blanket(k: Kit, fine: Kit, color: Col, i: number) {
  k.add(SLAB, color, { y: -0.055, sx: 2.6, sy: 0.2, sz: 2 });
  for (const e of [-1, 1]) {
    k.add(SLAB, CREAM, { x: e * 1.05, y: -0.05, sx: 0.14, sy: 0.2, sz: 2.01 });
    k.add(SLAB, CREAM, { y: -0.05, z: e * 0.76, sx: 2.61, sy: 0.2, sz: 0.14 });
  }
  k.add(BOX, '#a9763f', { x: 0.85, y: 0.03, z: -0.55, ry: 0.4 + i, sx: 0.55, sy: 0.32, sz: 0.38 });
  k.add(BOX, '#bd8a50', { x: 0.85, y: 0.35, z: -0.55, ry: 0.4 + i, sx: 0.59, sy: 0.05, sz: 0.42 });
  fine.add(CYL8, '#e2453a', { x: 0.1, y: 0.04, z: 0.1, sx: 0.13, sy: 0.34, sz: 0.13 });
  for (const [x, z] of [[-0.12, 0.3], [0.32, 0.26]]) fine.add(CYL12, '#ffffff', { x, y: 0.04, z, sx: 0.3, sy: 0.03, sz: 0.3 });
  fine.add(BLOB, '#e0a32e', { x: -0.12, y: 0.1, z: 0.3, sx: 0.18, sy: 0.12, sz: 0.18 });
}

/** The basket of the one that's being filled, on its side, with ropes to where its mouth is held, and the fan. */
function filling(put: Put, k: Kit) {
  put(FILLING.a, FILLING.l, 0, () => {
    k.push(0, 0.92, 0, Math.PI / 2, Math.PI / 2);
    basket(k);
    k.pop();
    for (const [y, z] of [[1.42, -0.5], [1.42, 0.5], [0.42, -0.5], [0.42, 0.5]]) k.tube(ROPE, '#3a3d42', V(2.15, y, z), V(MOUTH.on, MOUTH.up + Math.sign(y - 0.9) * 0.95, z * 2.1), 0.045);
  });
  put(FAN.a, FAN.l, 0, () => {
    // it blows along the road
    k.push(0, 0.75, 0, Math.PI / 2 - 0.35);
    k.add(new THREE.TorusGeometry(0.62, 0.06, 6, 18), '#f0b62e');
    for (let i = 0; i < 3; i++) k.add(new THREE.TorusGeometry(0.16 + i * 0.15, 0.012, 4, 14), STEEL, { z: 0.08 });
    for (let i = 0; i < 4; i++) k.add(SLAB, '#6b4a33', { rz: (i * Math.PI) / 4, z: 0, sx: 1.05, sy: 0.12, sz: 0.03 });
    k.add(BOX, '#d8372f', { y: -0.24, z: -0.38, sx: 0.4, sy: 0.4, sz: 0.4 });
    for (const e of [-1, 1]) k.tube(CYL8, DARK, V(e * 0.45, -0.42, 0), V(e * 0.55, -0.8, -0.3), 0.06);
    k.add(SLAB, DARK, { y: -0.76, z: -0.2, sx: 1.2, sy: 0.06, sz: 0.8 });
    k.pop();
  });
}
/** where its mouth is held: so far on from where its basket lies, and so high (m) */
export const MOUTH = { on: 3.8, up: 1.55 };
