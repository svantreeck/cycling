/** Old stone: walls of coursed blocks, pointed arches, battlements and ivy, and the ruined abbey built of them. */
import * as THREE from 'three/webgpu';
import { BOX, CONE4, CYL12, cyl, Kit, ROCK, shade, SLAB, type Col } from './kit';
import { rose } from './openings';
import { hewn } from './rocks';
import { block, drum, face, fitted, type Spot } from './walls';
import type { Ground } from './fields';

const STONE = '#a2988a';
const DARK = '#8a8174';
const IVY = ['#3f6b34', '#4d7c3a', '#5c8a42', '#355a2e'];
/** a pointed arch `w` wide, its sides upright to `spring`, from the bottom `y0`: half of it, from the bottom to the point */
function halfArch(w: number, spring: number): [number, number][] {
  // each side is an arc round the foot of the other
  return [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => {
    const a = (t * Math.PI) / 3;
    return [-w / 2 + w * (1 - Math.cos(a)), spring + w * Math.sin(a)];
  });
}
/** how high a pointed arch reaches above its spring */
export const RISE = Math.sin(Math.PI / 3);
export function archPath(w: number, y0: number, spring: number) {
  const left = halfArch(w, spring);
  const pts = [[-w / 2, y0], ...left, ...left.slice(0, -1).reverse().map(([x, y]) => [-x, y]), [w / 2, y0]];
  return pts.map(([x, y]) => new THREE.Vector2(x, y));
}

/** A wall that faces +z, `t` thick, with this outline and pointed or round openings through it. */
export function pierced(k: Kit, color: Col, outline: [number, number][], holes: THREE.Vector2[][], t: number, at: Spot = {}) {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  s.holes.push(...holes.map((h) => new THREE.Path(h)));
  face(k, { of: 'stone', color }, fitted(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).translate(0, 0, -t / 2)), at);
}

/** the molding round an arch, on both faces of a wall `t` thick */
export function molding(k: Kit, color: Col, w: number, spring: number, t: number, from = spring) {
  const side = halfArch(w + 0.24, spring);
  const pts = [[-w / 2 - 0.12, from], ...side].map(([x, y]) => new THREE.Vector3(x, y, 0));
  for (const s of [-1, 1])
    for (const z of [-1, 1])
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]].map((v) => new THREE.Vector3(v.x * s, v.y, (z * t) / 2));
        if (a.distanceTo(b) > 0.05) k.tube(BOX, color, a, b, 0.26);
      }
}

/** ivy up a wall that faces +z, from its foot at the origin; `round` is the radius of a tower's wall */
export function ivy(k: Kit, rand: () => number, w: number, h: number, n = 42, round = 0) {
  for (let i = 0; i < n; i++) {
    // thick at the foot, a few arms higher up
    const up = rand() ** 1.5;
    const arm = Math.floor(rand() * 3) - 1;
    const x = (arm * 0.3 + (rand() - 0.5) * (0.7 - up * 0.45)) * w;
    const s = (0.8 + rand() * 0.6) * (1.15 - up * 0.45);
    // a tower's foot spreads, and its wall curves away
    const y = up * h * (arm ? 0.72 : 1);
    const r = round + Math.max(0, 1.6 - y) * 0.62;
    const a = round ? x / round : 0;
    const at = round ? { x: Math.sin(a) * r, z: Math.cos(a) * r - round, ry: a } : { x, z: 0.04 };
    k.add(ROCK, IVY[Math.floor(rand() * 4)], { ...at, y, sx: s, sy: s * (0.8 + rand() * 0.4), sz: 0.36 });
  }
}

/** fallen blocks lying about */
function rubble(k: Kit, ground: Ground, rand: () => number, n: number, spot: () => [number, number]) {
  for (let i = 0; i < n; i++) {
    const [x, z] = spot();
    const s = 0.5 + rand() * 0.8;
    hewn(k, i % 3 ? SLAB : ROCK, shade(rand() < 0.5 ? STONE : DARK, 0.92 + rand() * 0.2), { x, y: ground(x, z) + s * 0.12, z, rx: (rand() - 0.5) * 0.9, ry: rand() * 3, rz: (rand() - 0.5) * 0.9, sx: s * 1.5, sy: s * 0.75, sz: s }, i % 4 ? 0 : 0.25);
  }
}

