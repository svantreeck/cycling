/**
 * What the gates over the road are built of: turned stone and gold for the start line, timber, iron and painted cutouts
 * for climbs and sprints. What's written on them is in signs.ts.
 */
import * as THREE from 'three/webgpu';
import { ofCloth } from './cloth';
import { lit, type Covering } from './coverings';
import { BOX, cyl, CYL8, CYL12, DOME, made, shade, SLAB, type Col, type Kit, type Shape, type Xf } from './kit';
import { fitted, pier } from './walls';

export type GateKind = 'lap' | 'climb' | 'summit' | 'sprint' | 'finish';

/** the lowest any part of a gate hangs over the road (m) */
export const HEADROOM_M = 4.4;
/** the posts stand this far from the middle of the road, and nobody stands closer to one than this (m) */
export const POST_M = 4.65;
export const POST_CLEAR_M = 1.1;

export const TIMBER = '#6b4a30';
export const TIMBER_DARK = '#4e3522';
export const IRON = '#2b2c33';
const STONE = '#a49c8e';
export const STONE_DARK = '#8a8378';
const STONE_PALE = '#bdb6a8';
const GOLD = '#f2c14e';
const GOLD_DARK = '#b98a2c';
const SNOW = '#eef4ff';
export const INK = '#1d2244';
export const WHITE = '#f6f2e6';
const BLACK = '#1b1b20';

export const STYLE: Record<GateKind, { board: string; trim: string; title: string; sub: string; flags: string }> = {
  lap: { board: INK, trim: GOLD, title: '#ffd866', sub: WHITE, flags: GOLD },
  climb: { board: '#b8452a', trim: WHITE, title: '#ffffff', sub: '#ffe3b8', flags: '#ff7043' },
  summit: { board: '#b8452a', trim: GOLD, title: '#ffffff', sub: '#ffe08a', flags: '#ff7043' },
  sprint: { board: '#17764a', trim: WHITE, title: '#ffffff', sub: '#d9ffe4', flags: '#43d17a' },
  finish: { board: BLACK, trim: WHITE, title: '#ffffff', sub: '#a6f2c3', flags: '#43d17a' },
};

/** the board: half its width, its foot, and how high its ends and its middle reach (m) */
export const BOARD = { half: 4.15, y0: HEADROOM_M + 0.1, ends: 6.15 };
export const MIDDLE: Record<GateKind, number> = { lap: 6.75, climb: 6.15, summit: 6.55, sprint: 6.15, finish: 6.15 };
/** the front of the board, which its frame stands out from (m) */
export const BOARD_Z = 0.1;
/** how far the frame reaches out from the board's edge, and in over it (m) */
const FRAME = { out: 0.09, over: 0.07 };

/** A board's outline: square, or rising to the middle, in a bow for the start line and to a point for a summit. */
export function outline(kind: GateKind, grow = 0) {
  const { half, y0, ends } = BOARD;
  const [w, lo, hi, mid] = [half + grow, y0 - grow, ends + grow, MIDDLE[kind] + grow];
  const s = new THREE.Shape().moveTo(-w, lo).lineTo(w, lo).lineTo(w, hi);
  if (kind === 'lap') for (let i = 1; i < 28; i++) s.lineTo(w - (2 * w * i) / 28, hi + (mid - hi) * Math.sin((Math.PI * i) / 28));
  else if (mid > hi) s.lineTo(1.7, hi).lineTo(0, mid).lineTo(-1.7, hi);
  return s.lineTo(-w, hi).closePath();
}

export const slab = (s: THREE.Shape, depth: number) => new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false });
const shaped = (pts: [number, number][]) => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
/** cut from thick board, its edges planed off by `edge`; it's `edge` bigger all round than the shape */
const planed = (s: THREE.Shape, depth: number, edge: number) => new THREE.ExtrudeGeometry(s, { depth: depth - edge * 2, bevelThickness: edge, bevelSize: edge, bevelSegments: 1 }).translate(0, 0, edge);

/** the picture this many times smaller than on a house: a gate is seen from closer by */
function finer(g: THREE.BufferGeometry, by: number) {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * by, uv.getY(i) * by);
  return g;
}
export const covered = (k: Kit, of: Covering, color: Col, g: Shape, at: Xf = {}, by = 3) => k.cover(of, () => finer(fitted(made(g), (at.y ?? 0) + (at.x ?? 0)), by), lit({ of, color }), at);

