/** The harvest in Hollowbrook: a combine cutting its way through the barley, its reel turning, while it empties its tank into the cart beside it. */
import * as THREE from 'three/webgpu';
import { drawn, grain, type Tri } from '../farmland';
import { BLOB, BOX, CONE8, cyl, CYL12, CYL8, Kit, ROCK, shade, SLAB, type Col } from '../kit';
import type { Local } from '../locals';
import { face, fitted } from '../walls';
import { inFrame, IRON, rungs, TIRE, V, WHITE, within, type Yard } from './yard';

const [PAINT, DARK, GLASS, GRAIN, STRAW, STEEL] = ['#c4342a', '#2c2f35', '#5b8299', '#e2ac3c', '#d8b767', '#b9c1c5'];
/** the way they go: along the road, toward who comes up it. Everything here is in the measures of that: +z is before them, and +x is the road's side. */
const WAY = { x: 0, z: 0, ry: -0.4 };
/** where the combine is, and the cart that keeps up with it */
const COMBINE = { x: -0.4, z: -2 };
const CART = { x: 6.4, z: -3.8 };
/** how wide it cuts, how far before its middle, and how high its pipe for the grain is */
const CUT = 7.4;
const CUTS_AT = 5.1;
const PIPE_Y = 4.05;
/** the field: so far to either side and before and behind, and from row to row (m) */
const FIELD = { half: 9, long: 14, every: 0.94 };
/** a row's stalks are this far apart, and what's left of them is this long (m) */
const [STALKS_M, STUBBLE_M] = [0.36, 0.8];

/** a wheel of `r` with bars across its tread, its axle along x */
function wheel(k: Kit, x: number, z: number, r: number, wide: number, rim: Col) {
  k.push(x, r, z, Math.PI / 2);
  k.add(new THREE.CylinderGeometry(r * 0.95, r * 0.95, wide, 20).rotateX(Math.PI / 2), TIRE);
  for (let i = 0; i < 16; i++) k.add(SLAB, '#1f2023', { x: Math.sin((i / 16) * Math.PI * 2) * r * 0.96, y: Math.cos((i / 16) * Math.PI * 2) * r * 0.96, rz: (-i / 16) * Math.PI * 2, sx: r * 0.13, sy: r * 0.09, sz: wide * 0.96 });
  k.add(new THREE.CylinderGeometry(r * 0.56, r * 0.56, wide + 0.04, 14).rotateX(Math.PI / 2), rim);
  k.add(new THREE.CylinderGeometry(r * 0.2, r * 0.2, wide + 0.12, 8).rotateX(Math.PI / 2), shade(rim, 0.7));
  k.pop();
}

