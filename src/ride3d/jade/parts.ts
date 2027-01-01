/** What Jadewater is built from: roofs with upturned corners, halls, pagodas, lanterns, gates, garden walls and trees. */
import * as THREE from 'three/webgpu';
import { drape } from '../cloth';
import { lit, SPAN_M, TILE_ENDS, type Facing } from '../coverings';
import { BLOB, BOX, CONE4, cyl, CYL12, CYL8, pick, shade, skip, SLAB, type Col, type Kit } from '../kit';
import { dimmed, type Light } from '../lights';
import { gable } from '../roofs';
import { BAMBOO, STEMS } from '../trees';
import { block, face, fitted } from '../walls';

export const TILES: Facing = { of: 'kawara', color: '#4d5b69' };
export const JADE_TILES: Facing = { of: 'kawara', color: '#3f7f6d' };
export const GOLD_TILES: Facing = { of: 'kawara', color: '#d79a35' };
export const RED = '#b8382c';
export const DARK_WOOD = '#54382a';
export const GOLD = '#d9ae4a';
export const STONE = '#a7a196';
export const PLASTER = '#f3ecdc';
/** a lit window after dark: they're so much bigger than lanterns that they glow only this much of what those do */
export const windowLight = (color: string) => dimmed(color, 0.4);
/** lit paper, by day and after dark */
export const paper = (dusk: boolean): Col => (dusk ? windowLight('#ffd48a') : '#f6ecd0');

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type P3 = [number, number, number];

export interface Eaves {
  /** the eaves, along x and z, and the top: a line of ridge if it has no depth (m) */
  w: number;
  d: number;
  top?: [number, number];
  /** from the eaves to the top, and how much higher its corners turn up (m) */
  h: number;
  lift?: number;
  /** the height of the eaves */
  y: number;
  x?: number;
  z?: number;
  /** the ridges down its corners and along its top */
  ridge?: Col;
  /** its underside */
  under?: Col;
}
const COLUMNS = 8;
/** how high the ends of the tiles are (m) */
const ENDS_M = 0.16;
const ROWS = 4;