/** a square beam with its corners planed off, `w` thick, from `a` to `b` in the plane of the gate: the grain runs along it */
export function beam(k: Kit, color: Col, a: [number, number], b: [number, number], w: number, z = 0) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const [h, c] = [w / 2, w * 0.36];
  const g = slab(shaped([[-c, -h], [c, -h], [h, -c], [h, c], [c, h], [-c, h], [-h, c], [-h, -c]]), Math.hypot(dx, dy)).rotateX(-Math.PI / 2);
  covered(k, 'timber', color, g, { x: a[0], y: a[1], z, rz: Math.atan2(-dx, dy) });
}

/** an iron plate facing the rider, with a bolt at each end */
function plate(k: Kit, x: number, y: number, z: number, long: number, wide: number, rz = 0) {
  k.add(SLAB, IRON, { x, y, z, rz, sx: long, sy: wide, sz: 0.03 });
  for (const s of [-1, 1]) {
    const out = s * (long / 2 - wide * 0.5);
    k.add(CYL8, shade('#8b8f9c', 0.9), { x: x + Math.cos(rz) * out, y: y + Math.sin(rz) * out, z, rx: Math.PI / 2, sx: 0.065, sy: 0.04, sz: 0.065 });
  }
}

/** a lightning bolt, 1 m tall */
const BOLT = shaped([[0.12, 1], [-0.3, 0.42], [-0.04, 0.42], [-0.14, 0], [0.32, 0.6], [0.05, 0.6], [0.3, 1]]);

/** a pennant flying to the right from its pole, rippling more toward its tip */
const PENNANT = (() => {
  const N = 9;
  const pos: number[] = [];
  const at = (i: number, side: number, out: number) => {
    const u = i / N;
    return [u * 1.25, 0.32 + side * 0.32 * (1 - u) + Math.sin(u * 5) * 0.03, Math.sin(u * 8) * 0.11 * u + out];
  };
  for (const out of [0.012, -0.012])
    for (let i = 0; i < N; i++) {
      const [a, b, c, d] = [at(i, -1, out), at(i + 1, -1, out), at(i + 1, 1, out), at(i, 1, out)];
      pos.push(...(out > 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]).flat());
    }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
})();

const BALL = new THREE.IcosahedronGeometry(0.5, 1);

function flag(k: Kit, x: number, top: number, color: Col) {
  k.add(CYL8, TIMBER_DARK, { x, y: top, sx: 0.07, sy: 1.95, sz: 0.07 });
  k.add(BALL, GOLD, { x, y: top + 1.98, sx: 0.15, sy: 0.15, sz: 0.15 });
  ofCloth(k, color, PENNANT, { x: x + 0.03, y: top + 1.26, ry: 0.25 });
}

/** snow lying along the top of something `long` across, heaped a little unevenly */
function drift(k: Kit, x: number, y: number, long: number, z: number, deep = 0.48) {
  const n = Math.max(1, Math.round(long / 1.1));
  for (let i = 0; i < n; i++) {
    const w = (long / n) * 1.35;
    covered(k, 'snow', SNOW, () => DOME.clone().scale(Math.min(w, long), 0.46 + 0.14 * Math.sin(i * 2.3 + x), deep), { x: x + ((i + 0.5) / n - 0.5) * (long - (n > 1 ? w - long / n : 0)), y: y - 0.02, z }, 1);
  }
}

const square = (wide: number, top: number, h: number) => new THREE.CylinderGeometry(top * Math.SQRT1_2, wide * Math.SQRT1_2, h, 4).rotateY(Math.PI / 4).translate(0, h / 2, 0);

/** A pillar of dressed stone: a plinth, a shaft with a band round it, a stepped capital and a gold roof. Gives the height of its top. */
function pillar(k: Kit, x: number) {
  // the left one's stones aren't the right one's
  const other = x > 0 ? 2 : 0;
  const stone = (color: Col, wide: number, from: number, to: number, courses: number, joint = from) => {
    const course = (to - joint) / courses;
    k.cover('pier', () => pier(wide, [from, to], course, joint - other * course), lit({ of: 'pier', color }), { x });
  };
  stone(STONE_DARK, 0.9, -1.4, 0.85, 2, 0);
  k.add(square(0.98, 0.98, 0.1), STONE_PALE, { x, y: 0.85 });
  k.add(square(0.98, 0.76, 0.14), STONE_PALE, { x, y: 0.95 });
  // whole courses, from the plinth to the band and from there to the capital
  stone(STONE, 0.7, 1.09, 3.3, 6);
  stone(STONE, 0.7, 3.43, 6.02, 7);
  k.add(square(0.8, 0.8, 0.13), STONE_PALE, { x, y: 3.3 });
  // each step of the capital reaches out over the one below
  k.add(square(0.72, 0.9, 0.16), STONE_PALE, { x, y: 6.02 });
  k.add(square(0.94, 0.94, 0.12), STONE_PALE, { x, y: 6.18 });
  k.add(square(0.94, 1.08, 0.1), STONE_PALE, { x, y: 6.3 });
  k.add(square(1.1, 1.1, 0.07), GOLD_DARK, { x, y: 6.4 });
  // the roof sweeps up: shallow at the eaves, then steep
  k.add(square(1.08, 0.62, 0.22), GOLD, { x, y: 6.47 });
  k.add(square(0.62, 0.07, 0.72), GOLD, { x, y: 6.69 });
  return 7.38;
}

