/** A water park next to the hotels on the south shore: a tower with three slides into a pool, a splash pool for the children, and sunbeds under palms. */
import * as THREE from 'three/webgpu';
import { streetLamp } from '../camp';
import { parkedBike } from '../parkedBike';
import type { Person } from '../folk';
import { forBeach } from '../holidayClothes';
import { BLOB, BOX, CONE8, cyl, CYL12, CYL8, DOME, Kit, pick, rng, SLAB, type Col } from '../kit';
import type { Placed } from '../landmarkPlan';
import { awning, onWall, pane } from '../openings';
import { skirt } from '../roofs';
import type { Stage } from '../stage';
import { waterMaterial, waterSurface } from '../water';
import { block, face, fitted } from '../walls';
import { board, BRIGHT, deck, lounger, palm, panels, sidewalk } from './beach';
import { HOTELS_HALF_M, PARK, PARK_GATE, PARKSIDE_TO } from './land';
import { planter } from './town';

/** the paving, and how high it stands on the ground (m); the front (+z) is toward the road */
const { wide: WIDE_M, deep: DEEP_M } = PARK;
const TOP = 0.35;
/** the pool: its edge, and the water in it */
export const POOL = { x0: -15, x1: 7, z0: 0, z1: 11 };
const RIM = 0.45;
const WATER_Y = TOP + 0.3;
/** the tower's middle, half its width, and its two platforms */
const TOWER = { x: -4, z: -9, half: 2.5, low: 7.5, high: 12.5 };
/** the splash pool */
const SPLASH = { x: 14.5, z: 8, r: 4.6 };
/** the spiral goes round this post */
const POST = { x: 10, z: -5, r: 4 };
const STEEL = '#e9eef0';
const WHITE = '#f8f5ec';
/** the gate in the fence along the front: its middle, and half as wide as it is */
export const GATE = { x: PARK_GATE - PARK.along, half: 4.4 };
/** the fence stands this far in from the edge of the paving, and has a post about every so often */
const FENCE = { in: 0.15, high: 1.05, every: 2.2 };
/** the sidewalk's edge, as far out from the road and as far in front of the middle of the park, and half the width of the way from there to the gate */
const SIDEWALK_M = 11;
const SIDEWALK_Z = PARK.out - SIDEWALK_M;
const WAY_HALF_M = 3.2;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface Slide {
  /** along the bottom of it, from the platform into the water */
  path: THREE.Vector3[];
  color: Col;
  r: number;
}

const spiral = () => {
  const [from, to] = [-Math.PI / 2, Math.PI * 4.5];
  const n = 26;
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return V(POST.x + Math.cos(a) * POST.r, 11.5 - (9.4 * i) / n, POST.z + Math.sin(a) * POST.r);
  });
};
const lane = (x: number): THREE.Vector3[] => ([[-6.6, 7.6], [-5.2, 6.5], [-3.6, 4.9], [-2.2, 4.4], [-0.6, 3], [0.8, 1.7], [2.4, 1], [4, 0.8]] as const).map(([z, y]) => V(x, y, z));
export const SLIDES: Slide[] = [
  { color: '#e8483f', r: 0.95, path: [V(-1.7, 12.6, -9), V(2.6, 12.3, -9), V(6.6, 11.9, -9), ...spiral(), V(7.6, 1.6, -0.5), V(5.4, 1, 1), V(3.4, 0.75, 2.6)] },
  { color: '#2f7fd0', r: 0.95, path: [V(-6.3, 12.6, -9), V(-10, 11.8, -9.2), V(-15, 10.4, -7.6), V(-18.6, 9, -3.6), V(-19, 7.5, 1.2), V(-17.6, 5.7, 5.8), V(-14.4, 3.6, 8.2), V(-11, 1.6, 8.4), V(-8.4, 0.8, 7.8)] },
  ...['#f2b632', '#2fb0a8', '#f08a3c'].map((color, i) => ({ color, r: 0.68, path: lane(TOWER.x - 1.5 + i * 1.5) })),
];
const curveOf = ({ path }: Slide) => new THREE.CatmullRomCurve3(path, false, 'centripetal');