/** The combine, its nose to +z, on y 0. */
function combine(k: Kit, g: Kit, dusk: boolean) {
  // ---- its body: panels with a dark band, round at the back where the straw comes out
  k.add(BOX, DARK, { y: 0.95, z: -1.3, sx: 1.7, sy: 0.7, sz: 5 });
  const side = new THREE.Shape([[-4.15, 1.75], [-4.3, 2.4], [-4.05, 3.1], [-3.5, 3.45], [0.7, 3.45], [1.05, 2.3], [0.75, 1.5], [-3.4, 1.5]].map(([z, y]) => new THREE.Vector2(z, y)));
  // drawn from the side, and stood up across
  k.add(new THREE.ExtrudeGeometry(side, { depth: 2.7, bevelEnabled: false }).translate(0, 0, -1.35).rotateY(-Math.PI / 2), PAINT);
  for (const e of [-1, 1]) {
    k.add(SLAB, DARK, { x: e * 1.36, y: 2.12, z: -1.7, sx: 0.05, sy: 0.5, sz: 4.4 });
    k.add(SLAB, WHITE, { x: e * 1.37, y: 2.5, z: -1.7, sx: 0.05, sy: 0.1, sz: 4.4 });
    for (const z of [-2.9, -1.4]) k.add(SLAB, shade(PAINT, 0.8), { x: e * 1.36, y: 2.95, z, sx: 0.04, sy: 0.72, sz: 0.05 });
    for (let i = 0; i < 4; i++) k.add(SLAB, DARK, { x: e * 1.37, y: 2.78 + i * 0.13, z: -3.35, sx: 0.04, sy: 0.05, sz: 0.62 });
  }
  k.add(BOX, DARK, { y: 0.8, z: -4.25, sx: 2, sy: 0.95, sz: 0.5 });
  // the tank, its sides folded out, heaped with grain
  for (const e of [-1, 1]) {
    k.add(SLAB, '#a7aeb2', { x: e * 1.3, y: 3.75, z: -1.2, rz: -e * 0.42, sx: 0.06, sy: 0.75, sz: 2.9 });
    k.add(SLAB, '#a7aeb2', { y: 3.75, z: -1.2 + e * 1.5, rx: e * 0.42, sx: 2.6, sy: 0.75, sz: 0.06 });
  }
  k.add(BLOB, GRAIN, { y: 3.62, z: -1.2, sx: 2.7, sy: 1.15, sz: 2.8 });
  // the pipe, swung out over the cart
  k.add(CYL12, PAINT, { x: 1.05, y: 3.2, z: 0.35, sx: 0.5, sy: 0.95, sz: 0.5 });
  const [bend, end] = [V(1.05, PIPE_Y, 0.35), V(CART.x - COMBINE.x - 0.2, PIPE_Y + 0.25, CART.z - COMBINE.z)];
  k.add(BLOB, PAINT, { ...bend, sx: 0.56, sy: 0.56, sz: 0.56 });
  k.tube(CYL12, PAINT, bend, end, 0.42);
  k.tube(cyl(8, 0.4), DARK, end.clone().add(V(-0.06, 0.12, 0.02)), end.clone().add(V(0.22, -0.55, -0.02)), 0.5);
  // grain falling out of it
  k.tube(cyl(7, 0.32), GRAIN, end.clone().add(V(0.3, -1.9, -0.02)), end.clone().add(V(0.2, -0.45, -0.02)), 0.42);

  // ---- the cab, glass on three sides, under a roof with lights on it
  k.push(0, 2.2, 1.15);
  k.add(BOX, DARK, { y: -0.05, sx: 1.9, sy: 0.4, sz: 1.7 });
  k.add(cyl(4, 0.54), GLASS, { y: 0.32, ry: Math.PI / 4, sx: 2.35, sy: 1.42, sz: 2.35 });
  for (const e of [-1, 1]) for (const z of [-0.78, 0.78]) k.tube(BOX, DARK, V(e * 0.82, 0.32, z), V(e * 0.92, 1.76, z * 1.12), 0.09);
  k.add(BOX, PAINT, { y: 1.72, z: 0.05, sx: 2.2, sy: 0.22, sz: 2.1 });
  k.add(BOX, shade(PAINT, 0.86), { y: 1.94, z: -0.05, sx: 1.8, sy: 0.1, sz: 1.6 });
  for (const x of [-0.8, -0.4, 0.4, 0.8]) (dusk ? g : k).add(SLAB, dusk ? '#fff2c4' : '#f4f1e6', { x, y: 1.83, z: 1.12, sx: 0.26, sy: 0.14, sz: 0.06 });
  g.add(cyl(8), '#ff9c2a', { x: 0.7, y: 2.03, z: -0.6, sx: 0.18, sy: 0.24, sz: 0.18 });
  // whoever drives it
  k.add(BLOB, '#e6b98f', { y: 1.02, z: 0.5, sx: 0.36, sy: 0.42, sz: 0.4 });
  for (const e of [-1, 1]) {
    k.tube(BOX, DARK, V(e * 0.9, 1.5, 0.95), V(e * 1.5, 1.35, 1.1), 0.05);
    k.add(SLAB, DARK, { x: e * 1.56, y: 1.15, z: 1.12, sx: 0.28, sy: 0.5, sz: 0.06 });
  }
  k.pop();
  // steps up to it, on its left
  rungs(k, V(1.62, 0.55, 1.35), V(1.3, 2.3, 1.35), V(0, 0, 0.5), '#e2b13a');
  k.add(SLAB, DARK, { x: 1.35, y: 2.32, z: 1.3, sx: 0.8, sy: 0.07, sz: 1.2 });
  k.add(CYL8, '#7f878c', { x: -0.95, y: 3.4, z: -3.05, sx: 0.2, sy: 1.05, sz: 0.2 });

  for (const e of [-1, 1]) {
    wheel(k, e * 1.62, 0.75, 1.02, 0.78, '#e6dcc4');
    wheel(k, e * 1.3, -3.05, 0.62, 0.46, '#e6dcc4');
  }
  k.add(BOX, DARK, { y: 0.9, z: 0.75, sx: 2.6, sy: 0.3, sz: 0.3 });
  k.add(BOX, DARK, { y: 0.52, z: -3.05, sx: 2.2, sy: 0.24, sz: 0.24 });

  // ---- what it cuts with: a throat, a trough as wide as it cuts, a screw in it, and points that part the stalks
  k.push(0, 1.45, 1.55, 0, 0.42);
  k.add(SLAB, shade(PAINT, 0.8), { y: 0, z: 0.75, sx: 1.35, sy: 0.75, sz: 2.1 });
  k.pop();
  k.push(0, 0, 3.05);
  k.add(SLAB, PAINT, { y: 0.78, z: -0.1, rx: 0.1, sx: CUT, sy: 1.05, sz: 0.08 });
  k.add(BOX, shade(PAINT, 0.7), { y: 1.28, z: -0.2, sx: CUT, sy: 0.12, sz: 0.2 });
  k.add(SLAB, STEEL, { y: 0.22, z: 0.75, rx: 0.06, sx: CUT, sy: 0.06, sz: 1.7 });
  k.add(CYL12, STEEL, { x: CUT / 2, y: 0.62, z: 0.32, rz: Math.PI / 2, sx: 0.44, sy: CUT, sz: 0.44 });
  for (let i = 0; i < 15; i++) k.add(CYL12, shade(STEEL, 0.8), { x: -CUT / 2 + 0.3 + i * 0.49, y: 0.62, z: 0.32, rz: Math.PI / 2 + (i < 7 ? 0.25 : -0.25), sx: 0.72, sy: 0.035, sz: 0.72 });
  for (const e of [-1, 1]) {
    k.add(BOX, PAINT, { x: e * (CUT / 2 + 0.05), y: 0.12, z: 0.55, sx: 0.12, sy: 1.15, sz: 1.6 });
    k.add(CONE8, PAINT, { x: e * (CUT / 2 + 0.05), y: 0.42, z: 1.3, rx: Math.PI / 2, sx: 0.34, sy: 1.5, sz: 0.6 });
    // what holds the reel
    k.tube(BOX, DARK, V(e * (CUT / 2 - 0.1), 1.35, -0.1), V(e * (CUT / 2 - 0.1), REEL.y, REEL.z), 0.11);
  }
  k.pop();
}
/** the reel that lays the stalks down: where its axle is, before the back of the trough, and how large it is */
const REEL = { y: 1.42, z: 1.3, r: 0.66 };

