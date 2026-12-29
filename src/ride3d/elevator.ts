/**
 * Hollowbrook's grain elevator, beside the railway: a row of concrete silos with a picture painted across them, the tower that
 * lifts the grain, steel bins that it runs down to through pipes, a shed where trucks unload, and a heap of corn that there was
 * no room left for. Its front (+z) is toward the road, and +x is the way you ride.
 */
import * as THREE from 'three/webgpu';
import { SPAN_M } from './coverings';
import { BLOB, BOX, CONE4, CYL12, CYL8, cyl, Kit, rng, shade, SLAB, type Col } from './kit';
import { farPane, onWall } from './openings';
import { gable, type Roof } from './roofs';
import { picture, write } from './signs';
import type { Site } from './stonework';
import { block } from './walls';

const CONCRETE = '#e3dccb';
const STEEL = '#c3cbce';
const DARK = '#3a4046';
const GREEN = '#2f6b4a';
const CREAM = '#fbf3dc';
const CORN = '#e6b43c';
const ROOF: Roof = { of: 'metal', color: '#3f7a58' };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** the silos: how wide half of one is, how high, how many side by side, where the first is, and the row behind them (m) */
const SILO = { r: 2.7, h: 19, n: 4, x: 0, back: -5.35 };
const ROW = { from: SILO.x - SILO.r, to: SILO.x + SILO.r * (SILO.n * 2 - 1) };
/** the tower at the near end of them, and the gallery on top of them, near enough to the front that its name isn't hidden from below */
const TOWER = { x: -5.9, z: SILO.back / 2, w: 6.4, h: 26 };
const GALLERY = { h: 3.1, d: 4.6, z: -0.5 };
/** the shed trucks drive through, along x */
const SHED = { x: -7.9, z: 3.6, w: 10, d: 5.4, h: 4.9 };
/** the steel bins */
const BINS = [
  { x: -17, z: -8.8, r: 4, h: 8.6 },
  { x: -17.3, z: -0.9, r: 3.2, h: 6.9 },
];
/** the heap of corn, and where the track comes in */
const HEAP = { x: -12.6, z: 13, r: 4, h: 2.3 };
export const YARD = { x: 2, z: 19 };

// ------------------------------------------------------------ what's painted on it

/** the sheet with all of it, and where on that each is: the picture on the silos, the name on the gallery, and the badge on the tower (px) */
const SHEET = { w: 768, h: 832 };
const ART = { mural: [0, 0, 768, 576], name: [0, 580, 768, 84], badge: [0, 668, 164, 164] } as const;
/** the picture goes from here to here up the silos (m) */
const MURAL = { low: 1.3, high: 17.5 };
type Pen = CanvasRenderingContext2D;

const blob = (g: Pen, color: string, pts: [number, number][]) => {
  g.fillStyle = color;
  g.beginPath();
  pts.forEach(([x, y]) => g.lineTo(x, y));
  g.fill();
};
const round = (g: Pen, color: string, x: number, y: number, r: number) => {
  g.fillStyle = color;
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
};
const stroke = (g: Pen, color: string, wide: number, pts: [number, number][]) => {
  g.strokeStyle = color;
  g.lineWidth = wide;
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  pts.forEach(([x, y]) => g.lineTo(x, y));
  g.stroke();
};

/** an ear of corn in its leaves, `h` px high, its foot at (x, y) */
export function ear(g: Pen, x: number, y: number, h: number, lean = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(lean);
  const w = h * 0.17;
  g.fillStyle = '#f2c53d';
  g.beginPath();
  g.ellipse(0, -h * 0.58, w, h * 0.42, 0, 0, Math.PI * 2);
  g.fill();
  for (let r = 0; r < 11; r++)
    for (let c = -2; c <= 2; c++) {
      const [px, py] = [c * w * 0.4, -h * 0.94 + r * h * 0.068];
      if ((px / w) ** 2 + ((py + h * 0.58) / (h * 0.42)) ** 2 < 0.86) round(g, (r + c) % 2 ? '#ffdf73' : '#d99c25', px, py, h * 0.027);
    }
  for (const e of [-1, 1]) {
    g.fillStyle = e < 0 ? '#4f9048' : '#3d7a3f';
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(e * w * 2.6, -h * 0.28, e * w * 1.35, -h * 0.74);
    g.quadraticCurveTo(e * w * 0.7, -h * 0.4, -e * w * 0.35, -h * 0.05);
    g.fill();
  }
  g.restore();
}