/** A tiled roof that sweeps down in a curve on all four sides and turns up at its corners. */
export function eaves(k: Kit, roof: Facing, { w, d, top = [0, 0], h, lift = h * 0.28, y, x = 0, z = 0, ridge = shade(roof.color, 0.72), under = DARK_WOOD }: Eaves) {
  /** on the side that looks to +z or, turned, to +x: `e` from corner to corner, -1…1, and `u` from the eaves to the top */
  const at = (side: number, e: number, u: number): P3 => {
    const [half, out] = side % 2 ? [d / 2, w / 2] : [w / 2, d / 2];
    const [topHalf, topOut] = side % 2 ? [top[1] / 2, top[0] / 2] : [top[0] / 2, top[1] / 2];
    const a = e * (half + (topHalf - half) * u);
    const b = out + (topOut - out) * u;
    // steeper toward the top, and higher toward the corners
    const up = h * (0.62 * u + 0.38 * u * u) + lift * Math.abs(e) ** 3 * (1 - u) ** 2;
    const [cos, sin] = [Math.cos((side * Math.PI) / 2), Math.sin((side * Math.PI) / 2)];
    return [a * cos + b * sin, up, b * cos - a * sin];
  };
  const [pos, uv, low]: number[][] = [[], [], []];
  const quad = (to: number[], a: P3, b: P3, c: P3, e: P3) => to.push(...a, ...b, ...c, ...a, ...c, ...e);
  for (let side = 0; side < 4; side++) {
    const long = Math.hypot(h, ((side % 2 ? w - top[0] : d - top[1]) / 2));
    const wide = side % 2 ? d : w;
    for (let i = 0; i < COLUMNS; i++) {
      const [e0, e1] = [-1 + (2 * i) / COLUMNS, -1 + (2 * (i + 1)) / COLUMNS];
      for (let j = 0; j < ROWS; j++) {
        const [u0, u1] = [j / ROWS, (j + 1) / ROWS];
        quad(pos, at(side, e0, u0), at(side, e1, u0), at(side, e1, u1), at(side, e0, u1));
        for (const [e, u] of [[e0, u0], [e1, u0], [e1, u1], [e0, u0], [e1, u1], [e0, u1]]) uv.push((e * wide) / 2 / SPAN_M, (u * long) / SPAN_M);
      }
      // the ends of the tiles along the eaves, and what you see of them from below
      const [a, b] = [at(side, e0, 0), at(side, e1, 0)];
      const down = ([px, py, pz]: P3): P3 => [px, py - ENDS_M, pz];
      quad(pos, down(a), down(b), b, a);
      for (const [e, up] of [[e0, 0], [e1, 0], [e1, 1], [e0, 0], [e1, 1], [e0, 1]]) uv.push((e * wide) / 2 / SPAN_M, TILE_ENDS[up]);
      const inner = ([px, , pz]: P3): P3 => [px * 0.6, 0, pz * 0.6];
      quad(low, inner(a), inner(b), down(b), down(a));
    }
  }
  // and between those a flat ceiling: you can stand under some of these roofs, and others are wider than what holds them up
  const [cx, cz] = [w * 0.3, d * 0.3];
  quad(low, [-cx, 0, -cz], [cx, 0, -cz], [cx, 0, cz], [-cx, 0, cz]);
  const shape = (p: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    return g;
  };
  const tiles = shape(pos);
  tiles.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  tiles.computeVertexNormals();
  k.cover(roof.of, tiles, lit(roof), { x, y, z });
  k.add(shape(low), under, { x, y, z });
  const thick = Math.min(0.42, 0.16 + Math.max(w, d) * 0.018);
  const p = ([a, b, c]: P3, up = 0) => v(x + a, y + b + up, z + c);
  for (let side = 0; side < 4; side++) for (let j = 0; j < ROWS; j++) k.tube(BAR, ridge, p(at(side, 1, j / ROWS), 0.03), p(at(side, 1, (j + 1) / ROWS), 0.03), thick);
  if (!top[0] || top[1]) return;
  const half = top[0] / 2 + thick * 0.4;
  k.add(SLAB, ridge, { x, y: y + h + thick * 0.35, z, sx: half * 2, sy: thick * 1.5, sz: thick * 1.1 });
  // the ornaments at the ends of the ridge
  for (const e of [-1, 1]) k.add(CONE4, ridge, { x: x + e * half, y: y + h + thick * 0.5, z, rz: e * 0.35, sx: thick * 1.5, sy: thick * 3.4, sz: thick * 1.2 });
}
const BAR = cyl(5);

/** paper screens in their frame, its middle at the origin, looking to +z */
export function screen(k: Kit, g: Kit, w: number, h: number, dusk: boolean, frame: Col = DARK_WOOD) {
  g.add(SLAB, paper(dusk), { z: 0.03, sx: w, sy: h, sz: 0.04 });
  const n = Math.max(2, Math.round(w / 0.75));
  for (let i = 0; i <= n; i++) k.add(SLAB, frame, { x: -w / 2 + (w * i) / n, z: 0.07, sx: i % n ? 0.055 : 0.12, sy: h, sz: 0.06 });
  for (const u of [-0.5, -0.17, 0.17, 0.5]) k.add(SLAB, frame, { y: u * h, z: 0.07, sx: w, sy: Math.abs(u) === 0.5 ? 0.12 : 0.05, sz: 0.06 });
}

export interface Hall {
  w: number;
  d: number;
  /** its walls, and the roof over them */
  h: number;
  rise?: number;
  over?: number;
  /** the platform it stands on */
  base?: number;
  roof?: Facing;
  wall?: Col;
  wood?: Col;
  /** how many bays its front has: the middle one, or all, with paper screens */
  bays?: number;
  screens?: 'all' | 'middle';
  dusk: boolean;
}