/** It, its axle along z. */
function reel(k: Kit) {
  const long = CUT - 0.5;
  k.add(CYL8, IRON, { z: -long / 2, rx: Math.PI / 2, sx: 0.16, sy: long, sz: 0.16 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const [x, y] = [Math.sin(a) * REEL.r, Math.cos(a) * REEL.r];
    k.add(SLAB, '#e2b13a', { x, y, rz: -a, sx: 0.12, sy: 0.05, sz: long });
    for (const z of [-0.5, -0.17, 0.17, 0.5]) k.add(SLAB, '#e2b13a', { x: x / 2, y: y / 2, z: z * long * 0.98, rz: -a, sx: 0.05, sy: REEL.r, sz: 0.04 });
    // tines that hang down from each
    for (let j = 0; j < 17; j++) k.add(SLAB, '#8d9296', { x: x + 0.02, y: y - 0.12, z: (j / 16 - 0.5) * (long - 0.2), sx: 0.03, sy: 0.24, sz: 0.03 });
  }
}

/** A tractor with a cab, its nose to +z. */
function tractor(k: Kit, g: Kit, paint: Col, dusk: boolean) {
  k.add(BOX, DARK, { y: 0.62, z: 0.3, sx: 0.8, sy: 0.5, sz: 3.7 });
  const hood = new THREE.Shape([[0.35, 1.05], [0.35, 1.88], [2, 1.66], [2.22, 1.5], [2.26, 1.05]].map(([z, y]) => new THREE.Vector2(z, y)));
  k.add(new THREE.ExtrudeGeometry(hood, { depth: 0.94, bevelEnabled: false }).translate(0, 0, -0.47).rotateY(-Math.PI / 2), paint);
  k.add(SLAB, DARK, { y: 1.28, z: 2.25, sx: 0.78, sy: 0.4, sz: 0.05 });
  for (const e of [-1, 1]) {
    (dusk ? g : k).add(SLAB, '#fff3c8', { x: e * 0.3, y: 1.3, z: 2.28, sx: 0.2, sy: 0.14, sz: 0.04 });
    for (let i = 0; i < 3; i++) k.add(SLAB, DARK, { x: e * 0.48, y: 1.2 + i * 0.13, z: 1.35, sx: 0.03, sy: 0.05, sz: 1 });
    k.add(BOX, paint, { x: e * 0.94, y: 1.72, z: -0.72, sx: 0.62, sy: 0.09, sz: 1.5 });
    wheel(k, e * 0.98, -0.72, 0.9, 0.52, '#e2b13a');
    wheel(k, e * 0.82, 1.6, 0.56, 0.36, '#e2b13a');
  }
  k.push(0, 1.5, -0.5);
  k.add(cyl(4, 0.54), GLASS, { y: 0.1, ry: Math.PI / 4, sx: 1.85, sy: 1.2, sz: 1.85 });
  for (const e of [-1, 1]) for (const z of [-0.62, 0.62]) k.tube(BOX, DARK, V(e * 0.65, 0.1, z), V(e * 0.7, 1.32, z * 1.08), 0.08);
  k.add(BOX, paint, { y: 1.28, sx: 1.72, sy: 0.16, sz: 1.72 });
  k.add(BLOB, '#d9a679', { y: 0.85, z: 0.12, sx: 0.36, sy: 0.42, sz: 0.4 });
  g.add(cyl(8), '#ff9c2a', { x: 0.55, y: 1.44, z: -0.5, sx: 0.16, sy: 0.2, sz: 0.16 });
  k.pop();
  k.add(CYL8, '#7f878c', { x: -0.36, y: 1.75, z: 0.75, sx: 0.12, sy: 0.95, sz: 0.12 });
}

/** The cart, wider at the top, nearly full. */
function cart(k: Kit) {
  const [w, d, h] = [2.5, 4.2, 1.55];
  const bin = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const p = bin.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < 0.5) p.setXYZ(i, p.getX(i) * 0.5, 0, p.getZ(i) * 0.72);
  bin.computeVertexNormals();
  k.add(bin, '#3f7a4d', { y: 0.95, sx: w, sy: h, sz: d });
  for (const e of [-1, 1]) {
    k.add(SLAB, '#33633f', { x: (e * w) / 2, y: 0.95 + h, sx: 0.12, sy: 0.12, sz: d + 0.1 });
    k.add(SLAB, '#33633f', { y: 0.95 + h, z: (e * d) / 2, sx: w + 0.1, sy: 0.12, sz: 0.12 });
    for (const z of [-0.3, 0, 0.3]) k.tube(BOX, '#33633f', V((e * w) / 4 + e * 0.02, 1, z * d * 0.72), V((e * w) / 2 + e * 0.02, 0.95 + h, z * d), 0.09);
    wheel(k, e * 0.98, -0.2, 0.78, 0.5, '#e6dcc4');
  }
  k.add(BLOB, GRAIN, { y: 0.95 + h - 0.12, z: -0.05, sx: w * 0.98, sy: 0.95, sz: d * 0.96 });
  k.add(BOX, IRON, { y: 0.7, sx: 0.4, sy: 0.3, sz: d * 0.7 });
  k.tube(BOX, IRON, V(0, 0.75, d * 0.3), V(0, 0.62, 3.7), 0.16);
}