/** faces between rows of points, each row as long as the next */
function strip(rows: THREE.Vector3[][]) {
  const pos: number[] = [];
  for (let i = 0; i + 1 < rows.length; i++)
    for (let j = 0; j + 1 < rows[i].length; j++) for (const p of [rows[i][j], rows[i + 1][j], rows[i][j + 1], rows[i][j + 1], rows[i + 1][j], rows[i + 1][j + 1]]) pos.push(p.x, p.y, p.z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** An open half pipe with a pale lip, and water running down it. */
function chute(k: Kit, slide: Slide, low: boolean) {
  const curve = curveOf(slide);
  const n = Math.max(8, Math.round(curve.getLength() / (low ? 1.6 : 0.8)));
  const sides = low ? 6 : 9;
  const [shell, left, right, wet]: THREE.Vector3[][][] = [[], [], [], []];
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n);
    const along = curve.getTangentAt(i / n);
    const out = V(-along.z, 0, along.x).normalize();
    const up = new THREE.Vector3().crossVectors(along, out).negate();
    if (up.y < 0) up.negate();
    const at = (a: number, r = slide.r) => p.clone().addScaledVector(up, slide.r - Math.cos(a) * r).addScaledVector(out, Math.sin(a) * r);
    const most = 1.75;
    shell.push(Array.from({ length: sides + 1 }, (_, j) => at(-most + (2 * most * j) / sides)));
    left.push([at(-most), at(-most, slide.r + 0.16)]);
    right.push([at(most), at(most, slide.r + 0.16)]);
    wet.push([-0.5, 0, 0.5].map((a) => at(a, slide.r - 0.05)));
  }
  k.add(strip(shell), slide.color);
  for (const lip of [left, right]) k.add(strip(lip), WHITE);
  k.add(strip(wet), '#c9ecf3');
}

function slides(k: Kit, low: boolean) {
  SLIDES.forEach((slide, i) => {
    chute(k, slide, low);
    const curve = curveOf(slide);
    const long = curve.getLength();
    // where it comes down: foam
    const end = curve.getPointAt(1);
    for (let j = 0; j < 9; j++) k.add(BLOB, '#f4fbfc', { x: end.x + Math.cos(j * 2.4) * (0.3 + j * 0.1), y: WATER_Y - 0.02, z: end.z + Math.sin(j * 2.4) * (0.3 + j * 0.1), sx: 0.7, sy: 0.3, sz: 0.7 });
    if (i > 1) return;
    for (let s = 5; s < long - 5; s += i ? 4.6 : 3.1) {
      const p = curve.getPointAt(s / long);
      const round = !i && Math.hypot(p.x - POST.x, p.z - POST.z) < POST.r + 0.4 && s > 9;
      if (round) k.tube(CYL8, STEEL, V(POST.x, p.y - 0.5, POST.z), V(p.x, p.y - 0.02, p.z), 0.16);
      else k.add(CYL8, STEEL, { x: p.x, y: 0, z: p.z, sx: 0.28, sy: p.y - 0.02, sz: 0.28 });
    }
  });
  k.add(CYL12, STEEL, { x: POST.x, z: POST.z, sx: 0.6, sy: 12.6, sz: 0.6 });
  k.add(CONE8, '#f2b632', { x: POST.x, y: 12.6, z: POST.z, sx: 1.1, sy: 0.9, sz: 1.1 });
  // the lanes come down side by side on two frames
  for (const [z, y] of [[-3.6, 4.8], [-0.6, 2.9]]) {
    k.add(BOX, STEEL, { x: TOWER.x, y: y - 0.25, z, sx: 4.6, sy: 0.18, sz: 0.18 });
    for (const x of [-2.2, 2.2]) k.add(CYL8, STEEL, { x: TOWER.x + x, z, sx: 0.24, sy: y - 0.1, sz: 0.24 });
  }
}

/** a railing from a to b, both on the floor */
function rail(k: Kit, a: THREE.Vector3, b: THREE.Vector3) {
  const n = Math.max(1, Math.round(a.distanceTo(b) / 1.1));
  for (let i = 0; i <= n; i++) k.add(BOX, WHITE, { ...a.clone().lerp(b, i / n), sx: 0.08, sy: 1.1, sz: 0.08 });
  for (const h of [0.55, 1.1]) k.tube(BOX, WHITE, V(a.x, a.y + h, a.z), V(b.x, b.y + h, b.z), 0.08);
}