/** A hall of posts and plaster on a stone platform under a wide roof, its front to +z. Says how high its eaves are. */
export function hall(k: Kit, g: Kit, { w, d, h, rise = d * 0.42, over = 1.3, base = 0.6, roof = TILES, wall = PLASTER, wood = RED, bays = 3, screens = 'middle', dusk }: Hall) {
  block(k, STONE, w + 1.6, base + 0.6, d + 1.6, { y: -0.6 });
  k.add(BOX, wall, { y: base, sx: w - 0.2, sy: h, sz: d - 0.2 });
  for (const s of [-1, 1]) {
    const across = Math.max(1, Math.round(d / 3));
    for (let i = 0; i <= bays; i++) k.add(CYL8, wood, { x: -w / 2 + (w * i) / bays, y: base, z: (s * d) / 2, sx: 0.32, sy: h, sz: 0.32 });
    for (let i = 1; i < across; i++) k.add(CYL8, wood, { x: (s * w) / 2, y: base, z: -d / 2 + (d * i) / across, sx: 0.3, sy: h, sz: 0.3 });
    // the beams that tie them together
    for (const up of [0.14, h - 0.5, h - 0.14]) {
      k.add(SLAB, wood, { y: base + up, z: (s * d) / 2, sx: w, sy: 0.2, sz: 0.2 });
      k.add(SLAB, wood, { x: (s * w) / 2, y: base + up, sx: 0.2, sy: 0.2, sz: d });
    }
  }
  const bay = w / bays;
  for (let i = 0; i < bays; i++) {
    const middle = i === (bays - 1) / 2;
    if (screens === 'middle' && !middle && bays > 1) continue;
    k.push(-w / 2 + bay * (i + 0.5), base + 0.2 + (h - 0.75) / 2, d / 2 - 0.08);
    screen(k, g, bay - 0.45, h - 0.85, dusk);
    k.pop();
  }
  for (let i = 0; base > 0.3 && i < 2; i++) k.add(BOX, shade(STONE, 1.1), { y: -0.4, z: d / 2 + 0.95 + i * 0.35, sx: Math.min(w * 0.5, 4), sy: 0.4 + base * (i ? 0.33 : 0.66), sz: 0.4 });
  eaves(k, roof, { w: w + over * 2, d: d + over * 2, top: [Math.max(0.6, w - d * 0.55), 0], h: rise, y: base + h });
  return base + h;
}