export function harvest({ k, g, ground, base, rand, dusk, turns, plants }: Yard) {
  const spot = (x: number, z: number, up = 0) => {
    const at = inFrame(WAY, x, z);
    return V(at.x, ground(at.x, at.z) + up, at.z);
  };
  const put = (o: { x: number; z: number }, wide: number, draw: () => void) => {
    const { x, z } = inFrame(WAY, o.x, o.z);
    within([k, g], x, base(x, z, wide), z, WAY.ry, draw);
    return base(x, z, wide);
  };
  const y = put(COMBINE, 3, () => combine(k, g, dusk));
  put(CART, 2, () => cart(k));
  put({ x: CART.x, z: CART.z + 4.6 }, 2, () => tractor(k, g, '#2f6f9f', dusk));
  const turning = new Kit();
  reel(turning);
  const axle = inFrame(WAY, COMBINE.x, COMBINE.z + 3.05 + REEL.z);
  turns(turning, axle.x, y + REEL.y, axle.z, WAY.ry + Math.PI / 2, 1.5);

  // ---- the barley that's still standing, before it and beyond it, and the stubble it leaves
  const sized = (at: THREE.Vector3, size: number, turn: number) => new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromAxisAngle(UP, turn), V(size, size * (0.86 + rand() * 0.28), size));
  const [stalks, stubble, straw]: THREE.Matrix4[][] = [[], [], []];
  for (let x = -FIELD.half; x <= FIELD.half; x += FIELD.every) {
    const from = x < COMBINE.x - CUT / 2 ? -FIELD.long : x < COMBINE.x + CUT / 2 ? COMBINE.z + CUTS_AT : FIELD.long;
    // the rows don't all end in one line
    const [first, last] = [from === -FIELD.long ? from + rand() * 0.7 : from, FIELD.long - rand() * 0.7];
    if (last > first) ridge(k, spot, x, first, last, rand);
    for (let z = first + 0.1; z < last; z += STALKS_M * (0.75 + rand() * 0.5)) stalks.push(sized(spot(x + (rand() - 0.5) * 0.8, z), 1 + rand() * 0.35, rand() * 6.3));
    for (const beside of [0, FIELD.every / 2])
      for (let z = -FIELD.long + rand() * 0.7; z < Math.min(from, FIELD.long) - 0.6; z += STUBBLE_M) stubble.push(sized(spot(x + beside + (rand() - 0.5) * 0.08, z), 1, WAY.ry + (rand() < 0.5 ? Math.PI : 0)));
  }
  plants(BARLEY, stalks);
  plants(STUBBLE, stubble);

  // ---- a long heap of straw behind it, and some of it in bales
  for (let z = COMBINE.z - 4.8; z > -FIELD.long + 0.6; z -= 0.3) {
    k.add(ROCK, shade(STRAW, 0.9 + rand() * 0.2), { ...spot(COMBINE.x + (rand() - 0.5) * 0.4, z, 0.12), ry: rand() * 3, sx: 1.2 + rand() * 0.4, sy: 0.46, sz: 0.9 });
    for (let i = 0; i < 2; i++) straw.push(sized(spot(COMBINE.x + (rand() - 0.5) * 1.1, z + rand() * 0.3, 0.16), 0.8 + rand() * 0.5, rand() * 6.3));
  }
  plants(LITTER, straw);
  for (const [x, z, turn] of [[3.8, -12.2, 0.3], [7.6, -10.6, -0.2], [7.8, 8.8, 0.5]] as const) bale(k, spot(x, z), WAY.ry + turn);
}
const UP = V(0, 1, 0);
const BARLEY = drawn(grain(7));

