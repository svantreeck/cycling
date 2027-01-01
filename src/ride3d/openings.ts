/**
 * Windows, doors, shop fronts and what else goes on the front of a building. Each is drawn in the kit's current frame,
 * on a wall that faces +z. `g` takes the glass: a kit that glows, or the same as `k` when nobody's home.
 */
import * as THREE from 'three/webgpu';
import { lit } from './coverings';
import { BOX, CONE4, CYL12, cyl, ROCK, shade, SLAB, type Col, type Kit, type Paint } from './kit';
import { LANTERN } from './lights';
import { fitted } from './walls';

export const TRIM = '#f1eadb';
export const BLOOMS = ['#d9486a', '#e8b23a', '#e86a4a', '#f3f0ea', '#b07ad0'];
/** A mound of flowers about `wide` m across, its foot at (x, y, z): in a pot, a tub or a basket. */
export function posy(k: Kit, x: number, y: number, z: number, wide: number, bloom: Col, leaf: Col = '#4d8a48') {
  k.grow('bush', x, y, z, wide * 0.8, { color: leaf, second: bloom, ry: x * 5 + z * 3 });
}
const IRON = '#2b2e36';

/** a SLAB without its back, which the wall hides */
export const RELIEF = (() => {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.clearGroups();
  g.setIndex([...g.index!.array].slice(0, 30));
  return g;
})();
/** a flat piece, and a half circle that stands on it */
export const FLAT = new THREE.PlaneGeometry(1, 1);
const ARCH = new THREE.CircleGeometry(0.5, 10, 0, Math.PI);
const BAR = cyl(4);

/** glass, with the sky in one corner of it */
export const glint = (c: Col): Paint => (x, y) => (y > x ? shade(c, 1.22) : c);

/** `draw` in a frame of its own, in both kits (or the one, if they're the same) */
export function onWall(k: Kit, g: Kit, x: number, y: number, z: number, ry: number, draw: () => void) {
  const kits = new Set([k, g]);
  kits.forEach((kit) => kit.push(x, y, z, ry));
  draw();
  kits.forEach((kit) => kit.pop());
}

/** what's over a window: nothing but its frame, a lintel, one with a keystone, a little gable, or a round top */
export type Head = 'plain' | 'lintel' | 'key' | 'gable' | 'arch';
export interface Pane {
  window: Col;
  trim?: Col;
  shutters?: Col;
  /** the flowers in a box on its sill */
  box?: Col;
  head?: Head;
}