/** A timber post on a stone footing, shod with iron and painted in bands, and braced to the foot of the board. */
function post(k: Kit, kind: GateKind, s: number) {
  const st = STYLE[kind];
  const x = s * POST_M;
  k.cover('pier', () => pier(0.8, [-1.4, 0.2], 0.4), lit({ of: 'pier', color: STONE }), { x });
  k.add(square(0.8, 0.56, 0.12), STONE_PALE, { x, y: 0.2 });
  beam(k, TIMBER, [x, 0.25], [x, 6.75], 0.36);
  k.add(square(0.42, 0.42, 0.3), IRON, { x, y: 0.3 });
  // painted bands up a sprint's posts, and one round a climb's
  const bands = kind === 'climb' || kind === 'summit' ? [st.board] : [st.board, WHITE, st.board, WHITE, st.board];
  bands.forEach((c, i) => beam(k, c, [x, 1.2 + i * 0.42], [x, 1.62 + i * 0.42], 0.385));
  for (const y of [1.17, 1.2 + bands.length * 0.42]) k.add(square(0.41, 0.41, 0.05), IRON, { x, y });
  beam(k, TIMBER_DARK, [x - s * 0.05, 3.55], [x - s * 1.0, BOARD.y0 + 0.02], 0.17);
  plate(k, x, 3.62, 0.2, 0.34, 0.12);
  // a cap to keep out the rain
  k.add(square(0.5, 0.5, 0.06), st.trim, { x, y: 6.75 });
  k.add(square(0.5, 0.06, 0.3), st.trim, { x, y: 6.81 });
  return 7.0;
}

/** a big gold wheel, standing on the bow of the start line's board between two scrolls */
function wheel(k: Kit, y: number) {
  const r = 0.66;
  const at = y + r + 0.06;
  k.add(new THREE.TorusGeometry(r, 0.055, 8, 40), GOLD, { y: at });
  k.add(new THREE.TorusGeometry(r - 0.085, 0.022, 6, 40), GOLD_DARK, { y: at });
  k.add(CYL12, GOLD, { y: at, z: -0.11, rx: Math.PI / 2, sx: 0.2, sy: 0.22, sz: 0.2 });
  k.add(CYL12, GOLD_DARK, { y: at, z: -0.15, rx: Math.PI / 2, sx: 0.09, sy: 0.3, sz: 0.09 });
  const [hub, rim] = [0.09, r - 0.07];
  for (let i = 0; i < 16; i++) {
    // laced like a real one: each spoke leaves the hub to one side
    const [a, b] = [(i / 16) * Math.PI * 2, (i / 16) * Math.PI * 2 + (i % 2 ? 0.28 : -0.28)];
    const z = i % 2 ? 0.05 : -0.05;
    k.tube(cyl(5), GOLD_DARK, new THREE.Vector3(Math.cos(b) * hub, at + Math.sin(b) * hub, z), new THREE.Vector3(Math.cos(a) * rim, at + Math.sin(a) * rim, 0), 0.026);
  }
  for (const s of [-1, 1]) {
    k.tube(CYL8, GOLD_DARK, new THREE.Vector3(s * 0.75, y - 0.08, 0), new THREE.Vector3(s * 0.47, at - 0.46, 0), 0.06);
    k.add(new THREE.TorusGeometry(0.17, 0.028, 6, 18, Math.PI * 1.6), GOLD_DARK, { x: s * 1.0, y: y + 0.13, ry: s > 0 ? 0 : Math.PI, rz: -0.6 });
  }
}