/** A pagoda on its platform, each story smaller than the one below, with a gilded spire of rings. Says how high it is. */
export function pagoda(k: Kit, g: Kit, { w, stories, h = w * 0.55, roof = TILES, wood = RED, dusk }: { w: number; stories: number; h?: number; roof?: Facing; wood?: Col; dusk: boolean }) {
  block(k, STONE, w + 2.4, 1.5, w + 2.4, { y: -0.7 });
  let y = 0.8;
  for (let i = 0; i < stories; i++) {
    const wide = w * (1 - i * (0.42 / stories));
    const tall = i ? h * 0.72 : h;
    k.add(BOX, PLASTER, { y, sx: wide - 0.2, sy: tall, sz: wide - 0.2 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.add(CYL8, wood, { x: (sx * wide) / 2, y, z: (sz * wide) / 2, sx: 0.32, sy: tall, sz: 0.32 });
    for (let side = 0; side < 4; side++) {
      const a = (side * Math.PI) / 2;
      const [fx, fz] = [Math.sin(a), Math.cos(a)];
      const turned = (geo: THREE.BufferGeometry, c: Col, up: number, out: number, sx: number, sy: number, sz: number, to = k) => to.add(geo, c, { x: fx * (wide / 2 + out), y: y + up, z: fz * (wide / 2 + out), ry: a, sx, sy, sz });
      turned(SLAB, wood, tall - 0.14, 0, wide, 0.22, 0.2);
      turned(SLAB, dusk ? windowLight('#ffd48a') : '#8a6a46', tall * 0.45, -0.06, wide * 0.26, tall * 0.62, 0.12, g);
      for (const s of [-1, 1]) k.add(SLAB, wood, { x: fx * (wide / 2) + fz * s * wide * 0.17, y: y + tall / 2, z: fz * (wide / 2) - fx * s * wide * 0.17, ry: a, sx: 0.14, sy: tall, sz: 0.16 });
      // a railed gallery round the upper ones
      if (i) {
        turned(SLAB, wood, 0.05, 0.45, wide + 1, 0.12, 0.9);
        turned(SLAB, wood, 0.62, 0.8, wide + 1.6, 0.09, 0.09);
        turned(SLAB, wood, 0.36, 0.8, wide + 1.6, 0.06, 0.06);
      }
    }
    y += tall;
    const last = i === stories - 1;
    const next = last ? 0.5 : w * (1 - (i + 1) * (0.42 / stories));
    const rise = last ? w * 0.32 : w * 0.16;
    eaves(k, roof, { w: wide + w * 0.52, d: wide + w * 0.52, top: [next + 0.2, next + 0.2], h: rise, lift: w * 0.055, y });
    y += rise - (last ? 0 : 0.1);
  }
  k.add(CYL8, GOLD, { y: y - 0.2, sx: 0.8, sy: 0.4, sz: 0.8 });
  k.add(CYL8, GOLD, { y, sx: 0.14, sy: w * 0.62, sz: 0.14 });
  for (let i = 0; i < 6; i++) k.add(CYL8, GOLD, { y: y + w * (0.1 + i * 0.07), sx: 0.85 - i * 0.1, sy: 0.09, sz: 0.85 - i * 0.1 });
  k.add(BLOB, GOLD, { y: y + w * 0.62, sx: 0.4, sy: 0.55, sz: 0.4 });
  return y + w * 0.62;
}

/** a stone lantern, 1.7 m tall */
export function stoneLantern(k: Kit, g: Kit, dusk: boolean, { x = 0, y = 0, z = 0, size = 1 } = {}) {
  const both = new Set([k, g]);
  both.forEach((kit) => kit.push(x, y, z, 0, 0, size));
  k.add(cyl(6), '#8f8b80', { y: -0.4, sx: 0.8, sy: 0.55, sz: 0.8 });
  k.add(cyl(8, 0.42), STONE, { y: 0.15, sx: 0.32, sy: 0.7, sz: 0.32 });
  k.add(cyl(6, 0.5), '#b5afa3', { y: 0.85, sx: 0.62, sy: 0.14, sz: 0.62 });
  g.add(BOX, dusk ? '#ffcf80' : '#57534b', { y: 0.99, sx: 0.32, sy: 0.32, sz: 0.32 });
  if (dusk) g.lamp(0, 1.15, 0, { color: '#ffcf80', reach: 6, pool: 3.5 });
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.add(BOX, STONE, { x: a * 0.18, y: 0.99, z: b * 0.18, sx: 0.09, sy: 0.32, sz: 0.09 });
  k.add(cyl(6, 0.12), '#8f8b80', { y: 1.31, sx: 0.95, sy: 0.3, sz: 0.95 });
  k.add(BLOB, STONE, { y: 1.66, sx: 0.18, sy: 0.24, sz: 0.18 });
  both.forEach((kit) => kit.pop());
}

/** a round paper lantern with its black caps, hanging from (x, y, z). Its light may come from `lower` down than that (m), which makes for longer shadows */
export function paperLantern(k: Kit, g: Kit, dusk: boolean, x: number, y: number, z: number, size = 1, color: Col = dusk ? '#ff7a4a' : '#d8402f', { lower = 0, ...light }: Partial<Light> & { lower?: number } = {}) {
  g.add(LANTERN, color, { x, y: y - 0.52 * size, z, sx: 0.62 * size, sy: 0.74 * size, sz: 0.62 * size });
  if (dusk) g.lamp(x, y - 0.52 * size - lower, z, { color, reach: 9 * size, pool: 4 * size, ...light });
  for (const up of [-0.93, -0.18]) k.add(CYL8, '#2c2523', { x, y: y + up * size, z, sx: 0.28 * size, sy: 0.08 * size, sz: 0.28 * size });
  k.add(BOX, GOLD, { x, y: y - 1.16 * size, z, sx: 0.05 * size, sy: 0.24 * size, sz: 0.05 * size });
}
const LANTERN = new THREE.SphereGeometry(0.5, 9, 6);

/** A red gate over the way through it, along z: its posts `w` apart, which go down so many `feet` (m). */
export function torii(k: Kit, w: number, h: number, { feet = 0.8, color = RED }: { feet?: number; color?: Col } = {}) {
  const half = w / 2;
  // the top beam, turned up at its ends under a black cap: the middle of it
  const n = 8;
  const top = (e: number) => v(e * (half + 1.6), h + 0.18 + Math.abs(e) ** 3 * 0.5, 0);
  for (const s of [-1, 1]) {
    // a post leans in, and all that's on it goes by that
    const on = (y: number) => v(s * half * (1.03 - (0.06 * (y + feet)) / (h + feet)), y, 0);
    const end = top(on(h).x / (half + 1.6)).y;
    k.tube(CYL12, color, on(-feet), on(end), 0.56);
    // a ring under the beam, a black sleeve at its foot, and the round stone it stands on
    k.tube(CYL12, color, on(end - 0.44), on(end - 0.1), 0.78);
    k.tube(CYL12, '#2c2523', on(-0.1), on(0.72), 0.66);
    k.add(CYL12, STONE, { x: on(0).x, y: -feet, sx: 1.16, sy: feet + 0.08, sz: 1.16 });
    k.add(cyl(12, 0.4), shade(STONE, 1.08), { x: on(0).x, y: 0.08, sx: 1.16, sy: 0.12, sz: 1.16 });
  }
  k.add(SLAB, color, { y: h - 1.15, sx: w + 1.3, sy: 0.42, sz: 0.34 });
  k.add(BOX, color, { y: h - 0.96, sx: 0.44, sy: 1, sz: 0.3 });
  k.add(BOX, GOLD, { y: h - 0.86, z: 0, sx: 0.32, sy: 0.72, sz: 0.4 });
  for (let i = 0; i < n; i++) {
    const [a, b] = [top(-1 + (2 * i) / n), top(-1 + (2 * (i + 1)) / n)];
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const tilt = Math.atan2(b.y - a.y, b.x - a.x);
    const long = a.distanceTo(b) + 0.04;
    k.add(SLAB, color, { x: mid.x, y: mid.y, rz: tilt, sx: long, sy: 0.5, sz: 0.46 });
    k.add(SLAB, '#2c2523', { x: mid.x, y: mid.y + 0.34, rz: tilt, sx: long, sy: 0.2, sz: 0.74 });
  }
}

/** A garden's gate over the way through it, along z: its posts `w` apart, under a roof of their own. */
export function gardenGate(k: Kit, w: number) {
  for (const s of [-1, 1]) {
    k.add(BOX, DARK_WOOD, { x: (s * w) / 2, y: -0.6, sx: 0.24, sy: 3.1, sz: 0.24 });
    k.add(SLAB, STONE, { x: (s * w) / 2, sx: 0.46, sy: 0.4, sz: 0.46 });
    k.add(SLAB, DARK_WOOD, { x: (s * w) / 2, y: 2.4, sx: 0.16, sy: 0.16, sz: 1.3 });
  }
  for (const y of [2.12, 2.52]) k.add(SLAB, DARK_WOOD, { y, sx: w + 0.8, sy: 0.18, sz: 0.2 });
  gable(k, TILES, { w: w + 0.5, d: 1.3, h: 0.6, y: 2.55, over: 0.3, eaves: 0.3, trim: DARK_WOOD });
}

/** A plastered wall with a tiled cap from a to b, both on the ground, `h` tall. */
export function gardenWall(k: Kit, a: THREE.Vector3, b: THREE.Vector3, h: number, { roof = TILES, wall = PLASTER, foot = 0.9 }: { roof?: Facing; wall?: Col; foot?: number } = {}) {
  const [ex, ez] = [b.x - a.x, b.z - a.z];
  const long = Math.hypot(ex, ez);
  k.push((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, Math.atan2(-ez, ex));
  block(k, STONE, long + 0.5, foot + 1, 0.9, { y: -1 });
  k.add(BOX, wall, { y: foot, sx: long, sy: h - foot, sz: 0.5 });
  const n = Math.max(1, Math.round(long / 4));
  for (let i = 0; i <= n; i++) k.add(BOX, DARK_WOOD, { x: -long / 2 + (long * i) / n, y: foot, sx: 0.2, sy: h - foot, sz: 0.58 });
  for (const s of [-1, 1]) {
    k.push(0, h + 0.18, s * 0.38, s > 0 ? 0 : Math.PI, 0.5);
    face(k, roof, fitted(new THREE.BoxGeometry(long + 0.3, 0.12, 0.95)));
    k.pop();
  }
  k.add(SLAB, shade(roof.color, 0.75), { y: h + 0.46, sx: long + 0.4, sy: 0.22, sz: 0.3 });
  k.pop();
}

const PINKS = ['#ffcadd', '#ffb3cf', '#ffdde8'];
/** A cherry in bloom, `size` m tall, or anything else as wide, in two of these colors. */
export function cherry(k: Kit, rand: () => number, x: number, y: number, z: number, size: number, colors = PINKS, girth = 1) {
  const [ry, i] = [rand() * 6, Math.floor(rand() * colors.length)];
  skip(rand, 11);
  k.grow('cherry', x, y, z, size, { color: colors[i], second: colors[(i + 1) % colors.length], girth, ry });
}

/** A pine clipped into clouds, its trunk bent this way and that. */
export function gardenPine(k: Kit, rand: () => number, x: number, y: number, z: number, size: number) {
  k.grow('cloudPine', x, y, z, size, { color: pick(rand, ['#3f7f4c', '#357046', '#4a8a50']), ry: rand() * 6.3 });
  skip(rand, 5);
}

/** a clump of bamboo planted by hand, by a building or a fence, `h` m tall */
export function bambooClump(k: Kit, rand: () => number, x: number, y: number, z: number, h: number) {
  k.grow('bamboo', x, y, z, h, { color: pick(rand, BAMBOO.colors), second: pick(rand, STEMS), ry: rand() * 6.3 });
  skip(rand, 171);
}

/** a tall narrow banner on a pole, with marks like brush strokes down it */
export function banner(k: Kit, h: number, color: Col, ink: Col = '#f6efdf') {
  k.add(BAR, DARK_WOOD, { sx: 0.1, sy: h, sz: 0.1 });
  k.add(SLAB, DARK_WOOD, { x: 0.4, y: h - 0.12, sx: 0.9, sy: 0.07, sz: 0.07 });
  drape(k, color, 0.72, h * 0.6, 0.03, { x: 0.46, y: h - 0.15 - h * 0.3 });
  k.add(CYL12, ink, { x: 0.46, y: h - 0.7, z: -0.03, rx: Math.PI / 2, sx: 0.42, sy: 0.06, sz: 0.42 });
  for (let i = 0; i < 3; i++) k.add(SLAB, ink, { x: 0.46, y: h * (0.62 - i * 0.12), rz: i % 2 ? 0.3 : -0.2, sx: 0.34 - i * 0.05, sy: 0.09, sz: 0.05 });
}

/** a drum on its stand, its skins to ±z */
export function taiko(k: Kit, x: number, y: number, z: number, ry: number, r: number) {
  k.push(x, y, z, ry);
  k.add(CYL12, '#9a3b28', { y: r + 0.45, z: -r * 0.8, rx: Math.PI / 2, sx: r * 2, sy: r * 1.6, sz: r * 2 });
  for (const s of [-1, 1]) {
    k.add(CYL12, '#efe2c4', { y: r + 0.45, z: s * r * 0.82 - 0.02, rx: Math.PI / 2, sx: r * 1.84, sy: 0.05, sz: r * 1.84 });
    for (const e of [-1, 1]) k.tube(BAR, DARK_WOOD, v(e * r * 0.95, 0, s * r * 0.55), v(e * r * 0.55, r * 0.62 + 0.3, s * r * 0.55), 0.14);
  }
  k.pop();
}