/** Someone on a bike, going to the right: wheels of `r` px, which stand on y. */
export function cyclist(g: Pen, x: number, y: number, r: number) {
  const at = (u: number, v: number): [number, number] => [x + u * r, y - v * r];
  const [back, front, crank, saddle, bars] = [at(-1.35, 1), at(1.35, 1), at(-0.15, 0.95), at(-0.62, 2.55), at(0.98, 2.6)];
  for (const [wx, wy] of [back, front]) {
    g.strokeStyle = '#26282e';
    g.lineWidth = r * 0.13;
    g.beginPath();
    g.arc(wx, wy, r * 0.93, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < 6; i++) stroke(g, 'rgba(38,40,46,0.55)', r * 0.025, [[wx - Math.cos(i * 0.524) * r * 0.9, wy - Math.sin(i * 0.524) * r * 0.9], [wx + Math.cos(i * 0.524) * r * 0.9, wy + Math.sin(i * 0.524) * r * 0.9]]);
  }
  const frame = '#d8432f';
  stroke(g, '#3a2a24', r * 0.2, [at(-0.45, 2.75), at(0.1, 1.75), at(-0.35, 0.72)]);
  stroke(g, frame, r * 0.13, [back, crank, at(0.85, 2.2), at(-0.5, 2.2), back]);
  stroke(g, frame, r * 0.13, [crank, saddle]);
  stroke(g, frame, r * 0.11, [at(0.85, 2.25), front]);
  stroke(g, '#26282e', r * 0.11, [at(0.8, 2.45), bars, at(1.18, 2.3), at(0.95, 2.12)]);
  stroke(g, '#26282e', r * 0.14, [at(-0.85, 2.6), at(-0.35, 2.6)]);
  // hips, back, arms and head, over the leg that's nearer
  stroke(g, '#f2c9a0', r * 0.2, [at(0.62, 1.95), at(0.12, 0.62)]);
  stroke(g, '#23262d', r * 0.36, [at(-0.5, 2.85), at(0.6, 2.02)]);
  stroke(g, '#1f8a94', r * 0.62, [at(-0.4, 3.0), at(0.45, 3.85)]);
  stroke(g, '#fff6dc', r * 0.12, [at(-0.32, 3.42), at(0.02, 3.12)]);
  stroke(g, '#f2c9a0', r * 0.18, [at(0.5, 3.75), at(0.78, 3.05), at(1.12, 2.66)]);
  round(g, '#f2c9a0', ...at(0.86, 4.36), r * 0.34);
  g.fillStyle = '#e8b23a';
  g.beginPath();
  g.ellipse(...at(0.84, 4.52), r * 0.46, r * 0.33, 0.2, Math.PI, Math.PI * 2);
  g.fill();
}