/** A window, its middle at the origin. */
export function pane(k: Kit, g: Kit, w: number, h: number, { window, trim = TRIM, shutters, box, head = 'plain' }: Pane) {
  k.add(RELIEF, trim, { z: 0.03, sx: w + 0.26, sy: h + 0.26, sz: 0.1 });
  g.add(FLAT, glint(window), { z: 0.13, sx: w, sy: h });
  if (head === 'arch') {
    k.add(ARCH, trim, { y: h / 2, z: 0.08, sx: w + 0.26, sy: w + 0.26 });
    g.add(ARCH, window, { y: h / 2, z: 0.13, sx: w, sy: w });
  }
  // glazing bars
  k.add(FLAT, trim, { z: 0.18, sx: 0.08, sy: h });
  k.add(FLAT, trim, { y: h * 0.12, z: 0.18, sx: w, sy: 0.07 });
  if (h > 1.4) k.add(FLAT, trim, { y: -h * 0.2, z: 0.18, sx: w, sy: 0.06 });
  // the sill, and what's over it
  k.add(RELIEF, trim, { y: -h / 2 - 0.16, z: 0.13, sx: w + 0.46, sy: 0.14, sz: 0.3 });
  const over = h / 2 + 0.22;
  if (head === 'lintel' || head === 'key') k.add(RELIEF, trim, { y: over, z: 0.1, sx: w + 0.5, sy: 0.2, sz: 0.24 });
  if (head === 'key') k.add(RELIEF, trim, { y: over + 0.02, z: 0.15, sx: 0.26, sy: 0.42, sz: 0.26 });
  if (head === 'gable') {
    k.add(RELIEF, trim, { y: over - 0.02, z: 0.1, sx: w + 0.56, sy: 0.13, sz: 0.24 });
    k.add(CONE4, trim, { y: over, z: 0.06, sx: w + 0.5, sy: 0.4, sz: 0.24 });
  }
  if (shutters) {
    const wide = Math.max(0.4, w * 0.48);
    for (const e of [-1, 1]) {
      const x = e * (w / 2 + 0.16 + wide / 2);
      k.add(RELIEF, shutters, { x, z: 0.06, sx: wide, sy: h + 0.14, sz: 0.1 });
      // two sunk panels, dark at the top where the frame shades them
      for (const s of [-1, 1]) k.add(FLAT, (_x, y) => shade(shutters, y > 0 ? 0.66 : 0.8), { x, y: s * (h * 0.245), z: 0.15, sx: wide * 0.66, sy: h * 0.42 });
    }
  }
  if (box) {
    k.add(RELIEF, '#6b4a33', { y: -h / 2 - 0.18, z: 0.33, sx: w + 0.26, sy: 0.28, sz: 0.34 });
    for (const [x, c] of [[-0.34, box], [-0.1, '#4f7d3a'], [0.12, box], [0.36, box]] as const) k.add(ROCK, c, { x: x * (w + 0.1), y: -h / 2 + 0.03, z: 0.35, ry: x * 9, sx: 0.4, sy: 0.36, sz: 0.4 });
  }
}

/** A window for a wall that's only seen from some way off: the same from there, of far fewer parts. */
export function farPane(k: Kit, g: Kit, w: number, h: number, { window, trim = TRIM, shutters }: Pick<Pane, 'window' | 'trim' | 'shutters'>) {
  k.add(FLAT, trim, { z: 0.06, sx: w + 0.26, sy: h + 0.26 });
  g.add(FLAT, glint(window), { z: 0.1, sx: w, sy: h });
  // its bars, and the sill
  k.add(FLAT, trim, { z: 0.14, sx: 0.07, sy: h });
  k.add(FLAT, trim, { y: h * 0.1, z: 0.14, sx: w, sy: 0.07 });
  k.add(RELIEF, trim, { y: -h / 2 - 0.16, z: 0.1, sx: w + 0.4, sy: 0.12, sz: 0.28 });
  if (shutters) for (const e of [-1, 1]) k.add(RELIEF, shutters, { x: e * (w / 2 + 0.38), z: 0.04, sx: 0.46, sy: h + 0.1, sz: 0.12 });
}

/** a door's step comes this far out from the wall */
export const DOORSTEP = 0.9;

/** A door in its frame, on a step, from the ground up. `over` is a window above it. */
export function door(k: Kit, w: number, h: number, color: Col, stone: Col, trim: Col = TRIM, over?: { g: Kit; window: Col }) {
  k.add(BOX, trim, { sx: w + 0.32, sy: h + 0.16, sz: 0.14 });
  k.add(BOX, color, { z: 0.05, sx: w, sy: h, sz: 0.14 });
  // panels, a handle and a letter plate
  for (const x of [-0.25, 0.25]) for (const [y, tall] of [[0.24, 0.3], [0.68, 0.42]]) k.add(FLAT, shade(color, 1.4), { x: x * w, y: y * h, z: 0.17, sx: w * 0.34, sy: h * tall });
  k.add(SLAB, '#d4a73a', { x: w * 0.42, y: h * 0.46, z: 0.16, sx: 0.09, sy: 0.09, sz: 0.1 });
  k.add(BOX, stone, { y: -0.5, z: DOORSTEP / 2, sx: w + 0.8, sy: 0.55, sz: DOORSTEP });
  if (!over) return;
  k.add(ARCH, trim, { y: h + 0.12, z: 0.08, sx: w + 0.32, sy: w + 0.32 });
  over.g.add(ARCH, over.window, { y: h + 0.14, z: 0.13, sx: w - 0.06, sy: w - 0.06 });
  for (const a of [-0.8, 0, 0.8]) k.add(FLAT, trim, { x: Math.sin(a) * w * 0.24, y: h + 0.14 + Math.cos(a) * w * 0.24, z: 0.18, rz: -a, sx: 0.06, sy: w * 0.46 });
}