function tower(k: Kit, g: Kit, dusk: boolean) {
  const { x, z, half, low, high } = TOWER;
  const floor = (cx: number, cz: number, w: number, d: number, y: number) => {
    face(k, { of: 'planks', color: '#c79f6d' }, fitted(new THREE.BoxGeometry(w, 0.22, d)), { x: cx, y: y - 0.11, z: cz });
    k.add(BOX, WHITE, { x: cx, y: y - 0.42, z: cz, sx: w + 0.12, sy: 0.24, sz: d + 0.12 });
  };
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.add(BOX, '#2f7fd0', { x: x + a * half, z: z + b * half, sx: 0.42, sy: 16, sz: 0.42 });
  // crossed braces up its sides
  for (const [y0, y1] of [[TOP, low - 0.5], [low + 1.4, high - 0.5]])
    for (const a of [-1, 1]) for (const e of [-1, 1]) k.tube(CYL8, STEEL, V(x + a * half, y0, z - e * half), V(x + a * half, y1, z + e * half), 0.14);
  floor(x, z, 5.4, 5.4, low);
  floor(x, z, 5.4, 5.4, high);
  // stairs up the back: along to the low platform, and back to the high one
  floor(x - 0.6, z - 4.4, 4.6, 3.4, low);
  floor(-0.4, z - 3.2, 2.6, 6.2, high);
  for (const [xa, ya, xb, yb, sz] of [[6.2, TOP, -2.4, low, z - 3.6], [-5.8, low, -1.7, high, z - 5.3]]) {
    const n = Math.round((yb - ya) / 0.32);
    for (let i = 1; i <= n; i++) k.add(BOX, '#d9b98a', { x: xa + ((xb - xa) * (i - 0.5)) / n, y: ya + ((yb - ya) * i) / n - 0.1, z: sz, sx: Math.abs(xb - xa) / n + 0.12, sy: 0.1, sz: 1.5 });
    for (const e of [-0.78, 0.78]) {
      k.tube(BOX, '#2f7fd0', V(xa, ya, sz + e), V(xb, yb - 0.1, sz + e), 0.22);
      rail(k, V(xa, ya, sz + e), V(xb, yb, sz + e));
    }
  }
  for (const px of [-1.5, 0.7]) k.add(CYL8, STEEL, { x: px, z: z - 6, sx: 0.26, sy: high - 0.4, sz: 0.26 });
  for (const px of [-6.7, -2.6]) k.add(CYL8, STEEL, { x: px, z: z - 5.9, sx: 0.26, sy: low - 0.4, sz: 0.26 });
  // railings where nothing leads off
  const [l, r, f, b] = [x - half, x + half, z + half, z - half];
  rail(k, V(l, high, f), V(r, high, f));
  for (const side of [l, r]) for (const [from, to] of [[f, z + 1.2], [z - 1.2, b]]) rail(k, V(side, high, from), V(side, high, to));
  for (const side of [l, r]) rail(k, V(side, low, f), V(side, low, b));
  // a striped canvas top with lights round it
  k.cover('canvas', CONE8, panels('#e8483f', true), { x, y: 15.8, z, sx: 8.4, sy: 3, sz: 8.4 });
  k.add(cyl(8), '#e8483f', { x, y: 15.5, z, sx: 8.3, sy: 0.36, sz: 8.3 });
  k.add(CYL8, STEEL, { x, y: 18.6, z, sx: 0.14, sy: 2.2, sz: 0.14 });
  k.add(SLAB, '#f2b632', { x: x + 0.85, y: 20.3, z, sx: 1.6, sy: 0.9, sz: 0.05 });
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    g.add(BLOB, dusk ? '#ffe2a0' : '#fff6dc', { x: x + Math.sin(a) * 4.1, y: 15.4, z: z + Math.cos(a) * 4.1, sx: 0.26, sy: 0.26, sz: 0.26 });
  }
}