/** Sunrise over the hills, with corn on both sides and someone out for an early ride. */
function mural(g: Pen, W: number, H: number) {
  const sky = g.createLinearGradient(0, 0, 0, H * 0.62);
  [['#2c6d97', 0], ['#5fa3b8', 0.34], ['#f3cf86', 0.72], ['#f5a254', 1]].forEach(([c, at]) => sky.addColorStop(at as number, c as string));
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  const [sx, sy] = [W * 0.64, H * 0.5];
  for (let i = 0; i < 22; i++) {
    const [a, b] = [(i / 22) * Math.PI * 2, ((i + 0.5) / 22) * Math.PI * 2];
    blob(g, 'rgba(255,238,180,0.26)', [[sx, sy], [sx + Math.cos(a) * W, sy + Math.sin(a) * W], [sx + Math.cos(b) * W, sy + Math.sin(b) * W]]);
  }
  round(g, '#ffd98a', sx, sy, H * 0.185);
  round(g, '#fff1c4', sx, sy, H * 0.15);
  // geese
  for (let i = 0; i < 7; i++) {
    const [x, y] = [W * (0.24 + Math.abs(i - 3) * -0.028 + (i - 3) * 0.012), H * (0.17 + (i - 3) * 0.024)];
    stroke(g, '#2a4250', 3, [[x - 9, y - 5], [x, y], [x + 9, y - 6]]);
  }
  const hill = (color: string, y: number, up: number, waves: number, from: number) =>
    blob(g, color, [[0, H], ...Array.from({ length: 41 }, (_, i): [number, number] => [(i / 40) * W, H * (y - up * Math.sin(from + (i / 40) * waves))]), [W, H]]);
  hill('#8f9d57', 0.56, 0.035, 5.2, 0.6);
  hill('#6f9a4e', 0.62, 0.05, 4.1, 3.4);
  // a farm on the second of them
  const [bx, by] = [W * 0.17, H * 0.6];
  blob(g, '#a8392c', [[bx - 34, by], [bx - 34, by - 32], [bx - 22, by - 50], [bx, by - 58], [bx + 22, by - 50], [bx + 34, by - 32], [bx + 34, by]]);
  blob(g, '#f6eeda', [[bx - 11, by], [bx - 11, by - 24], [bx + 11, by - 24], [bx + 11, by]]);
  blob(g, '#cfd6d8', [[bx + 40, by], [bx + 40, by - 62], [bx + 58, by - 62], [bx + 58, by]]);
  round(g, '#9aa7ab', bx + 49, by - 62, 9);
  hill('#4d8a45', 0.7, 0.045, 3.6, 0.2);
  // rows of corn that run up over the hills
  for (let i = -9; i <= 9; i++) stroke(g, i % 2 ? '#e5b63f' : '#6fa351', 7, [[W * 0.5 + i * 92, H], [W * 0.5 + i * 34, H * 0.76]]);
  hill('rgba(47,107,66,0.92)', 0.86, 0.03, 3.1, 1.9);
  blob(g, '#4b4d55', [[0, H], [0, H * 0.905], [W * 0.5, H * 0.87], [W, H * 0.9], [W, H]]);
  for (let i = 0; i < 8; i++) stroke(g, '#f4e7c4', 5, [[W * (0.04 + i * 0.13), H * 0.952], [W * (0.1 + i * 0.13), H * 0.95]]);
  cyclist(g, W * 0.43, H * 0.945, H * 0.082);
  for (const [x, h, lean] of [[0.045, 0.62, 0.1], [0.12, 0.44, -0.12], [0.955, 0.66, -0.1], [0.875, 0.46, 0.1]]) {
    stroke(g, '#3d7a3f', 9, [[W * x, H], [W * x, H * (1 - h * 0.45)]]);
    ear(g, W * x, H * (1 - h * 0.42), H * h * 0.62, lean);
  }
}

function paint(g: Pen) {
  g.save();
  g.beginPath();
  g.rect(...ART.mural);
  g.clip();
  mural(g, ART.mural[2], ART.mural[3]);
  g.restore();
  const [, y, w, h] = ART.name;
  g.fillStyle = GREEN;
  g.fillRect(0, y - 2, w, h + 4);
  g.fillStyle = CORN;
  for (const at of [y + 5, y + h - 9]) g.fillRect(0, at, w, 4);
  write(g, 'HOLLOWBROOK CO-OP', w / 2, y + h / 2 + 2, 62, w * 0.8, 900, CREAM);
  for (const e of [-1, 1]) ear(g, w / 2 + e * w * 0.455, y + h - 14, h - 24, e * 0.18);
  const [bx, by, s] = ART.badge;
  const [mx, my] = [bx + s / 2, by + s / 2];
  g.fillStyle = GREEN;
  g.fillRect(bx, by, s + 2, s);
  round(g, CORN, mx, my, s * 0.47);
  round(g, GREEN, mx, my, s * 0.43);
  round(g, '#f3dfa6', mx, my, s * 0.39);
  ear(g, mx, my + s * 0.3, s * 0.64);
}