/** What a row of it stands in: the leaves at its foot, down to the ground at both ends. */
function ridge(k: Kit, spot: (x: number, z: number, up?: number) => THREE.Vector3, x: number, from: number, to: number, rand: () => number) {
  const n = Math.max(1, Math.round((to - from) / 2.4));
  const inner = Array.from({ length: n + 1 }, (_, i) => from + 0.5 + ((to - from - 1) * i) / n);
  const across = [from, ...inner, to].map((z) => {
    const high = z === from || z === to ? 0.02 : 0.24 + rand() * 0.1;
    return [spot(x + 0.45, z), spot(x + 0.2, z, high), spot(x - 0.2, z, high), spot(x - 0.45, z)];
  });
  const at = across.slice(1).flatMap((b, i) => [0, 1, 2].flatMap((j) => [across[i][j], across[i][j + 1], b[j], across[i][j + 1], b[j + 1], b[j]]));
  face(k, { of: 'leaves', color: rand() < 0.5 ? '#d8b566' : '#cdaa5a', across: true }, fitted(new THREE.BufferGeometry().setFromPoints(at)));
}

/** What's left of a row's stalks, 0.8 m of it along z: cut off, so wider at the top than where they stand. */
const STUBBLE = drawn(
  Array.from({ length: 7 }, (_, i): Tri => {
    const [x, z, turn] = [Math.sin(i * 2.4) * 0.09, (i / 7) * STUBBLE_M, i * 1.9];
    const [c, s, high] = [Math.cos(turn) * 0.035, Math.sin(turn) * 0.035, 0.17 + (i % 3) * 0.03];
    return [['#dfc072', '#cfab58', '#ead08c'][i % 3], [x, 0, z], [x - c, high, z - s], [x + c, high, z + s]];
  }),
);