/** the paving, the pool's edge with its ladders, and the splash pool with its toadstool */
function pools(k: Kit) {
  const paving = { of: 'flags', color: '#e2d6bd' } as const;
  face(k, paving, fitted(new THREE.PlaneGeometry(WIDE_M, DEEP_M).rotateX(-Math.PI / 2)), { y: TOP });
  block(k, '#c9bfac', WIDE_M, 4, DEEP_M, { y: TOP - 4.02 });
  for (const e of [-1, 1]) {
    k.add(BOX, WHITE, { x: e * (WIDE_M / 2 - 0.15), y: TOP - 0.2, sx: 0.4, sy: 0.3, sz: DEEP_M });
  }
  // the edge at the back, and at the front on either side of the gate
  const [side, front] = [WIDE_M / 2 + 0.05, DEEP_M / 2 - 0.15];
  for (const [a, b, z] of [[-side, side, -front], [-side, GATE.x - GATE.half, front], [GATE.x + GATE.half, side, front]]) k.add(BOX, WHITE, { x: (a + b) / 2, y: TOP - 0.2, z, sx: b - a, sy: 0.3, sz: 0.4 });
  const { x0, x1, z0, z1 } = POOL;
  const [cx, cz, w, d] = [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0];
  k.add(BOX, '#7fd3e0', { x: cx, y: TOP, z: cz, sx: w, sy: 0.05, sz: d });
  for (const e of [-1, 1]) {
    for (const [y, h, wide, c] of [[TOP, RIM - 0.12, 0.6, '#5fb6d6'], [TOP + RIM - 0.12, 0.12, 0.8, WHITE]] as const) {
      k.add(BOX, c, { x: cx, y, z: cz + (e * d) / 2, sx: w + wide, sy: h, sz: wide });
      k.add(BOX, c, { x: cx + (e * w) / 2, y, z: cz, sx: wide, sy: h, sz: d });
    }
    // steps in and out
    for (const s of [-0.35, 0.35]) k.add(HOOP, STEEL, { x: cx + 7 * e + s, y: TOP + 0.2, z: z1 + 0.1, ry: Math.PI / 2, sx: 1.1, sy: 1.5, sz: 1 });
  }
  const { x, z, r } = SPLASH;
  k.add(cyl(24), WHITE, { x, y: TOP, z, sx: r * 2 + 0.9, sy: 0.24, sz: r * 2 + 0.9 });
  k.add(cyl(24), '#8fdbe6', { x, y: TOP + 0.02, z, sx: r * 2, sy: 0.24, sz: r * 2 });
  // water runs off the edge of its cap all round
  k.add(cyl(10, 0.36), WHITE, { x, y: TOP, z, sx: 0.9, sy: 3, sz: 0.9 });
  k.add(DOME, '#e8483f', { x, y: TOP + 2.8, z, sx: 4.6, sy: 2.4, sz: 4.6 });
  k.add(cyl(16), WHITE, { x, y: TOP + 2.7, z, sx: 4.5, sy: 0.14, sz: 4.5 });
  for (let i = 0; i < 11; i++) {
    const [a, up] = [i * 2.4, i < 6 ? 0.45 : 0.95];
    k.add(BLOB, WHITE, { x: x + Math.cos(a) * 2.3 * Math.cos(up), y: TOP + 2.8 + 1.2 * Math.sin(up), z: z + Math.sin(a) * 2.3 * Math.cos(up), sx: 0.6, sy: 0.4, sz: 0.6 });
  }
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    k.add(BOX, i % 2 ? '#d8f1f6' : '#eefafc', { x: x + Math.cos(a) * 2.2, y: TOP + 0.2, z: z + Math.sin(a) * 2.2, ry: -a, sx: 0.05, sy: 2.55, sz: 0.24 });
  }
}

/** White posts and rails all round, but for the gate. */
function fence(k: Kit) {
  const [x, z] = [WIDE_M / 2 - FENCE.in, DEEP_M / 2 - FENCE.in];
  const run = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.round(Math.hypot(bx - ax, bz - az) / FENCE.every);
    for (let i = 0; i < n; i++) k.add(BOX, WHITE, { x: ax + ((bx - ax) * i) / n, y: TOP, z: az + ((bz - az) * i) / n, sx: 0.13, sy: FENCE.high, sz: 0.13 });
    for (const up of [0.45, 0.92]) k.tube(BOX, WHITE, V(ax, TOP + up, az), V(bx, TOP + up, bz), 0.08);
  };
  run(GATE.x - GATE.half, z, -x, z);
  run(-x, z, -x, -z);
  run(-x, -z, x, -z);
  run(x, -z, x, z);
  run(x, z, GATE.x + GATE.half, z);
}