/** Have a flat or bent shape show a piece of the sheet, whose sides are at x0 and x1, and its foot and top at y0 and y1. */
function shows(g: THREE.BufferGeometry, [ax, ay, aw, ah]: readonly [number, number, number, number], [x0, x1, y0, y1]: [number, number, number, number]) {
  const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
  for (let i = 0; i < p.count; i++) {
    const [u, v] = [(p.getX(i) - x0) / (x1 - x0), (p.getY(i) - y0) / (y1 - y0)];
    uv.setXY(i, (ax + 0.5 + u * (aw - 1)) / SHEET.w, 1 - (ay + 0.5 + (1 - v) * (ah - 1)) / SHEET.h);
  }
  return g;
}

// ------------------------------------------------------------ what it's built of

/** The wall of something round, its foot at y 0, with a covering's picture on it: `rings` run round it instead of up it. */
function wall(r: number, h: number, rings = false, seg = 28) {
  const g = new THREE.CylinderGeometry(r, r, h, seg, 1, true).translate(0, h / 2, 0);
  const uv = g.getAttribute('uv');
  // it has to come out even where it meets itself
  const about = Math.max(1, Math.round((2 * Math.PI * r) / SPAN_M));
  for (let i = 0; i < uv.count; i++) {
    const [a, y] = [uv.getX(i) * about, (uv.getY(i) * h) / SPAN_M];
    uv.setXY(i, rings ? y : a, rings ? a : y);
  }
  return g;
}
/** a round roof like a flat cone, from `r` out to so near its middle, and the way it's covered */
function lid(r: number, top: number, h: number, seg = 28) {
  const g = new THREE.CylinderGeometry(top, r, h, seg, 1, true).translate(0, h / 2, 0);
  const uv = g.getAttribute('uv');
  const about = Math.max(1, Math.round((2 * Math.PI * r) / SPAN_M));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * about, (uv.getY(i) * Math.hypot(r - top, h)) / SPAN_M);
  return g;
}

/** Rungs between two rails, up something that faces +z. */
function ladder(k: Kit, from: number, to: number) {
  for (const s of [-0.24, 0.24]) k.add(BOX, DARK, { x: s, y: from, sx: 0.06, sy: to - from, sz: 0.06 });
  for (let y = from + 0.4; y < to; y += 0.62) k.add(SLAB, DARK, { y, sx: 0.48, sy: 0.045, sz: 0.045 });
}

const wheels = (k: Kit, r: number, wide: number, half: number, ...xs: number[]) => {
  for (const x of xs)
    for (const e of [-1, 1]) {
      k.add(new THREE.CylinderGeometry(r, r, wide, 14).rotateX(Math.PI / 2), '#26272b', { x, y: r, z: e * half });
      k.add(new THREE.CylinderGeometry(r * 0.52, r * 0.52, wide + 0.05, 10).rotateX(Math.PI / 2), '#c9ced1', { x, y: r, z: e * half });
    }
};