/** A peak cut from board: its lit side, its shaded side, and a cap of snow with a ragged edge. `lean` puts its point off its middle. */
function peak(k: Kit, x: number, y: number, z: number, w: number, h: number, tone: number, lean = 0) {
  const top: [number, number] = [lean, h];
  const at = (side: number, t: number): [number, number] => [lean + (side * (w / 2) - lean) * t, h * (1 - t)];
  const edge = 0.02;
  k.add(planed(shaped([at(-1, 1), at(1, 1), top]), 0.12, edge), shade('#7d879d', tone), { x, y, z });
  k.add(planed(shaped([[lean + w * 0.1, 0], at(1, 1), top, [lean - w * 0.03, h * 0.62], [lean + w * 0.07, h * 0.34]]), 0.05, 0.012), shade('#5a6379', tone), { x, y, z: z + 0.1 });
  const snow = shaped([at(-1, 0.4), [lean - w * 0.1, h * 0.7], [lean - w * 0.045, h * 0.55], [lean + w * 0.03, h * 0.71], [lean + w * 0.09, h * 0.52], at(1, 0.42), top]);
  k.add(planed(snow, 0.07, 0.018), SNOW, { x, y, z: z + 0.11 });
}

/** The posts, the frame and what stands on top. x is to the rider's right, and z toward them. */
export function buildGate(k: Kit, kind: GateKind, snowy: boolean) {
  const st = STYLE[kind];
  const stone = kind === 'lap';
  for (const s of [-1, 1]) {
    flag(k, s * POST_M, (stone ? pillar(k, s * POST_M) : post(k, kind, s)) - 0.1, st.flags);
    if (stone) for (const y of [BOARD.y0 + 0.32, BOARD.ends - 0.3]) plate(k, s * (BOARD.half + 0.08), y, 0.24, 0.46, 0.13);
    else for (const y of [BOARD.y0 + 0.1, BOARD.ends - 0.2]) plate(k, s * POST_M, y, 0.2, 0.3, 0.14);
    if (snowy && !stone) drift(k, s * (POST_M + 0.33), BOARD.ends - 0.08, 0.36, -0.17, 0.26);
  }
  // boards on two rails, in a frame that stands out from them
  covered(k, 'planks', st.board, slab(outline(kind), 0.16), { z: BOARD_Z - 0.16 }, 1);
  const edge = 0.03;
  const frame = outline(kind, FRAME.out - edge);
  frame.holes.push(outline(kind, edge - FRAME.over));
  k.add(planed(frame, 0.3, edge), st.trim, { z: -0.08 });
  if (stone) {
    // a thinner, darker strip round the inside
    const inner = outline(kind, -FRAME.over + 0.01);
    inner.holes.push(outline(kind, -FRAME.over - 0.035));
    k.add(slab(inner, 0.06), GOLD_DARK, { z: BOARD_Z });
  } else for (const y of [BOARD.y0 + 0.1, BOARD.ends - 0.2]) beam(k, TIMBER, [-POST_M - 0.5, y], [POST_M + 0.5, y], 0.23, -0.17);

  const top = MIDDLE[kind] + FRAME.out;
  if (stone) wheel(k, top);
  else if (kind === 'sprint' || kind === 'finish') {
    k.add(planed(BOLT, 0.12, 0.025), '#c98a12', { y: top - 0.06, z: -0.08, sx: 1.36, sy: 1.3 });
    k.add(planed(BOLT, 0.1, 0.02), '#ffd23f', { x: 0.005, y: top - 0.01, z: 0.01, sx: 1.2, sy: 1.2 });
    for (const s of [-1, 1]) k.tube(BOX, IRON, new THREE.Vector3(s * 0.55, top - 0.04, -0.05), new THREE.Vector3(s * 0.12, top + 0.52, -0.05), 0.05);
  } else if (kind === 'climb') {
    // a range at the foot of a climb
    peak(k, -1.02, top - 0.04, -0.16, 1.5, 0.72, 0.86, 0.1);
    peak(k, 1.12, top - 0.04, -0.16, 1.6, 0.84, 0.86, -0.12);
    peak(k, 0.05, top - 0.04, 0.0, 1.9, 1.3, 1, 0.06);
  } else {
    // one tall peak at the top, behind the point of the board
    peak(k, -0.62, top - 0.44, -0.2, 1.5, 0.95, 0.86, 0.1);
    peak(k, 0.05, top - 0.44, -0.12, 1.9, 1.75, 1, -0.05);
  }
  if (snowy) for (const s of [-1, 1]) drift(k, s * 2.95, BOARD.ends + FRAME.out, 2.4, 0.07);
}
