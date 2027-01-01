/** Where the knights ride: the barrier between them, the fence round it, their tents, and the stand from which the king and queen look on with everyone else. */
import * as THREE from 'three/webgpu';
import { BLOB, BOX, CONE4, cyl, shade, SLAB, type Col, type Kit } from '../kit';
import { LANTERN } from '../lights';
import { block, course } from '../walls';
import { cask } from './market';
import { MERRY_ARMS, PAINTS, showing, type Arms, type Paint } from './heraldry';
import { LISTS } from './land';
import { bale, DARK_OAK, finial, GOLD, lances, OAK, PALE_OAK, POLE, rails, shield, sign, V, type FaireKits } from './props';
import { canopy, sheets, tent, type Stripes } from './tents';
import { BARRIER } from './tilt';

/** A frame for whatever stands at a spot on the faire, in all its kits: its front (+z) to the road, or turned from that by `way`, and +x the way you ride. */
export type Put = (a: number, l: number, way: number, draw: () => void) => void;
/** a spot on the ground there, in the world */
export type At = (a: number, l: number) => THREE.Vector3;

/** which colors are at home at the near end, and at the far one */
const ENDS: { a: Paint; b: Paint; arms: Arms }[] = [
  { a: 'red', b: 'white', arms: 'tower' },
  { a: 'blue', b: 'gold', arms: 'wheel' },
];
/** the barrier's panels (m) */
const PANEL = { long: 2.5, low: 0.14, high: 1.26 };
/** the fence is so far outside where they ride (m) */
const FENCE_M = 0.3;
const POST_M = 3.2;

function barrier(o: FaireKits, put: Put) {
  const { k, signs } = o;
  const { l, from, to } = BARRIER;
  const n = Math.round((to - from) / PANEL.long);
  for (let i = 0; i < n; i++) {
    const { a, b, arms } = ENDS[i < n / 2 ? 0 : 1];
    put(from + (i + 0.5) * PANEL.long, l, 0, () => {
      const [h, y] = [PANEL.high - PANEL.low, (PANEL.high + PANEL.low) / 2];
      // in halves of two colors, with a shield on every other one
      for (const e of [-1, 1]) course(k, PAINTS[e < 0 ? a : b], [PANEL.long / 2, h, 0.09], (i + e / 4) * PANEL.long, { x: (e * PANEL.long) / 4, y }, 'planks');
      k.add(SLAB, GOLD, { y: PANEL.high + 0.03, sx: PANEL.long, sy: 0.11, sz: 0.2 });
      k.add(SLAB, GOLD, { y: PANEL.low, sx: PANEL.long, sy: 0.07, sz: 0.13 });
      if (i % 2) shield(k, signs, arms, 0, y + 0.02, 0.05, 0.78);
      k.add(BOX, OAK, { x: -PANEL.long / 2, y: -0.4, sx: 0.17, sy: PANEL.high + 0.56, sz: 0.17 });
      k.add(BLOB, GOLD, { x: -PANEL.long / 2, y: PANEL.high + 0.26, sx: 0.23, sy: 0.23, sz: 0.23 });
      if (i < n - 1) return;
      k.add(BOX, OAK, { x: PANEL.long / 2, y: -0.4, sx: 0.17, sy: PANEL.high + 0.56, sz: 0.17 });
      k.add(BLOB, GOLD, { x: PANEL.long / 2, y: PANEL.high + 0.26, sx: 0.23, sy: 0.23, sz: 0.23 });
    });
  }
}