/** The sidewalk from the hotels, along a lawn, and the way from there to the gate. */
function approach(stage: Stage, k: Kit, g: Kit, rand: () => number) {
  deck(stage, HOTELS_HALF_M, PARKSIDE_TO, sidewalk(SIDEWALK_M));
  const front = DEEP_M / 2;
  block(k, '#d3c8b2', WAY_HALF_M * 2, 1, SIDEWALK_Z - front, { x: GATE.x, y: TOP - 1, z: (SIDEWALK_Z + front) / 2 }, 'flags');
  const lawn = (x: number, z: number) => {
    const at = k.point(x, 0, z);
    return { x, y: stage.o.ground(at.x, at.z) - at.y, z };
  };
  for (const e of [-1, 1]) {
    for (const z of [front + 1.8, SIDEWALK_Z - 1.6]) planter(k, rng(Math.round(500 + z * 7 + e)), GATE.x + e * (WAY_HALF_M + 1.3), lawn(GATE.x + e * (WAY_HALF_M + 1.3), z).y, z);
    const { x, y, z } = lawn(GATE.x + e * (WAY_HALF_M + 0.5), (SIDEWALK_Z + front) / 2);
    streetLamp(k, g, x, y, z, stage.o.dusk);
  }
  // flowers by the sidewalk, and palms where they don't stand before the slides as you come up to them
  for (const x of [-50, -36, -22, -8]) planter(k, rng(600 - x), x, lawn(x, 25.5).y, 25.5);
  for (const [x, z] of [[-53, -12], [-43, -15], [-33, -11], [20.4, 22.6]]) palm(k, rand, lawn(x, z), 6.5 + rand() * 2.5);
  for (const [i, color] of ['#2f7fd0', '#e8483f', '#f2b632', '#2fb0a8'].entries()) {
    const { x, y, z } = lawn(3.6 + i * 1.1, front + 2.4);
    parkedBike(k, x, y, z, Math.PI / 2 + 0.12, color);
  }
}
const HOOP = new THREE.TorusGeometry(0.5, 0.04, 5, 10, Math.PI);

/** ices and drinks from a hatch under an awning */
function snacks(k: Kit, g: Kit, dusk: boolean) {
  k.push(-16.5, TOP, -13);
  g.push(-16.5, TOP, -13);
  block(k, '#f2c9c4', 7, 3, 3.6, {}, 'planks');
  for (const x of [-3.5, 3.5]) for (const z of [-1.8, 1.8]) k.add(BOX, WHITE, { x, z, sx: 0.24, sy: 3, sz: 0.24 });
  skirt(k, { of: 'shake', color: '#c9bda6' }, { w: 7.8, d: 4.4, h: 1.5, inset: 1.5, y: 3 });
  g.add(BOX, dusk ? '#ffd98a' : '#4a6478', { y: 1.15, z: 1.8, sx: 4, sy: 1.3, sz: 0.06 });
  k.add(BOX, '#d9b98a', { y: 1, z: 2.05, sx: 4.4, sy: 0.12, sz: 0.6 });
  k.push(0, 2.75, 1.82);
  awning(k, 5, 1.5, ['#2fb0a8', WHITE]);
  k.pop();
  for (const e of [-1, 1]) onWall(k, g, e * 3.51, 1.7, 0, (e * Math.PI) / 2, () => pane(k, g, 1, 1.1, { window: dusk ? '#ffd98a' : '#4a6478', trim: WHITE }));
  k.pop();
  g.pop();
}