/** a parapet with gaps along a wall top `long` m along x, facing +z, held out on little brackets */
export function battlement(k: Kit, color: Col, long: number, brackets = true) {
  block(k, color, long, 0.55, 0.6);
  const n = Math.max(2, Math.round(long / 1.7));
  const step = long / n;
  for (let i = 0; i < n; i++) {
    const x = -long / 2 + (i + 0.5) * step;
    block(k, color, step * 0.58, 0.95, 0.6, { x, y: 0.55 });
    k.add(SLAB, shade(color, 1.22), { x, y: 1.54, sx: step * 0.66, sy: 0.14, sz: 0.72 });
    if (brackets) for (const e of [-0.25, 0.25]) k.add(SLAB, shade(color, 1.1), { x: x + e * step, y: -0.22, z: -0.02, sx: 0.32, sy: 0.44, sz: 0.5 });
  }
}

export interface Site {
  k: Kit;
  g: Kit;
  ground: Ground;
  /** the lowest ground under a square `w` wide */
  base: (x: number, z: number, w: number) => number;
  rand: () => number;
  /** the color of its windows */
  glow: Col;
}

export function abbey({ k, ground, base, rand }: Site) {
  const half = 4.5;
  const pale = shade(STONE, 1.18);
  for (const side of [-1, 1]) {
    const z = side * half;
    const piers: { x: number; y: number; h: number }[] = [];
    for (let i = 0; i <= 6; i++) {
      const x = -12 + i * 4;
      const h = i === 0 ? 10 : side < 0 ? (i < 5 ? 9.4 + rand() : 3.5 + rand() * 3) : 2.5 + rand() * 7.5;
      const y = base(x, z, 1.6);
      k.push(x, y, z);
      drum(k, STONE, 1.25, h + 3, { y: -3 }, 1.25, 8);
      block(k, DARK, 1.8, 3.7, 1.8, { y: -3 });
      if (h > 6) k.add(cyl(8, 0.62), pale, { y: 5.5, sx: 1.5, sy: 0.5, sz: 1.5 });
      // a buttress outside, stepping in as it rises
      if (h > 3.4) {
        block(k, STONE, 1, 3 + h * 0.5, 1.7, { y: -3, z: side * 1.2 });
        block(k, STONE, 0.85, 3 + h * 0.82, 0.9, { y: -3, z: side * 0.95 });
        k.add(SLAB, shade(STONE, 1.02), { y: h * 0.5 + 0.02, z: side * 1.62, rx: side * 0.75, sx: 1.04, sy: 0.12, sz: 0.95 });
      }
      k.pop();
      piers.push({ x, y, h });
    }
    for (let i = 0; i < 6; i++) {
      const [a, b] = [piers[i], piers[i + 1]];
      const y = Math.min(a.y, b.y);
      const reach = Math.min(a.y + a.h, b.y + b.h) - y;
      k.push(a.x + 2, y, z);
      // the broken top of the wall, from pier to pier
      const top = (h: number, rough: number) => [2, 1.2, 0.4, -0.4, -1.2, -2].map((x): [number, number] => [x, h + (rand() - 0.5) * rough]);
      if (reach < 8.2) {
        pierced(k, DARK, [[-2, -3], [2, -3], ...top(1.7, 1.1)], [], 0.95);
      } else {
        const spring = 5.5;
        pierced(k, STONE, [[-2, -3], [2, -3], ...top(Math.max(reach, spring + 2.6 * RISE + 0.9), 0.7)], [archPath(2.6, 1.5, spring)], 0.9);
        molding(k, pale, 2.6, spring, 0.9, 1.5);
        k.add(SLAB, pale, { y: 1.5, sx: 2.8, sy: 0.2, sz: 1.3 });
        // the bars of its window are still there in some
        if (rand() < 0.6) {
          k.add(BOX, pale, { y: 1.5, sx: 0.2, sy: spring - 0.6, sz: 0.24 });
          for (const s of [-1, 1]) {
            const pts = halfArch(1.25, spring - 0.9);
            for (const m of [-1, 1]) for (let j = 1; j < pts.length; j++) k.tube(BOX, pale, new THREE.Vector3(s * 0.65 + m * pts[j - 1][0], pts[j - 1][1], 0), new THREE.Vector3(s * 0.65 + m * pts[j][0], pts[j][1], 0), 0.16);
          }
        }
      }
      k.pop();
    }
  }

  // ---- the west front: a door, a tall window over it and a rose in the gable
  const wy = base(-12, 0, 9);
  k.push(-12, wy, 0, Math.PI / 2);
  const round = Array.from({ length: 20 }, (_, i) => new THREE.Vector2(Math.cos((i / 20) * Math.PI * 2) * 1.05, 10.7 + Math.sin((i / 20) * Math.PI * 2) * 1.05));
  pierced(k, STONE, [[-5.1, -3], [5.1, -3], [5.1, 10], [2.2, 12.3], [1.7, 12.9], [0.9, 13.3], [0, 14.1], [-5.1, 10]], [archPath(2, -0.4, 1.7), archPath(3, 4.1, 6.1), round], 1.2);
  molding(k, pale, 2, 1.7, 1.2, -0.3);
  molding(k, pale, 3, 6.1, 1.2, 4.1);
  k.add(SLAB, pale, { y: 4.05, sx: 3.6, sy: 0.24, sz: 1.6 });
  for (const x of [-0.5, 0.5]) k.add(BOX, pale, { x, y: 4.1, sx: 0.17, sy: 3.2, sz: 0.24 });
  for (const ry of [0, Math.PI]) {
    k.push(0, 10.7, 0, ry);
    k.push(0, 0, 0.6);
    rose(k, null, 1.08, pale);
    k.pop();
    k.pop();
  }
  for (const s of [-1, 1]) {
    block(k, DARK, 1.7, 9, 2.2, { x: s * 5.2, y: -3 });
    block(k, STONE, 1.4, 14, 1.7, { x: s * 5.2, y: -3 });
    k.add(CONE4, pale, { x: s * 5.2, y: 11, sx: 1.5, sy: 2.6, sz: 1.5 });
    k.add(SLAB, pale, { x: s * 5.2, y: 11, sx: 1.7, sy: 0.24, sz: 2 });
  }
  k.pop();

  // ---- the east end has fallen to a stub; columns and blocks lie in the grass, and flagstones show through it
  const ey = base(12, 0, 9);
  k.push(12, ey, 0, Math.PI / 2);
  pierced(k, DARK, [[-4.5, -3], [4.5, -3], [4.5, 2.6], [3, 2.2], [2.2, 1.2], [0.6, 1.5], [-0.8, 0.8], [-2.4, 2], [-3.4, 3.2], [-4.5, 3.6]], [], 1.2);
  k.pop();
  for (let x = -10; x < 11; x += 1.7)
    for (let z = -2.6; z < 3; z += 1.7) if (rand() < 0.62) k.add(SLAB, shade(DARK, 0.95 + rand() * 0.25), { x, y: ground(x, z) + 0.02, z, ry: (rand() - 0.5) * 0.1, sx: 1.55, sy: 0.16, sz: 1.55 });
  for (const [x, z, ry] of [[-3, 7.6, 0.3], [4.5, 8.2, -0.5], [6, 1.5, 0.9]])
    for (let i = 0; i < 3; i++) {
      const [dx, dz] = [x + Math.cos(ry) * i * 1.35, z - Math.sin(ry) * i * 1.35];
      k.add(CYL12, i % 2 ? DARK : STONE, { x: dx, y: ground(dx, dz) + 0.42, z: dz, ry, rz: Math.PI / 2, sx: 1.2, sy: 1.15, sz: 1.2 });
    }
  rubble(k, ground, rand, 26, () => [-10 + rand() * 22, 4 + rand() * 4.4]);
  for (const [x, z, ry, w, h] of [[-8, -half + 0.6, 0, 3, 6], [0, -half + 0.6, 0, 3.4, 4.6], [-11.3, 3.6, Math.PI / 2, 2.6, 8], [-4, half + 0.65, 0, 2.6, 3]]) {
    k.push(x, base(x, z, 1), z, ry);
    ivy(k, rand, w, h, 36);
    k.pop();
  }
}