/** straw lying about, every which way */
const LITTER = drawn(
  Array.from({ length: 10 }, (_, i): Tri => {
    const [a, out] = [i * 2.4, 0.3 + (i % 3) * 0.12];
    const [x, z] = [Math.cos(a), Math.sin(a)];
    return [['#e6c87a', '#d3b05f', '#efd796'][i % 3], [-z * 0.05, 0.1, x * 0.05], [z * 0.05, 0.12, -x * 0.05], [x * out, 0.14 + (i % 4) * 0.07, z * out]];
  }),
);

/** a round bale on its side */
function bale(k: Kit, { x, y, z }: THREE.Vector3, ry: number) {
  const r = 0.9;
  k.push(x, y + r * 0.94, z, ry);
  k.add(cyl(14), '#dcb95f', { x: -0.7, rz: -Math.PI / 2, sx: r * 2, sy: 1.4, sz: r * 2 });
  for (const e of [-1, 1]) for (const [i, wide] of [0.74, 0.42].entries()) k.add(cyl(14), i ? '#b8913f' : '#e8cc7e', { x: e * (0.7 + i * 0.01) - 0.01, rz: -Math.PI / 2, sx: r * 2 * wide, sy: 0.02, sz: r * 2 * wide });
  for (const at of [-0.4, 0, 0.4]) k.add(cyl(14), '#c7a552', { x: at - 0.03, rz: -Math.PI / 2, sx: r * 2.02, sy: 0.05, sz: r * 2.02 });
  k.pop();
}

/** where the ground is bare between the stalks, and the color it has there */
export const HARVEST_WORN = {
  rounds: [],
  ways: [-6, -2, 2, 6].map((x) => {
    const [a, b] = [inFrame(WAY, x, -FIELD.long + 2.8), inFrame(WAY, x, FIELD.long - 2.8)];
    return [a.x, a.z, b.x, b.z, 3.2] as const;
  }),
  color: '#d2b264',
};

/** the farmer's family, at the edge of the field */
export const HARVEST_FOLK: Local[] = [
  { ...inFrame(WAY, 10.2, 5.8), ry: 0.5, does: 'cheer', wears: 'farmer', shirt: '#4f7fa8' },
  { ...inFrame(WAY, 11, 4.6), ry: -0.5, wears: 'picker', shirt: '#c8553d' },
  { ...inFrame(WAY, 10.4, 3.4), ry: 0.8, does: 'jump', size: 0.62 },
];