/** A striped awning, from the wall at the origin out and down toward +z. */
export function awning(k: Kit, w: number, long: number, [a, b]: readonly [Col, Col], tilt = 0.35) {
  const n = Math.max(3, Math.round(w / 0.62) | 1);
  const [z, y] = [Math.cos(tilt) * long, -Math.sin(tilt) * long];
  // each stripe has folds of its own
  const stripe = (i: number, high: number, deep: number) => fitted(new THREE.BoxGeometry(w / n, high, deep).translate((i * w) / n, 0, 0)).translate((-i * w) / n, 0, 0);
  const color = (i: number) => lit({ of: 'canvas', color: i % 2 ? b : a });
  k.push(0, 0, 0, 0, tilt);
  for (let i = 0; i < n; i++) k.cover('canvas', () => stripe(i, 0.08, long), color(i), { x: (i - (n - 1) / 2) * (w / n), z: long / 2 });
  k.pop();
  // the edge that hangs down in front, scalloped
  for (let i = 0; i < n; i++) k.cover('canvas', () => stripe(i, i % 2 ? 0.26 : 0.32, 0.05), color(i), { x: (i - (n - 1) / 2) * (w / n), y: y - (i % 2 ? 0.12 : 0.15), z: z - 0.02 });
}

/** A shop's window in a painted wooden front, `w` × `h` from the ground, with a board for its name over it. */
export function shopFront(k: Kit, g: Kit, w: number, h: number, paint: Col, window: Col) {
  const pale = shade(paint, 1.45);
  k.add(RELIEF, paint, { y: h / 2, z: 0.05, sx: w, sy: h, sz: 0.14 });
  const [low, high] = [0.62, h - 0.62];
  g.add(FLAT, glint(window), { y: (low + high) / 2, z: 0.17, sx: w - 0.4, sy: high - low });
  const n = Math.max(2, Math.round(w / 1.5));
  for (let i = 0; i <= n; i++) k.add(RELIEF, paint, { x: -w / 2 + 0.12 + ((w - 0.24) * i) / n, y: h / 2, z: 0.16, sx: i % n ? 0.09 : 0.24, sy: h, sz: 0.12 });
  k.add(FLAT, paint, { y: high - 0.45, z: 0.21, sx: w - 0.4, sy: 0.08 });
  for (let i = 0; i < n; i++) k.add(FLAT, shade(paint, 0.72), { x: -w / 2 + 0.12 + ((w - 0.24) * (i + 0.5)) / n, y: 0.34, z: 0.17, sx: (w - 0.3) / n - 0.24, sy: 0.32 });
  k.add(RELIEF, pale, { y: low, z: 0.2, sx: w, sy: 0.08, sz: 0.2 });
  // the board, with something like lettering on it
  k.add(RELIEF, shade(paint, 0.8), { y: h - 0.24, z: 0.16, sx: w, sy: 0.4, sz: 0.16 });
  k.add(RELIEF, pale, { y: h + 0.02, z: 0.2, sx: w + 0.16, sy: 0.12, sz: 0.3 });
  for (let i = 0; i < 7; i++) k.add(FLAT, '#f0d9a0', { x: (i - 3) * 0.24, y: h - 0.24, z: 0.27, sx: i === 3 ? 0.08 : 0.15, sy: i % 3 ? 0.16 : 0.22 });
}