/** The fence round it, hung with cloth toward the road. */
function round(o: FaireKits, at: At, put: Put) {
  const { k, c, cloth } = o;
  const [near, far] = [LISTS.near - FENCE_M, LISTS.far + FENCE_M];
  const n = Math.round((LISTS.to - LISTS.from) / POST_M);
  const spot = (i: number) => LISTS.from + ((LISTS.to - LISTS.from) * i) / n;
  const long = (LISTS.to - LISTS.from) / n;
  rails(k, Array.from({ length: n + 1 }, (_, i) => at(spot(i), near)), 1);
  // where the stand is there's none behind
  const [s0, s1] = [STAND.a - STAND.w / 2, STAND.a + STAND.w / 2];
  for (const [a0, a1] of [[LISTS.from, s0], [s1, LISTS.to]]) {
    const m = Math.max(1, Math.round((a1 - a0) / POST_M));
    rails(k, Array.from({ length: m + 1 }, (_, i) => at(a0 + ((a1 - a0) * i) / m, far)), 1);
  }
  const colors: Paint[] = ['red', 'gold', 'blue', 'white'];
  for (let i = 0; i < n; i++)
    put((spot(i) + spot(i + 1)) / 2, near, 0, () => {
      // a swag from post to post, with a hem of another color
      const swag = (y: number, deep: number, z: number) => {
        const at = (t: number): [number, number, number] => [(t - 0.5) * (long - 0.2), y - deep * 4 * t * (1 - t), z + 0.1 * Math.sin(t * Math.PI)];
        const steps = 6;
        return sheets(...Array.from({ length: steps }, (_, j): [number, number, number][] => [[at(j / steps)[0], y, z], at(j / steps), at((j + 1) / steps), [at((j + 1) / steps)[0], y, z]]));
      };
      c.add(swag(0.99, 0.5, 0.1), PAINTS[colors[(i + 1) % 4]]);
      c.add(swag(0.99, 0.38, 0.14), PAINTS[colors[i % 4]]);
    });
  // and pennants on poles
  for (let i = 0; i <= n; i += 4) {
    const p = at(spot(i), near);
    k.add(POLE, OAK, { x: p.x, y: p.y - 0.3, z: p.z, sx: 0.11, sy: 4.9, sz: 0.11 });
    finial(k, p.x, p.y + 4.55, p.z);
    const j = (i / 4) % 3;
    cloth.pennant(p.clone().add(V(0, 4.5, 0)), 2.2, 0.74, (['red', 'blue', 'green'] as const).map((x) => [x, 'gold'] as const)[j]);
  }
}

/** where each knight's tent is, and which way its door looks */
const TENTS = [
  { a: 52.4, l: 24.6, way: 0.9 },
  { a: 134.4, l: 27, way: -0.85 },
];

function camps(o: FaireKits, put: Put) {
  const { k, signs, cloth, fine } = o;
  TENTS.forEach(({ a, l, way }, i) => {
    const { a: one, b: two, arms } = ENDS[i];
    const e = i ? -1 : 1;
    put(a, l, way, () => {
      const top = tent(o, { r: 2.5, wall: 2.35, roof: 3.1, stripes: [PAINTS[one], PAINTS[two]] });
      k.add(POLE, OAK, { y: top, sx: 0.09, sy: 1.8, sz: 0.09 });
      cloth.flag(k.point(0, top + 1.75, 0), 2.2, 1.45, arms);
      // his shield beside the door
      k.add(BOX, OAK, { x: e * 2.1, y: -0.2, z: 2.35, sx: 0.12, sy: 1.75, sz: 0.12 });
      shield(k, signs, arms, e * 2.1, 1.15, 2.43, 1);
    });
    put(a + (i ? 3.4 : -2.6), l + (i ? -4.6 : -5.4), i ? -0.5 : 0.35, () => lances(k, signs, one, two, arms));
    put(a + (i ? -1 : 1.4), l + 4.4, 0.4, () => {
      bale(k, 0, 0, 0);
      bale(k, 0.9, 0, -0.5, 0.5);
      bale(k, 0.35, 0.5, -0.2, 0.2);
      // water for his horse
      k.push(-2.1, 0, 0.2, 0.3);
      for (const z of [-0.32, 0.32]) k.add(SLAB, OAK, { y: 0.36, z, sx: 1.7, sy: 0.44, sz: 0.07 });
      for (const x of [-0.84, 0.84]) k.add(BOX, OAK, { x, sx: 0.09, sy: 0.58, sz: 0.68 });
      fine.add(SLAB, '#7fa9b8', { y: 0.46, sx: 1.6, sy: 0.03, sz: 0.58 });
      k.pop();
    });
  });
}

// ------------------------------------------------------------ the stand

/** the middle of its front, how wide it is, and its middle part, where the king and queen sit (m) */
export const STAND = { a: 94, l: 29.6, w: 27.6, box: 6.4 };
/** its rows: how many, how high the first is, and how much higher and further back each next one (m) */
const ROWS = { n: 3, y: 0.6, up: 0.55, z: -0.75, back: 1.15, seat: 0.45 };
const THRONES = { y: 1.55, z: -2.3, x: 1.05, seat: 0.62 };
const ROOF = { front: [0.75, 4.35], back: [-4.7, 5.5] } as const;
const BANK_W = (STAND.w - STAND.box) / 2;

