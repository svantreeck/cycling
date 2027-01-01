/** Outdoor furniture: tents, a camper van and picnic tables, café tables, and lamps. Each is drawn in the kit's current frame, on y = 0. */
import * as THREE from 'three/webgpu';
import { lit } from './coverings';
import { BLOB, BOX, CYL12, CYL8, cyl, DOME, pick, shade, SLAB, type Col, type Kit } from './kit';
import { LAMPPOST, LANTERN } from './lights';
import { face, fitted } from './walls';

const DARK = '#23262d';
const ROPE = '#e9e2cf';
const POLE = '#c9ced3';
const IRON = '#2b2e36';
/** a rope or a wire: three-sided */
export const LINE = new THREE.CylinderGeometry(0.5, 0.5, 1, 3).translate(0, 0.5, 0);

/** flat faces from corner to corner, seen from both sides: each is there twice, as what's drawn with it may show one side only */
function cloth(k: Kit, color: Col, ...faces: [number, number, number][][]) {
  const pos: number[] = [];
  for (const f of faces) for (let i = 1; i + 1 < f.length; i++) pos.push(...f[0], ...f[i], ...f[i + 1], ...f[0], ...f[i + 1], ...f[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  k.add(g, color);
}

/** a rope from the tent to its peg */
function guy(k: Kit, from: [number, number, number], to: [number, number, number]) {
  k.tube(LINE, ROPE, new THREE.Vector3(...from), new THREE.Vector3(...to), 0.03);
  k.add(BOX, POLE, { x: to[0], y: to[1] - 0.1, z: to[2], sx: 0.05, sy: 0.22, sz: 0.05 });
}

/** A ridge tent 3.4 m long with its flaps tied back, its door to +x. */
export function ridgeTent(k: Kit, color: Col) {
  const [end, half, top] = [1.7, 1.25, 1.75];
  const sag = top - 0.1;
  // a fly over it that hangs out past the walls, dipping a little between its poles
  for (const s of [-1, 1]) {
    cloth(k, s > 0 ? color : shade(color, 0.94), [[-end, top, 0], [0, sag, 0], [0, 0.22, s * (half + 0.05)], [-end, 0.18, s * (half + 0.22)]], [[0, sag, 0], [end + 0.25, top, 0], [end + 0.25, 0.18, s * (half + 0.22)], [0, 0.22, s * (half + 0.05)]]);
    // a stripe along its hem, and its flap, rolled to the side
    cloth(k, '#f4efe2', [[-end, 0.34, s * (half + 0.12)], [end + 0.25, 0.34, s * (half + 0.12)], [end + 0.25, 0.17, s * (half + 0.24)], [-end, 0.17, s * (half + 0.24)]]);
    cloth(k, shade(color, 0.8), [[end, top - 0.08, 0], [end, 0, s * half], [end + 0.12, 0, s * 0.62], [end + 0.05, 0.9, s * 0.3]]);
    for (const x of [-end, 0.1, end + 0.25]) guy(k, [x, 0.22, s * (half + 0.2)], [x * 1.12, 0.05, s * (half + 0.95)]);
  }
  cloth(k, shade(color, 0.72), [[-end + 0.05, top - 0.06, 0], [-end + 0.05, 0, half], [-end + 0.05, 0, -half]]);
  // inside: dark, with the end of a sleeping bag
  cloth(k, DARK, [[0.7, top - 0.2, 0], [0.7, 0, half - 0.1], [0.7, 0, -half + 0.1]]);
  k.add(BOX, '#5f6468', { x: 0.8, y: -0.05, sx: 1.9, sy: 0.1, sz: 2.3 });
  k.add(CYL8, '#3d6fa5', { x: 0.75, y: 0.2, z: -0.5, rz: -Math.PI / 2, sx: 0.34, sy: 0.95, sz: 0.6 });
  for (const [x, out] of [[end + 0.2, 1.5], [-end, -1.4]]) {
    k.add(CYL8, POLE, { x, y: 0, sx: 0.06, sy: top + 0.14, sz: 0.06 });
    guy(k, [x, top, 0], [x + out, 0.05, 0]);
  }
}

const ARCH = new THREE.TorusGeometry(0.5, 0.012, 4, 14, Math.PI);
const DOORWAY = new THREE.CircleGeometry(0.5, 10, 0, Math.PI);
/** A dome tent 3.2 m across: panels in two shades, poles over it, a porch to +x. */
export function domeTent(k: Kit, color: Col) {
  const pale = shade(color, 1.25);
  k.add(DOME, (x, y, z) => (Math.floor((Math.atan2(z, x) / Math.PI) * 4 + 8.5) % 2 ? color : y > 0.4 ? pale : shade(color, 0.86)), { sx: 3.2, sy: 3, sz: 3.2 });
  for (const a of [Math.PI / 4, -Math.PI / 4]) k.add(ARCH, POLE, { ry: a, sx: 3.26, sy: 3.06, sz: 3.26 });
  // the porch over its door, and the mat in front
  k.push(1.05, 0, 0);
  k.add(new THREE.CylinderGeometry(0.62, 0.8, 1, 10, 1, true, 0, Math.PI).rotateZ(-Math.PI / 2), shade(color, 0.8), { x: 0.4, sx: 0.9, sy: 1.55, sz: 1.1 });
  k.add(DOORWAY, DARK, { x: 0.62, ry: Math.PI / 2, sx: 1.25, sy: 2, sz: 1 });
  k.add(BOX, '#6f7f5c', { x: 1.35, y: -0.04, sx: 1, sy: 0.08, sz: 1.2 });
  k.pop();
  for (const [x, z] of [[1.1, 1.1], [1.1, -1.1], [-1.1, 1.1], [-1.1, -1.1]]) guy(k, [x * 0.86, 0.75, z * 0.86], [x * 1.65, 0.05, z * 1.65]);
}

/** A two-tone camper van 4.6 m long, its nose to +x, with its roof up and an awning on its near side (+z). `g` takes its glass. */
export function camperVan(k: Kit, g: Kit, paint: Col, window: Col) {
  const cream = '#f4f1ea';
  const chrome = '#d3d8dc';
  // seen from the side: a rounded nose and tail
  const outline = (points: [number, number][]) => {
    const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    return new THREE.ExtrudeGeometry(s, { depth: 1.72, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.1, bevelSegments: 2 }).translate(0, 0, -0.86);
  };
  k.add(outline([[-2.2, 0.45], [2.2, 0.45], [2.25, 0.95], [2.18, 1.3], [-2.2, 1.3]]), paint);
  k.add(outline([[-2.18, 1.42], [2.12, 1.42], [1.75, 2.22], [1.5, 2.34], [-2, 2.34], [-2.16, 2.15]]), cream);
  k.add(BOX, chrome, { y: 1.33, sx: 4.62, sy: 0.07, sz: 2.05 });
  // the V on its nose, lamps, bumpers and hubcaps
  for (const s of [-1, 1]) {
    k.add(SLAB, cream, { x: 2.35, y: 1.12, z: s * 0.42, rx: s * 0.5, sx: 0.06, sy: 0.1, sz: 0.95 });
    k.add(CYL12, '#fff7dc', { x: 2.3, y: 0.98, z: s * 0.68, rz: -Math.PI / 2, sx: 0.32, sy: 0.12, sz: 0.32 });
    k.add(SLAB, '#d2402f', { x: -2.31, y: 1, z: s * 0.78, sx: 0.06, sy: 0.3, sz: 0.16 });
    k.add(SLAB, chrome, { x: s * 2.38, y: 0.5, sx: 0.14, sy: 0.16, sz: 1.9 });
    for (const x of [-1.42, 1.42]) {
      k.add(CYL12, DARK, { x, y: 0.38, z: s > 0 ? 0.82 : -1.06, rx: Math.PI / 2, sx: 0.78, sy: 0.24, sz: 0.78 });
      k.add(CYL12, chrome, { x, y: 0.38, z: s > 0 ? 1.02 : -1.08, rx: Math.PI / 2, sx: 0.4, sy: 0.06, sz: 0.4 });
    }
    // three windows a side, and the lines of the doors
    for (const [x, wide] of [[1.25, 0.72], [0.2, 1.1], [-1.2, 1.3]]) g.add(SLAB, window, { x, y: 1.86, z: s * 0.99, sx: wide, sy: 0.52, sz: 0.05 });
    for (const x of [0.82, -0.44]) k.add(SLAB, shade(paint, 0.7), { x, y: 0.92, z: s * 1.005, sx: 0.03, sy: 0.78, sz: 0.02 });
    k.add(SLAB, chrome, { x: 0.95, y: 1.16, z: s * 1.01, sx: 0.2, sy: 0.05, sz: 0.05 });
    k.add(SLAB, chrome, { x: 1.72, y: 1.62, z: s * 1.16, sx: 0.06, sy: 0.22, sz: 0.16 });
  }
  g.add(SLAB, window, { x: 2.1, y: 1.84, rz: 0.43, sx: 0.05, sy: 0.6, sz: 1.6 });
  g.add(SLAB, window, { x: -2.27, y: 1.86, sx: 0.05, sy: 0.45, sz: 1.3 });
  // the roof, up on striped canvas, with a surfboard on the rack
  for (let i = 0; i < 9; i++) k.add(BOX, i % 2 ? paint : cream, { x: -1.35 + i * 0.27, y: 2.42, z: 0, sx: 0.27, sy: 0.42, sz: 1.4 });
  k.add(SLAB, cream, { x: -0.27, y: 2.94, rz: -0.02, sx: 2.7, sy: 0.14, sz: 1.72 });
  k.add(BLOB, '#f0c243', { x: -0.3, y: 3.1, z: -0.35, sx: 2.5, sy: 0.1, sz: 0.56 });
  k.add(BLOB, '#e0563c', { x: -0.3, y: 3.12, z: -0.35, sx: 2.3, sy: 0.1, sz: 0.1 });
  // the awning on two poles, with chairs and a cool box under it
  const n = 7;
  for (let i = 0; i < n; i++) k.add(SLAB, i % 2 ? cream : paint, { x: -0.6 + (i - (n - 1) / 2) * 0.42, y: 2.12, z: 1.95, rx: 0.16, sx: 0.42, sy: 0.04, sz: 1.95 });
  for (const x of [-2, 0.8]) k.add(CYL8, POLE, { x, z: 2.88, y: -0.2, sx: 0.06, sy: 2.16, sz: 0.06 });
  for (const [x, turn, color] of [[-1.5, 0.3, '#3d7fb5'], [-0.4, -0.35, '#4f9a63']] as const) {
    k.push(x, 0, 2.1, turn);
    k.add(SLAB, color, { y: 0.42, sx: 0.58, sy: 0.05, sz: 0.5 });
    k.add(SLAB, color, { y: 0.74, z: -0.3, rx: -0.25, sx: 0.58, sy: 0.6, sz: 0.05 });
    for (const e of [-1, 1]) for (const lean of [-0.5, 0.5]) k.add(SLAB, POLE, { x: e * 0.29, y: 0.3, rx: lean, sx: 0.04, sy: 0.75, sz: 0.04 });
    k.pop();
  }
  k.add(BOX, '#d9483b', { x: 0.45, z: 2.2, sx: 0.6, sy: 0.36, sz: 0.4 });
  k.add(BOX, '#f4f1ea', { x: 0.45, y: 0.36, z: 2.2, sx: 0.64, sy: 0.1, sz: 0.44 });
}

/** A picnic table with a bench each side, laid for lunch. */
export function picnicTable(k: Kit) {
  const wood = { of: 'planks', color: '#a07c58' } as const;
  const board = (w: number, y: number, d: number, z: number) => face(k, wood, fitted(new THREE.BoxGeometry(w, 0.07, d)), { y, z });
  board(2.4, 0.76, 0.86, 0);
  for (const s of [-1, 1]) board(2.4, 0.46, 0.32, s * 0.78);
  const leg = '#7a5c40';
  for (const x of [-0.85, 0.85]) {
    for (const s of [-1, 1]) k.tube(BOX, leg, new THREE.Vector3(x, -0.2, s * 0.86), new THREE.Vector3(x, 0.74, s * 0.24), 0.1);
    k.add(BOX, leg, { x, y: 0.36, sx: 0.08, sy: 0.09, sz: 1.84 });
    k.add(BOX, leg, { x, y: 0.66, sx: 0.08, sy: 0.08, sz: 0.8 });
  }
  k.add(SLAB, '#e9e2cf', { x: 0.3, y: 0.8, ry: 0.1, sx: 0.8, sy: 0.02, sz: 0.88 });
  k.add(cyl(8, 0.4), '#c9a36a', { x: 0.35, y: 0.8, z: 0.1, sx: 0.4, sy: 0.14, sz: 0.4 });
  for (const [x, c] of [[0.27, '#c8402f'], [0.4, '#7fae3f'], [0.35, '#d9a83a']] as const) k.add(BLOB, c, { x, y: 0.97, z: 0.1 + (x - 0.33), sx: 0.13, sy: 0.13, sz: 0.13 });
  k.add(CYL8, '#3f7f5c', { x: -0.5, y: 0.8, z: -0.12, sx: 0.12, sy: 0.32, sz: 0.12 });
  for (const z of [-0.2, 0.22]) k.add(CYL8, '#4f86b0', { x: -0.2, y: 0.8, z, sx: 0.1, sy: 0.1, sz: 0.1 });
}

/** Firewood stacked between two stakes, with an axe in the block beside it. */
export function woodpile(k: Kit, rand: () => number) {
  for (let r = 0; r < 4; r++)
    for (let i = 0; i < 7 - (r % 2); i++) {
      const at = { x: (i - 3 + (r % 2) / 2) * 0.27, y: 0.14 + r * 0.23, z: -0.4 };
      k.add(CYL8, rand() < 0.5 ? '#6b4a33' : '#7d5a3e', { ...at, rx: Math.PI / 2, sx: 0.26, sy: 0.8, sz: 0.26 });
      k.add(CYL8, '#d6b384', { ...at, z: 0.39, rx: Math.PI / 2, sx: 0.21, sy: 0.03, sz: 0.21 });
    }
  for (const x of [-1.05, 1.05]) k.add(BOX, '#5a3d2a', { x, y: -0.2, sx: 0.09, sy: 1.35, sz: 0.09 });
  k.add(CYL8, '#6b4a33', { x: 1.9, y: -0.1, z: 0.3, sx: 0.62, sy: 0.55, sz: 0.62 });
  k.add(CYL8, '#d6b384', { x: 1.9, y: 0.45, z: 0.3, sx: 0.54, sy: 0.02, sz: 0.54 });
  k.add(SLAB, '#b98f5c', { x: 2.05, y: 0.8, z: 0.3, rz: -0.6, sx: 0.06, sy: 0.75, sz: 0.06 });
  k.add(SLAB, '#aab2b8', { x: 1.87, y: 0.53, z: 0.3, rz: -0.6, sx: 0.28, sy: 0.14, sz: 0.05 });
}

/** A line of lamps from one pole to another, `h` up. `g` takes the bulbs, which only light things up after dark. */
export function lampLine(k: Kit, g: Kit, from: THREE.Vector3, to: THREE.Vector3, h: number, glow: Col, dusk: boolean) {
  for (const p of [from, to]) k.add(CYL8, '#6b4a33', { x: p.x, y: p.y - 0.4, z: p.z, sx: 0.12, sy: h + 0.45, sz: 0.12 });
  const at = (u: number) => from.clone().lerp(to, u).add(new THREE.Vector3(0, h - 0.9 * 4 * u * (1 - u), 0));
  const n = Math.max(6, Math.round(from.distanceTo(to) / 1.1));
  for (let i = 0; i < n; i++) {
    k.tube(LINE, '#3a3d42', at(i / n), at((i + 1) / n), 0.035);
    const p = at((i + 0.5) / n);
    g.add(BLOB, glow, { x: p.x, y: p.y - 0.12, z: p.z, sx: 0.17, sy: 0.22, sz: 0.17 });
  }
  if (dusk) for (const u of [0.25, 0.75]) g.lamp(at(u).x, at(u).y, at(u).z, LANTERN);
}

/** The cloth of a parasol `wide` across, its edge at y = 0: eight panels by turns, the hem hanging down from each. */
export function parasol(k: Kit, [a, b]: readonly [Col, Col], wide: number) {
  const n = 8;
  const panel = (i: number) => lit({ of: 'canvas', color: i % 2 ? b : a });
  k.cover('canvas', new THREE.ConeGeometry(0.5, 1, n).translate(0, 0.5, 0), (x, _y, z) => panel(Math.floor((Math.atan2(x, z) / (2 * Math.PI) + 1) * n + 0.001) % n), { sx: wide, sy: wide * 0.214, sz: wide });
  for (let i = 0; i < n; i++) {
    const turn = ((i + 0.5) / n) * Math.PI * 2;
    const out = (wide / 2) * Math.cos(Math.PI / n);
    k.cover('canvas', SLAB, panel(i), { x: Math.sin(turn) * out, y: -0.08, z: Math.cos(turn) * out, ry: turn, sx: wide * Math.sin(Math.PI / n), sy: 0.18, sz: 0.03 });
  }
  k.add(BLOB, '#e8e2d4', { y: wide * 0.228, sx: 0.12, sy: 0.14, sz: 0.12 });
}

/** A round café table with two chairs under a striped parasol, a coffee and a slice of cake on it. */
export function cafeTable(k: Kit, rand: () => number, [a, b]: readonly [Col, Col]) {
  const iron = '#2b2e36';
  k.add(CYL12, iron, { y: -0.02, sx: 0.6, sy: 0.06, sz: 0.6 });
  k.add(CYL8, '#e8e2d4', { y: 0, sx: 0.07, sy: 2.75, sz: 0.07 });
  k.add(CYL12, '#efe9dc', { y: 0.72, sx: 1.05, sy: 0.05, sz: 1.05 });
  k.add(CYL12, iron, { y: 0.69, sx: 1.08, sy: 0.04, sz: 1.08 });
  k.push(0, 2.12, 0);
  parasol(k, [a, b], 2.9);
  k.pop();
  for (const s of [-1, 1]) {
    k.push(s * 0.92, 0, (rand() - 0.5) * 0.3, s * -1.57 + (rand() - 0.5) * 0.5);
    k.add(CYL12, '#b98f5c', { y: 0.45, sx: 0.46, sy: 0.05, sz: 0.46 });
    for (const x of [-0.17, 0.17]) for (const z of [-0.16, 0.16]) k.add(BOX, iron, { x, z, y: -0.05, sx: 0.035, sy: 0.52, sz: 0.035 });
    k.add(new THREE.TorusGeometry(0.2, 0.02, 4, 10, Math.PI), iron, { y: 0.78, z: -0.2 });
    for (const x of [-0.2, 0, 0.2]) k.add(BOX, iron, { x, y: 0.48, z: -0.2, sx: 0.035, sy: x ? 0.32 : 0.5, sz: 0.035 });
    k.pop();
    // each with a cup
    k.add(CYL12, '#ffffff', { x: s * 0.26, y: 0.77, z: 0.12 * s, sx: 0.2, sy: 0.015, sz: 0.2 });
    k.add(cyl(8, 0.62), '#ffffff', { x: s * 0.26, y: 0.78, z: 0.12 * s, sx: 0.1, sy: 0.09, sz: 0.1 });
    k.add(CYL8, '#5a3524', { x: s * 0.26, y: 0.862, z: 0.12 * s, sx: 0.1, sy: 0.012, sz: 0.1 });
  }
  k.add(CYL12, '#cfe0e6', { x: 0.05, y: 0.77, z: -0.22, sx: 0.28, sy: 0.015, sz: 0.28 });
  k.add(BOX, pick(rand, ['#e8a24a', '#7a4530', '#d9687a']), { x: 0.05, y: 0.785, z: -0.22, ry: 0.5, sx: 0.12, sy: 0.09, sz: 0.17 });
}

/** A folding board with today's specials chalked on it. */
export function chalkboard(k: Kit) {
  for (const s of [-1, 1]) {
    k.push(0, 0.5, s * 0.17, 0, -s * 0.28);
    k.add(SLAB, '#8a5f3c', { sx: 0.72, sy: 1.1, sz: 0.05 });
    k.add(SLAB, '#2c3a35', { y: 0.03, z: s * 0.012, sx: 0.6, sy: 0.86, sz: 0.05 });
    for (const [y, w, c] of [[0.32, 0.4, '#f2d27a'], [0.16, 0.46, '#f4f1e8'], [0.03, 0.36, '#f4f1e8'], [-0.1, 0.42, '#f4f1e8'], [-0.25, 0.24, '#e98bb0']] as const) k.add(SLAB, c, { y, z: s * 0.022, sx: w, sy: 0.05, sz: 0.05 });
    k.pop();
  }
}

const POST = cyl(8, 0.32);
/** An iron lamppost with a glass lantern. `glow` is the kit its glass goes into. */
export function streetLamp(k: Kit, glow: Kit, x: number, y: number, z: number, dusk: boolean) {
  k.add(cyl(8, 0.4), IRON, { x, y, z, sx: 0.36, sy: 0.7, sz: 0.36 });
  k.add(POST, IRON, { x, y: y + 0.7, z, sx: 0.17, sy: 2.95, sz: 0.17 });
  k.add(SLAB, IRON, { x, y: y + 3.2, z, sx: 0.62, sy: 0.05, sz: 0.05 });
  k.add(cyl(4, 0.62), IRON, { x, y: y + 3.62, z, sx: 0.24, sy: 0.1, sz: 0.24 });
  glow.add(cyl(4, 0.72), dusk ? '#ffd98a' : '#f7f0d8', { x, y: y + 3.72, z, sx: 0.34, sy: 0.55, sz: 0.34 });
  if (dusk) glow.lamp(x, y + 4, z, LAMPPOST);
  k.add(new THREE.ConeGeometry(0.5, 1, 4).translate(0, 0.5, 0), IRON, { x, y: y + 4.27, z, sx: 0.66, sy: 0.3, sz: 0.66 });
  k.add(BLOB, IRON, { x, y: y + 4.6, z, sx: 0.12, sy: 0.12, sz: 0.12 });
}