/** a round sign on an iron arm, sticking out over the street */
export function hangingSign(k: Kit, color: Col) {
  k.add(SLAB, IRON, { z: 0.5, sx: 0.06, sy: 0.06, sz: 1 });
  k.add(SLAB, IRON, { y: -0.18, z: 0.26, rx: 0.65, sx: 0.05, sy: 0.05, sz: 0.62 });
  k.add(CYL12, '#f0d9a0', { x: 0.05, y: -0.46, z: 0.66, rz: Math.PI / 2, sx: 0.74, sy: 0.1, sz: 0.74 });
  k.add(CYL12, color, { x: 0.075, y: -0.46, z: 0.66, rz: Math.PI / 2, sx: 0.6, sy: 0.15, sz: 0.6 });
}

/** a balcony with an iron railing, its floor at the origin */
export function balcony(k: Kit, w: number, stone: Col = TRIM) {
  const out = 0.95;
  k.add(SLAB, stone, { y: -0.08, z: out / 2, sx: w, sy: 0.16, sz: out });
  for (const e of [-1, 1]) k.add(SLAB, stone, { x: e * (w / 2 - 0.25), y: -0.32, z: 0.24, rx: -0.5, sx: 0.18, sy: 0.4, sz: 0.5 });
  const n = Math.round(w / 0.26);
  for (let i = 0; i <= n; i++) k.add(BAR, IRON, { x: -w / 2 + 0.05 + ((w - 0.1) * i) / n, z: out - 0.06, sx: 0.05, sy: 0.92, sz: 0.05 });
  for (const e of [-1, 1]) {
    for (const z of [0.2, 0.42, 0.64]) k.add(BAR, IRON, { x: e * (w / 2 - 0.05), z, sx: 0.05, sy: 0.92, sz: 0.05 });
    k.add(SLAB, IRON, { x: e * (w / 2 - 0.05), y: 0.94, z: out / 2, sx: 0.09, sy: 0.07, sz: out });
  }
  k.add(SLAB, IRON, { y: 0.94, z: out - 0.06, sx: w, sy: 0.07, sz: 0.09 });
}

/** a lantern on a bracket: `lit` is a kit that glows, or `k` by day */
export function lantern(k: Kit, lit: Kit, glow: Col) {
  k.add(SLAB, IRON, { y: 0.2, z: 0.17, sx: 0.05, sy: 0.05, sz: 0.34 });
  lit.add(BOX, glow, { y: -0.18, z: 0.32, sx: 0.18, sy: 0.28, sz: 0.18 });
  if (lit !== k) lit.lamp(0, -0.04, 0.32, LANTERN);
  k.add(CONE4, IRON, { y: 0.09, z: 0.32, sx: 0.3, sy: 0.18, sz: 0.3 });
}

/** big stones up a corner of the wall, turned long and short by turns, from the origin to `h` */
export function quoins(k: Kit, h: number, color: Col, e: 1 | -1) {
  const n = Math.round(h / 0.62);
  for (let i = 0; i < n; i++) {
    const long = i % 2 ? 0.62 : 0.4;
    k.add(RELIEF, color, { x: e * (0.04 - long / 2), y: ((i + 0.5) * h) / n, z: 0.02, sx: long, sy: h / n - 0.07, sz: 0.12 });
  }
}

// ------------------------------------------------------------ churches