export function buildWaterPark(stage: Stage, at: Placed) {
  const { dusk, low } = stage.o;
  const rand = rng(at.seed);
  const k = new Kit();
  const g = new Kit();
  for (const kit of [k, g]) kit.push(at.x, at.y, at.z, at.rot);
  pools(k);
  tower(k, g, dusk);
  slides(k, low);
  snacks(k, g, dusk);
  fence(k);
  for (const [x, z] of [[-20.6, 13], [20.6, 14.8], [20.4, -2], [-20.8, -8], [9.6, 14.6], [20, -14.6], [-9.4, -15.4]]) palm(k, rand, { x, y: TOP, z }, 7 + rand() * 3);
  for (const [x, z] of [[-17.5, 15.8], [2.5, 15.8], [18.8, 2.4], [8.6, -14.5]]) streetLamp(k, g, x, TOP, z, dusk);
  approach(stage, k, g, rng(at.seed + 2));
  // sunbeds along the front, by twos under their sunshades
  const people: Person[] = [];
  const p = (x: number, y: number, z: number) => k.point(x, y, z);
  for (let i = 0; i < 6; i++) {
    const x = -15 + i * 4.1;
    const color = BRIGHT[i % BRIGHT.length];
    k.add(CYL8, '#f3ecdd', { x, y: TOP, z: 14, sx: 0.09, sy: 2.5, sz: 0.09 });
    k.cover('canvas', CONE8, panels(color, i % 2 === 0), { x, y: TOP + 2.1, z: 14, sx: 3.2, sy: 0.75, sz: 3.2 });
    for (const e of [-1, 1]) {
      k.push(x + e * 1.05, TOP, 14.3, Math.PI);
      lounger(k, color);
      k.pop();
      if (rand() < 0.7) people.push({ ...p(x + e * 1.05, TOP + 0.36, 14.9), ry: at.rot + Math.PI, pose: rand() < 0.6 ? 'lie' : 'sit' });
    }
  }
  stage.put(k.build(stage.solid));
  stage.putLights(g.build(stage.glow));

  // the pool, too deep for the sand on other beds to show
  const { x0, x1, z0, z1 } = POOL;
  const corners = [[x0, z0], [x0, z1], [x1, z1], [x1, z0]].map(([x, z]) => p(x, WATER_Y, z));
  const water = waterSurface({ pos: corners.flatMap((v) => [v.x, v.y, v.z]), idx: [0, 1, 2, 0, 2, 3], deep: () => 9 }, waterMaterial({ dusk, clock: stage.clock, color: dusk ? '#3f9fc0' : '#35b6d6', open: false }), !low);
  stage.group.add(water);

  // on the slides, in the water, waiting their turn, and walking about
  for (const [i, slide] of SLIDES.entries()) {
    const curve = curveOf(slide);
    const path = curve.getSpacedPoints(40).map((v) => p(v.x, v.y + 0.1, v.z));
    const secs = curve.getLength() / 5.5;
    for (let n = 0; n < (i ? 1 : 2); n++) people.push({ ...path[0], ry: 0, pose: 'sit', slide: { path, secs, every: secs + 3 } });
  }
  for (let i = 0; i < 9; i++) people.push({ ...p(x0 + 1.4 + rand() * (x1 - x0 - 3), WATER_Y, z0 + 5.5 + rand() * 4.6), ry: rand() * 6.3, pose: 'swim', size: rand() < 0.5 ? 0.7 : 1 });
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + rand() * 0.4;
    people.push({ ...p(SPLASH.x + Math.cos(a) * 3.3, TOP + 0.24, SPLASH.z + Math.sin(a) * 3.3), ry: at.rot + rand() * 6.3, does: 'jump', size: 0.6 + rand() * 0.15 });
  }
  for (const [x, y, z] of [[-3, TOWER.high, -10.4], [-5.2, TOWER.high, -7.4], [-0.2, TOWER.high, -12.6], [-4.8, TOWER.low, -10], [-18, TOP, -9.6], [-15.6, TOP, -9.4]]) people.push({ ...p(x, y, z), ry: at.rot + rand() * 0.8, does: 'cheer', size: pick(rand, [0.7, 1]) });
  people.push({ ...p(-19, TOP, 12.4), ry: 0, to: p(8, TOP, 12.4) }, { ...p(19.5, TOP, -8), ry: 0, to: p(18.8, TOP, 1) });
  // to and from the gate, and along the sidewalk
  const passing: Person[] = [];
  for (const [x, z, tx, tz] of [[GATE.x - 1.5, SIDEWALK_Z - 0.5, GATE.x - 1.7, 14.2], [GATE.x + 1.6, 14.4, GATE.x + 1.4, SIDEWALK_Z], [GATE.x + 0.2, 23, GATE.x + 0.1, 14.6], [-50, 30.4, -4, 30.4], [16, 29.4, -40, 29.4], [-30, 31.2, 12, 31.2]]) passing.push({ ...p(x, TOP, z), ry: 0, to: p(tx, TOP, tz), speed: 0.9 + rand() * 0.4, size: pick(rand, [0.7, 1, 1]) });
  stage.people([...forBeach(people, at.seed + 3), ...forBeach(passing, at.seed + 4, true)], at.seed + 1);

  const sign = p(GATE.x, 0, DEEP_M / 2 - 0.4);
  const posts = new Kit();
  posts.push(sign.x, sign.y, sign.z, at.rot);
  for (const x of [-GATE.half, GATE.half]) posts.add(CYL12, '#2f7fd0', { x, y: TOP, sx: 0.36, sy: 5.6, sz: 0.36 });
  posts.add(BOX, '#f2b632', { y: TOP + 3.35, z: -0.12, sx: 9.1, sy: 2.3, sz: 0.16 });
  for (const x of [-GATE.half, GATE.half]) posts.add(BLOB, '#f2b632', { x, y: TOP + 5.8, sx: 0.7, sy: 0.7, sz: 0.7 });
  const front = posts.point(0, TOP + 4.5, 0.02);
  stage.put(posts.build(stage.solid));
  board(stage, 'SILVERMERE SPLASH', '#1f78c8', '#ffffff', 8.6, front, at.rot);
}