/** Where people can sit on it, in its own frame, its front at z 0: on what height, and which row that is. */
export const SEATS = [-1, 1].flatMap((e) =>
  Array.from({ length: ROWS.n }, (_, r) =>
    Array.from({ length: 8 }, (_, i) => ({ x: e * (STAND.box / 2 + 0.85 + i * 1.27), y: ROWS.y + r * ROWS.up + ROWS.seat + 0.04, z: ROWS.z - r * ROWS.back - 0.2 })),
  ).flat(),
);
export const THRONE_SEATS = [-1, 1].map((e) => ({ x: e * THRONES.x, y: THRONES.y + THRONES.seat + 0.06, z: THRONES.z + 0.1 }));

/** a canvas roof that slopes down to the front, in stripes, with points along its edge */
function sloping({ c, k }: FaireKits, x0: number, x1: number, stripes: Stripes, n: number) {
  const [[z0, y0], [z1, y1]] = [ROOF.front, ROOF.back];
  // it hangs a little between its two edges
  const line = [0, 0.33, 0.66, 1].map((t): [number, number] => [z0 + (z1 - z0) * t, y0 + (y1 - y0) * t - 0.22 * 4 * t * (1 - t)]);
  const x = (i: number) => x0 + ((x1 - x0) * i) / n;
  stripes.forEach((color, s) => {
    const own = Array.from({ length: n }, (_, i) => i).filter((i) => i % 2 === s);
    c.add(sheets(...own.flatMap((i) => line.slice(1).map(([z, y], j): [number, number, number][] => [[x(i), line[j][1], line[j][0]], [x(i + 1), line[j][1], line[j][0]], [x(i + 1), y, z], [x(i), y, z]]))), color);
    c.add(sheets(...own.flatMap((i) => [0, 0.5].map((f): [number, number, number][] => [[x(i + f), y0 + 0.03, z0], [x(i + f + 0.25), y0 - 0.42, z0 + 0.02], [x(i + f + 0.5), y0 + 0.03, z0]]))), stripes[1 - s]);
    // its back wall
    c.add(sheets(...own.map((i): [number, number, number][] => [[x(i), 1.2, z1 + 0.1], [x(i + 1), 1.2, z1 + 0.1], [x(i + 1), y1, z1 + 0.1], [x(i), y1, z1 + 0.1]])), shade(color, 0.82));
  });
  const posts = 3;
  for (let i = 0; i <= posts; i++) {
    const px = x0 + 0.12 + ((x1 - x0 - 0.24) * i) / posts;
    for (const [z, y] of [[0.02, y0 + 0.1], [z1 + 0.16, y1]]) k.add(POLE, OAK, { x: px, y: -0.3, z, sx: 0.17, sy: y + 0.25, sz: 0.17 });
  }
}

function bank(o: FaireKits, e: 1 | -1) {
  const { c, k, signs } = o;
  const [from, to] = [STAND.box / 2, STAND.w / 2].map((x) => x * e).sort((a, b) => a - b);
  const mid = (from + to) / 2;
  for (let r = 0; r < ROWS.n; r++) {
    const [y, z] = [ROWS.y + r * ROWS.up, ROWS.z - r * ROWS.back];
    block(k, shade(PALE_OAK, 0.9), BANK_W, 0.1, ROWS.back, { x: mid, y: y - 0.1, z: z + 0.02 }, 'planks');
    block(k, shade(OAK, 0.72), BANK_W, 0.56, 0.06, { x: mid, y: y - 0.61, z: z + ROWS.back / 2 }, 'planks');
    // the benches, with a cushion for each
    block(k, PALE_OAK, BANK_W - 0.5, 0.08, 0.42, { x: mid, y: y + ROWS.seat - 0.09, z: z - 0.24 }, 'planks');
    for (let i = 0; i < 4; i++) k.add(BOX, OAK, { x: from + 0.6 + (i * (BANK_W - 1.2)) / 3, y: y - 0.02, z: z - 0.24, sx: 0.1, sy: ROWS.seat, sz: 0.36 });
  }
  // the sides, and the front with shields on it and cloth over its rail
  for (const x of [from + 0.04, to - 0.04]) block(k, OAK, 0.08, 2.7, 4.5, { x, z: -2.3 }, 'planks');
  const [low, high] = [-0.3, 1.32];
  block(k, OAK, BANK_W, high - low, 0.1, { x: mid, y: low, z: -0.06 }, 'planks');
  k.add(SLAB, GOLD, { x: mid, y: high + 0.05, z: -0.04, sx: BANK_W, sy: 0.12, sz: 0.26 });
  const n = 6;
  const wide = BANK_W / n;
  for (let i = 0; i < n; i++) {
    const x = from + (i + 0.5) * wide;
    const arms = MERRY_ARMS[(i + (e > 0 ? 3 : 0)) % MERRY_ARMS.length];
    const drape = (deep: number, z: number, color: Col) =>
      c.add(
        sheets(...Array.from({ length: 6 }, (_, j): [number, number, number][] => {
          const [t0, t1] = [j / 6, (j + 1) / 6];
          const at = (t: number): [number, number, number] => [x + (t - 0.5) * wide, high - deep * (0.35 + 0.65 * 4 * t * (1 - t)), z];
          return [[at(t0)[0], high, z], at(t0), at(t1), [at(t1)[0], high, z]];
        })),
        color,
      );
    drape(0.66, 0.03, PAINTS.gold);
    drape(0.56, 0.05, PAINTS[i % 2 ? 'blue' : 'red']);
    if (i % 2 === (e > 0 ? 0 : 1)) shield(k, signs, arms, x, 0.62, 0.07, 0.92);
  }
  sloping(o, from - (e < 0 ? 0.35 : 0), to + (e > 0 ? 0.35 : 0), [PAINTS.red, PAINTS.white], 11);
}