/** A pointed doorway in stone, with two doors, on steps. */
export function portal(k: Kit, w: number, h: number, stone: Col) {
  k.add(BOX, shade(stone, 1.1), { sx: w + 0.6, sy: h + 0.15, sz: 0.24 });
  k.add(CONE4, shade(stone, 1.1), { y: h + 0.15, sx: w + 0.6, sy: w * 0.55, sz: 0.24 });
  k.add(BOX, shade(stone, 0.85), { z: 0.05, sx: w + 0.24, sy: h + 0.04, sz: 0.24 });
  k.add(BOX, '#4a3024', { z: 0.1, sx: w, sy: h, sz: 0.2 });
  k.add(BOX, '#2f1f18', { z: 0.12, sx: 0.07, sy: h, sz: 0.2 });
  for (const e of [-1, 1]) for (const y of [0.25, 0.75]) k.add(SLAB, '#2b2523', { x: e * w * 0.27, y: h * y, z: 0.21, sx: w * 0.4, sy: 0.09, sz: 0.05 });
  for (let i = 0; i < 2; i++) k.add(BOX, stone, { y: -1, z: 0.55 + i * 0.5, sx: w + 1, sy: 1 - i * 0.22, sz: 1 });
}

/** A round window `r` across from its middle to its rim, with stone tracery. In a ruin the glass has gone. */
export function rose(k: Kit, glass: { g: Kit; window: Col } | null, r: number, stone: Col) {
  if (glass) {
    k.add(CYL12, stone, { z: -0.06, rx: Math.PI / 2, sx: r * 2.2, sy: 0.12, sz: r * 2.2 });
    glass.g.add(CYL12, glass.window, { z: 0, rx: Math.PI / 2, sx: r * 2, sy: 0.1, sz: r * 2 });
  }
  k.add(new THREE.TorusGeometry(r, r * 0.13, 5, 20), stone, { z: 0.08 });
  k.add(new THREE.TorusGeometry(r * 0.32, r * 0.08, 4, 10), stone, { z: 0.08 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.tube(BOX, stone, new THREE.Vector3(Math.cos(a) * r * 0.32, Math.sin(a) * r * 0.32, 0.08), new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0.08), r * 0.11);
  }
}

/** a clock's face: ten past ten */
export function clock(k: Kit, g: Kit, r: number, white: Col) {
  k.add(CYL12, '#3b3f4a', { z: 0, rx: Math.PI / 2, sx: r * 2.35, sy: 0.12, sz: r * 2.35 });
  g.add(CYL12, white, { z: 0.06, rx: Math.PI / 2, sx: r * 2, sy: 0.12, sz: r * 2 });
  for (let i = 0; i < 12; i++) k.add(FLAT, IRON, { x: Math.sin((i * Math.PI) / 6) * r * 0.82, y: Math.cos((i * Math.PI) / 6) * r * 0.82, z: 0.22, rz: (-i * Math.PI) / 6, sx: r * 0.08, sy: r * (i % 3 ? 0.14 : 0.26) });
  for (const [a, long, wide] of [[-1.05, 0.5, 0.13], [1.05, 0.78, 0.1]]) k.tube(BOX, IRON, new THREE.Vector3(0, 0, 0.23), new THREE.Vector3(Math.sin(a) * r * long, Math.cos(a) * r * long, 0.23), r * wide);
}

/** where the bells hang: slats in a stone frame with a round top, `w` × `h` from its foot */
export function belfry(k: Kit, w: number, h: number, stone: Col) {
  k.add(RELIEF, stone, { y: h / 2, z: 0.03, sx: w + 0.5, sy: h + 0.2, sz: 0.14 });
  k.add(ARCH, stone, { y: h + 0.1, z: 0.1, sx: w + 0.5, sy: w + 0.5 });
  k.add(FLAT, '#2c2723', { y: h / 2, z: 0.13, sx: w, sy: h });
  k.add(ARCH, '#2c2723', { y: h, z: 0.13, sx: w, sy: w });
  const n = Math.round(h / 0.36);
  for (let j = 0; j < n; j++) k.add(SLAB, '#6b5c4e', { y: ((j + 0.5) * h) / n, z: 0.16, rx: 0.5, sx: w, sy: 0.24, sz: 0.08 });
  k.add(RELIEF, stone, { y: -0.12, z: 0.12, sx: w + 0.8, sy: 0.2, sz: 0.34 });
}