/** A truck for grain, its nose to +x, on y 0: about 9 m long. */
function grainTruck(k: Kit, cab: Col, loaded: boolean) {
  const chrome = '#d3d9dc';
  k.add(BOX, DARK, { x: -0.1, y: 0.72, sx: 8.9, sy: 0.2, sz: 0.85 });
  k.add(BOX, cab, { x: 2.95, y: 0.92, sx: 1.7, sy: 1.95, sz: 2.1 });
  k.add(BOX, shade(cab, 0.86), { x: 2.9, y: 2.87, sx: 1.5, sy: 0.14, sz: 1.95 });
  k.add(SLAB, '#33414b', { x: 3.82, y: 2.28, rz: 0.12, sx: 0.06, sy: 0.82, sz: 1.8 });
  for (const e of [-1, 1]) {
    k.add(SLAB, '#33414b', { x: 3.12, y: 2.25, z: e * 1.06, sx: 0.9, sy: 0.72, sz: 0.03 });
    k.add(CYL8, chrome, { x: 1.96, y: 0.95, z: e * 0.86, sx: 0.16, sy: 2.5, sz: 0.16 });
    k.add(CYL12, chrome, { x: 2.05, y: 0.74, z: e * 1.02, rz: -Math.PI / 2, sx: 0.52, sy: 1.1, sz: 0.52 });
    k.add(SLAB, '#fff3c8', { x: 5.03, y: 1.2, z: e * 0.66, sx: 0.05, sy: 0.2, sz: 0.26 });
    k.add(BOX, cab, { x: 4.3, y: 0.98, z: e * 0.86, sx: 1.25, sy: 0.12, sz: 0.42 });
  }
  k.add(BOX, cab, { x: 4.4, y: 0.88, sx: 1.2, sy: 1.02, sz: 1.36 });
  for (let i = 0; i < 4; i++) k.add(SLAB, chrome, { x: 5.02, y: 1.12 + i * 0.2, sx: 0.05, sy: 0.1, sz: 0.92 });
  k.add(BOX, chrome, { x: 5.02, y: 0.5, sx: 0.16, sy: 0.32, sz: 2.05 });
  // the box, that empties out of its two funnels
  const [mid, long] = [-1.75, 6.3];
  k.add(BOX, '#dfe4e6', { x: mid, y: 1.62, sx: long, sy: 1.36, sz: 2.2 });
  for (let i = 0; i <= 8; i++) for (const e of [-1, 1]) k.add(BOX, '#b4bdc1', { x: mid + (i / 8 - 0.5) * (long - 0.1), y: 1.62, z: e * 1.12, sx: 0.09, sy: 1.36, sz: 0.07 });
  k.add(BOX, shade(cab, 0.9), { x: mid, y: 2.94, sx: long + 0.08, sy: 0.12, sz: 2.32 });
  for (const e of [-1, 1]) k.add(CONE4, '#b4bdc1', { x: mid + e * 1.5, y: 1.66, rx: Math.PI, sx: 2.9, sy: 1.15, sz: 2 });
  if (loaded) k.add(BLOB, CORN, { x: mid, y: 2.94, sx: long * 0.98, sy: 0.95, sz: 2.05 });
  wheels(k, 0.5, 0.36, 0.92, 4.25, 1.75, -3.35, -4.4);
}

/** A pickup, its nose to +x. */
export function pickup(k: Kit, paint: Col) {
  k.add(BOX, paint, { y: 0.48, sx: 4.5, sy: 0.56, sz: 1.85 });
  k.add(BOX, paint, { x: 1.55, y: 1, sx: 1.3, sy: 0.16, sz: 1.75 });
  k.add(BOX, paint, { x: 0.25, y: 1, sx: 1.5, sy: 0.78, sz: 1.7 });
  k.add(SLAB, '#33414b', { x: 1.02, y: 1.42, rz: 0.35, sx: 0.05, sy: 0.66, sz: 1.5 });
  for (const e of [-1, 1]) {
    k.add(SLAB, '#33414b', { x: 0.25, y: 1.45, z: e * 0.86, sx: 1.15, sy: 0.42, sz: 0.03 });
    k.add(BOX, paint, { x: -1.4, y: 1, z: e * 0.87, sx: 1.75, sy: 0.3, sz: 0.1 });
    k.add(SLAB, '#fff3c8', { x: 2.26, y: 0.86, z: e * 0.66, sx: 0.04, sy: 0.18, sz: 0.28 });
  }
  k.add(BOX, paint, { x: -2.2, y: 1, sx: 0.1, sy: 0.3, sz: 1.8 });
  k.add(SLAB, shade(paint, 0.5), { x: -1.35, y: 1.03, sx: 1.6, sy: 0.05, sz: 1.6 });
  k.add(BOX, '#c9ced1', { x: 2.28, y: 0.42, sx: 0.12, sy: 0.24, sz: 1.8 });
  wheels(k, 0.38, 0.28, 0.82, 1.4, -1.4);
}

export interface Elevator {
  /** what's round and of concrete, and what's round and of steel */
  concrete: Kit;
  steel: Kit;
  /** its painted parts, all on one sheet */
  art: THREE.Mesh;
}