/** Where the king and queen sit: higher than the rest, under a canopy of their own. */
function royalBox(o: FaireKits, dusk: boolean) {
  const { c, k, lit, signs, cloth } = o;
  const w = STAND.box;
  const { y } = THRONES;
  block(k, OAK, w, y + 0.3, 4.7, { y: -0.3, z: -2.35 }, 'planks');
  k.add(SLAB, '#8a2f36', { y: y + 0.03, z: -2.2, sx: w - 0.3, sy: 0.05, sz: 4.2 });
  // the front, all in purple, with the castle's arms
  block(k, OAK, w, 0.8, 0.1, { y: y - 0.05 }, 'planks');
  k.add(SLAB, GOLD, { y: y + 0.8, z: 0, sx: w + 0.1, sy: 0.14, sz: 0.3 });
  const n = 5;
  c.add(sheets(...Array.from({ length: n }, (_, i): [number, number, number][] => {
    const [x0, x1] = [-w / 2 + (w * i) / n, -w / 2 + (w * (i + 1)) / n];
    return [[x0, y + 0.74, 0.08], [x0, 0.42, 0.1], [(x0 + x1) / 2, 0.12, 0.12], [x1, 0.42, 0.1], [x1, y + 0.74, 0.08]];
  })), PAINTS.purple);
  for (let i = 0; i <= n; i++) k.add(BLOB, GOLD, { x: -w / 2 + (w * i) / n, y: 0.38, z: 0.14, sx: 0.17, sy: 0.24, sz: 0.17 });
  for (const x of [-2.05, 2.05]) shield(k, signs, x < 0 ? 'chevrons' : 'sun', x, 1.35, 0.13, 1.05);
  shield(k, signs, 'wheel', 0, 1.42, 0.13, 1.5);
  // the canopy
  const h = 5.7;
  k.push(0, 0, -2.3);
  c.push(0, 0, -2.3);
  canopy(o, { w, d: 4.8, h, rise: 1.9, stripes: [PAINTS.purple, PAINTS.gold], n: 11 });
  for (const e of [-1, 1]) {
    k.add(POLE, OAK, { x: e * (w / 2 + 0.2), y: h + 1.8, sx: 0.09, sy: 2.2, sz: 0.09 });
    cloth.flag(k.point(e * (w / 2 + 0.2), h + 3.95, 0), 2.3, 1.5, 'wheel');
  }
  c.pop();
  k.pop();
  // a crown on its ridge
  k.push(0, h + 1.95, -2.3);
  k.add(cyl(12), GOLD, { sx: 1.1, sy: 0.26, sz: 1.1 });
  for (let i = 0; i < 8; i++) {
    const t = (i / 8) * Math.PI * 2;
    k.add(CONE4, GOLD, { x: Math.sin(t) * 0.48, y: 0.24, z: Math.cos(t) * 0.48, ry: t, sx: 0.28, sy: 0.55, sz: 0.09 });
    k.add(BLOB, i % 2 ? PAINTS.red : PAINTS.blue, { x: Math.sin(t) * 0.55, y: 0.14, z: Math.cos(t) * 0.55, sx: 0.13, sy: 0.13, sz: 0.13 });
  }
  k.pop();
  // what hangs behind them, and their thrones
  c.add(sheets([[-w / 2, y, -4.5], [w / 2, y, -4.5], [w / 2, h, -4.5], [-w / 2, h, -4.5]]), shade(PAINTS.purple, 0.75));
  signs.add(showing(new THREE.PlaneGeometry(1.7, 1.7), 'wheel'), '#ffffff', { y: y + 2.75, z: -4.44 });
  for (const e of [-1, 1]) {
    k.push(e * THRONES.x, y, THRONES.z, -e * 0.1);
    k.add(BOX, GOLD, { y: 0.05, sx: 0.95, sy: THRONES.seat - 0.05, sz: 0.85 });
    k.add(BOX, '#a82a34', { y: THRONES.seat - 0.02, z: 0.04, sx: 0.8, sy: 0.09, sz: 0.72 });
    k.add(BOX, GOLD, { z: -0.45, sx: 1, sy: 2.05, sz: 0.14 });
    k.add(BOX, '#a82a34', { y: 0.7, z: -0.4, sx: 0.76, sy: 1.15, sz: 0.1 });
    k.add(CONE4, GOLD, { y: 2.05, z: -0.45, sx: 1, sy: 0.6, sz: 0.14 });
    for (const s of [-1, 1]) {
      k.add(BOX, GOLD, { x: s * 0.46, y: 0.6, z: -0.02, sx: 0.12, sy: 0.32, sz: 0.76 });
      finial(k, s * 0.44, 2.05, -0.45, 0.8);
    }
    k.pop();
  }
  if (dusk) lit.lamp(0, 4.6, -1.2, LANTERN);
  // steps up to it, between it and the rest
  for (const e of [-1, 1]) for (let i = 0; i < 3; i++) k.add(BOX, DARK_OAK, { x: e * (w / 2 + 0.05), y: -0.3, z: -4.9 - i * 0.4, sx: 1, sy: y + 0.3 - (i + 1) * 0.45, sz: 0.42 });
}