/** All of it but the office (landmarks.ts). `k` takes what's flat, and `g` what glows. */
export function elevator({ k, g, ground, base, rand, glow }: Site, dusk: boolean): Elevator {
  const [concrete, steel] = [new Kit(), new Kit()];
  const art: THREE.BufferGeometry[] = [];
  const floor = ground(8, 0);
  const top = floor + SILO.h;
  const foot = Math.min(base(8, SILO.back / 2, 24), floor) - 0.8;

  // ---- the silos, on one slab, and the picture over the front ones
  block(k, '#b9b2a3', ROW.to - ROW.from + 0.9, floor + 0.25 - foot, SILO.r * 2 - SILO.back + 0.9, { x: (ROW.from + ROW.to) / 2, y: foot, z: SILO.back / 2 }, 'plaster');
  for (let i = 0; i < SILO.n; i++) {
    const x = SILO.x + i * SILO.r * 2;
    for (const z of [0, SILO.back]) {
      concrete.push(x, floor, z);
      concrete.add(wall(SILO.r, SILO.h), CONCRETE);
      concrete.pop();
    }
    const { low, high } = MURAL;
    const bent = new THREE.CylinderGeometry(SILO.r + 0.03, SILO.r + 0.03, high - low, 14, 1, true, -Math.PI / 2, Math.PI).translate(x, floor + (low + high) / 2, 0);
    art.push(shows(bent, ART.mural, [ROW.from, ROW.to, floor + low, floor + high]));
  }
  // what fills the middle of each four, and their flat top
  k.add(BOX, shade(CONCRETE, 0.8), { x: (ROW.from + ROW.to) / 2, y: floor, z: SILO.back / 2, sx: (SILO.n - 1) * SILO.r * 2, sy: SILO.h - 0.1, sz: 2.6 });
  const long = ROW.to - ROW.from;
  const mid = (ROW.from + ROW.to) / 2;
  block(k, shade(CONCRETE, 0.94), long + 0.3, 0.42, SILO.r * 2 - SILO.back + 0.3, { x: mid, y: top - 0.04, z: SILO.back / 2 }, 'plaster');

  // ---- the gallery over them, with the name along it
  const deck = top + 0.36;
  k.push(mid - 0.2, deck, GALLERY.z);
  block(k, '#eef0ec', long - 1, GALLERY.h, GALLERY.d, {}, 'metal');
  gable(k, ROOF, { w: long - 0.8, d: GALLERY.d, h: 0.95, y: GALLERY.h, over: 0.3, eaves: 0.4, wall: '#eef0ec' });
  k.pop();
  const sign = new THREE.PlaneGeometry(long - 1.6, 2.3).translate(mid - 0.2, deck + 1.55, GALLERY.z + GALLERY.d / 2 + 0.05);
  art.push(shows(sign, ART.name, [mid - 0.2 - long / 2 + 0.8, mid - 0.2 + long / 2 - 0.8, deck + 0.4, deck + 2.7]));
  // a rail along the edge of the roof
  for (const z of [SILO.r - 0.1, SILO.back - SILO.r + 0.1]) {
    k.add(SLAB, DARK, { x: mid, y: deck + 1, z, sx: long, sy: 0.06, sz: 0.06 });
    for (let i = 0; i <= 10; i++) k.add(BOX, DARK, { x: ROW.from + 0.1 + ((long - 0.2) * i) / 10, y: deck, z, sx: 0.06, sy: 1, sz: 0.06 });
  }

  // ---- the tower
  const { x, z, w, h } = TOWER;
  block(k, CONCRETE, w, floor + h - foot, w, { x, y: foot, z }, 'plaster');
  for (const y of [9.4, 20.3]) block(k, shade(CONCRETE, 0.92), w + 0.16, 0.3, w + 0.16, { x, y: floor + y, z }, 'plaster');
  k.push(x, floor + h, z);
  gable(k, ROOF, { w: w + 0.2, d: w, h: 1.5, y: 0, over: 0.35, eaves: 0.45, wall: CONCRETE });
  k.pop();
  const pane = { window: glow, trim: '#f4efe2' };
  for (const ry of [0, -Math.PI / 2]) {
    const out = w / 2 + 0.02;
    for (const e of [-1, 1]) for (const y of ry ? [3.2, 6.6, 23] : [12, 23]) onWall(k, g, x + Math.sin(ry) * out + Math.cos(ry) * e * 1.7, floor + y, z + Math.cos(ry) * out - Math.sin(ry) * e * 1.7, ry, () => farPane(k, g, 0.95, 1.35, pane));
  }
  // its badge, toward who comes up the road, and toward the road
  for (const [ry, y] of [[-Math.PI / 2, 15], [0, 16.6]]) {
    const s = ry ? 5 : 3.6;
    const badge = shows(new THREE.PlaneGeometry(s, s), ART.badge, [-s / 2, s / 2, -s / 2, s / 2]).rotateY(ry);
    art.push(badge.translate(x + Math.sin(ry) * (w / 2 + 0.05), floor + y, z + Math.cos(ry) * (w / 2 + 0.05)));
  }
  k.push(x + 2.2, floor, z + w / 2 + 0.16);
  ladder(k, 0.6, h - 0.4);
  k.pop();
  k.add(CYL8, DARK, { x, y: floor + h + 1.5, z, sx: 0.09, sy: 2.6, sz: 0.09 });
  g.add(BLOB, dusk ? '#ff3b30' : '#b8463c', { x, y: floor + h + 4.2, z, sx: 0.42, sy: 0.5, sz: 0.42 });

  // ---- the bins, and the pipes that lead down to them from the tower
  const spout = V(x - w / 2 - 0.75, floor + h - 2.6, z);
  k.add(SLAB, DARK, { x: spout.x + 0.35, y: spout.y + 0.95, z, sx: 0.9, sy: 0.12, sz: 1.5 });
  k.add(cyl(10), '#9aa5aa', { x: spout.x, y: spout.y - 0.5, z, sx: 1.05, sy: 1.5, sz: 1.05 });
  for (const b of BINS) {
    const y = base(b.x, b.z, b.r * 2);
    k.add(cyl(24), '#b9b2a3', { x: b.x, y: y - 0.6, z: b.z, sx: b.r * 2 + 0.7, sy: 1.1, sz: b.r * 2 + 0.7 });
    steel.push(b.x, y + 0.45, b.z);
    steel.add(wall(b.r, b.h, true), STEEL);
    steel.add(lid(b.r + 0.22, 0.45, b.r * 0.56), shade(STEEL, 1.06), { y: b.h - 0.08 });
    steel.pop();
    k.push(b.x, y + 0.45, b.z);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      k.add(BOX, '#97a2a7', { x: Math.sin(a) * (b.r + 0.03), z: Math.cos(a) * (b.r + 0.03), ry: a, sx: 0.12, sy: b.h, sz: 0.09 });
    }
    k.add(cyl(12), '#97a2a7', { y: b.h + b.r * 0.56 - 0.16, sx: 1, sy: 0.42, sz: 1 });
    k.add(BOX, '#8b969b', { x: b.r * 0.62, y: 0.2, z: b.r * 0.79, ry: 0.66, sx: 1, sy: 2, sz: 0.12 });
    k.push(Math.sin(-0.35) * (b.r + 0.12), 0, Math.cos(-0.35) * (b.r + 0.12), -0.35);
    ladder(k, 0.9, b.h);
    k.pop();
    k.pop();
    k.tube(CYL8, '#a9b3b7', spout.clone().add(V(-0.1, -0.3, (b.z - z) * 0.05)), V(b.x, y + b.h + b.r * 0.56 + 0.5, b.z), 0.36);
  }

  // ---- the shed, open at both ends, with a truck that comes out of it
  const s = base(SHED.x, SHED.z, SHED.d);
  k.push(SHED.x, s, SHED.z);
  for (const e of [-1, 1]) {
    block(k, '#eef0ec', SHED.w, SHED.h + 0.7, 0.22, { y: -0.7, z: e * (SHED.d / 2 - 0.11) }, 'metal');
    k.add(BOX, GREEN, { y: -0.7, z: e * (SHED.d / 2 + 0.02), sx: SHED.w + 0.06, sy: 1.5, sz: 0.06 });
    // over the way in
    k.add(BOX, GREEN, { x: e * (SHED.w / 2 + 0.01), y: SHED.h - 0.85, sx: 0.16, sy: 0.85, sz: SHED.d });
    for (const f of [-1, 1]) k.add(BOX, GREEN, { x: e * (SHED.w / 2 + 0.01), y: -0.7, z: f * (SHED.d / 2 - 0.2), sx: 0.16, sy: SHED.h, sz: 0.42 });
  }
  gable(k, ROOF, { w: SHED.w, d: SHED.d, h: 1.5, y: SHED.h, over: 0.35, eaves: 0.4, wall: '#eef0ec' });
  k.add(SLAB, '#6f6a62', { y: 0.05, sx: SHED.w, sy: 0.1, sz: SHED.d - 0.4 });
  if (dusk) g.add(SLAB, glow, { y: SHED.h - 0.3, sx: 6, sy: 0.08, sz: 0.3 });
  k.push(-6.3, 0.02, 0, Math.PI);
  grainTruck(k, '#c23a2a', false);
  k.pop();
  k.pop();
  // the next in line, with a full load
  k.push(2.4, ground(2.4, 9.6), 9.6, Math.PI - 0.06);
  grainTruck(k, '#2c6fa8', true);
  k.pop();
  k.push(18.6, ground(18.6, 11.4), 11.4, -2.2);
  pickup(k, '#e0a32e');
  k.pop();

  // ---- the heap of corn, and what carries it up there
  const { r } = HEAP;
  const hy = ground(HEAP.x, HEAP.z);
  const luck = rng(Math.round(rand() * 1e6));
  const heap = new THREE.CylinderGeometry(0.12, 1, 1, 26, 5).translate(0, 0.5, 0);
  const p = heap.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [px, py, pz] = [p.getX(i), p.getY(i), p.getZ(i)];
    const out = Math.hypot(px, pz);
    if (py < 0.01 || out < 0.01) continue;
    // it runs out flat at its foot, and is round on top
    const much = 1 + 0.03 * Math.sin(Math.atan2(px, pz) * 5 + py * 7);
    p.setXYZ(i, px * much, py ** 1.18, pz * much);
  }
  k.add(heap, () => shade(CORN, 0.9 + luck() * 0.2), { x: HEAP.x, y: hy - 0.12, z: HEAP.z, sx: r, sy: HEAP.h, sz: r });
  const [low, high] = [V(-4.9, ground(-4.9, 15.4) + 0.5, 15.4), V(HEAP.x + 0.9, hy + HEAP.h + 1.7, HEAP.z + 0.3)];
  k.tube(CYL8, GREEN, low, high, 0.34);
  k.add(cyl(8, 0.5), CORN, { x: high.x - 0.12, y: hy + HEAP.h - 0.3, z: high.z, sx: 0.2, sy: 1.9, sz: 0.2 });
  k.add(cyl(6, 0.75), shade(GREEN, 0.8), { x: low.x, y: low.y - 0.6, z: low.z, sx: 1.3, sy: 0.75, sz: 1.3 });
  const half = low.clone().lerp(high, 0.52);
  const wide = V(low.z - high.z, 0, high.x - low.x).normalize().multiplyScalar(0.95);
  for (const e of [-1, 1]) {
    const at = half.clone().addScaledVector(wide, e);
    k.tube(BOX, DARK, half, V(at.x, ground(at.x, at.z) + 0.38, at.z), 0.1);
    k.push(at.x, ground(at.x, at.z), at.z, Math.atan2(low.x - high.x, low.z - high.z));
    k.add(new THREE.CylinderGeometry(0.38, 0.38, 0.2, 12).rotateZ(Math.PI / 2), '#26272b', { y: 0.38 });
    k.pop();
  }

  const map = picture(SHEET.w, SHEET.h, paint);
  const sheet = new Kit();
  for (const one of art) sheet.add(one, '#ffffff');
  const mesh = sheet.build(new THREE.MeshLambertMaterial({ map, vertexColors: true, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: dusk ? 0.32 : 0.22 }))!;
  mesh.castShadow = false;
  return { concrete, steel, art: mesh };
}

/** where it's worn bare: from the track to the shed, the office and the heap */
export const YARD_WORN = {
  rounds: [
    [YARD.x, YARD.z - 5, 4.6],
    [-6.5, 10, 4],
    [13, 14.6, 3.2],
  ],
  ways: [
    [YARD.x, YARD.z + 1, YARD.x, YARD.z - 5, 2.2],
    [YARD.x, YARD.z - 5, -6.5, 10, 3],
    [7.5, 9.6, -14, 5.2, 2.6],
    [-14, 5.2, -20.5, 5.4, 2.2],
    [YARD.x, YARD.z - 5, 13, 14.6, 2],
  ],
} as const;