/** All of it. `at` gives spots on the ground. */
export function lists(o: FaireKits, put: Put, at: At, dusk: boolean) {
  const { k, signs, fine } = o;
  barrier(o, put);
  round(o, at, put);
  camps(o, put);
  put(STAND.a, STAND.l, 0, () => {
    for (const e of [-1, 1] as const) bank(o, e);
    royalBox(o, dusk);
  });
  // how it stands between them
  put(56.6, 12.2, -0.75, () => {
    sign(k, signs, 'lists', 2.45, 1.44, 0, 2.05, 0.08, DARK_OAK);
    for (const x of [-1.15, 1.15]) {
      k.add(BOX, OAK, { x, y: -0.5, z: -0.02, sx: 0.15, sy: 3.55, sz: 0.15 });
      finial(k, x, 3.02, -0.02, 0.8);
    }
  });
  // a cart of lances for when these are broken, and something to drink
  put(133.4, 16.4, 0.3, () => {
    k.add(SLAB, PALE_OAK, { y: 0.72, sx: 2.5, sy: 0.09, sz: 1.1 });
    for (const z of [-0.55, 0.55]) k.add(SLAB, OAK, { y: 0.95, z, sx: 2.5, sy: 0.36, sz: 0.06 });
    for (const z of [-0.68, 0.68]) wheel(k, 0.15, 0.55, z, 0.55);
    k.tube(BOX, OAK, V(1.2, 0.68, 0.4), V(2.7, 0.35, 0.4), 0.09);
    k.tube(BOX, OAK, V(1.2, 0.68, -0.4), V(2.7, 0.35, -0.4), 0.09);
    for (let i = 0; i < 5; i++) k.tube(cyl(5), PAINTS[(['red', 'blue', 'white', 'gold', 'red'] as const)[i]], V(-1.7, 0.86 + (i % 2) * 0.1, -0.36 + i * 0.17), V(1.9, 0.9 + (i % 2) * 0.1, -0.3 + i * 0.15), 0.09);
    cask(fine, -2.5, 0, 0.6, 0.34, 0.85);
  });
}

/** a cart's wheel that turns in the x–y plane */
export function wheel(k: Kit, x: number, y: number, z: number, r: number) {
  k.add(new THREE.TorusGeometry(r - 0.05, 0.055, 5, 16), DARK_OAK, { x, y, z });
  for (let i = 0; i < 4; i++) k.add(SLAB, PALE_OAK, { x, y, z, rz: (i * Math.PI) / 4, sx: r * 1.86, sy: 0.07, sz: 0.06 });
  k.add(BLOB, DARK_OAK, { x, y, z, sx: 0.22, sy: 0.22, sz: 0.26 });
}
