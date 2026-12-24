/** Old stone: walls of coursed blocks, pointed arches, battlements and ivy, and the castle and abbey built of them. */
import * as THREE from 'three';
import { SPAN_M } from './coverings';
import { BOX, CONE4, CYL12, cyl, Kit, ROCK, shade, SLAB, type Col } from './kit';
import { spire } from './roofs';
import type { Ground } from './fields';

const STONE = '#a2988a';
const DARK = '#8a8174';
const IVY = ['#3f6b34', '#4d7c3a', '#5c8a42', '#355a2e'];
const lit = (c: Col) => shade(c, 1.3);

/** Lays the picture over a shape in meters: each face from the side it looks to most. */
function coursed(g: THREE.BufferGeometry, y0 = 0) {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.computeVertexNormals();
  const [p, n] = [flat.getAttribute('position'), flat.getAttribute('normal')];
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i) + y0, p.getZ(i)];
    const [a, b, c] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    uv.set(b > a && b > c ? [x / SPAN_M, z / SPAN_M] : a > c ? [z / SPAN_M, y / SPAN_M] : [x / SPAN_M, y / SPAN_M], i * 2);
  }
  flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return flat;
}

interface Spot {
  x?: number;
  y?: number;
  z?: number;
  ry?: number;
}
/** a block of wall on y, w × h × d */
export function block(k: Kit, color: Col, w: number, h: number, d: number, { y = 0, ...at }: Spot = {}) {
  k.cover('stone', coursed(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), y), lit(color), { y, ...at });
}
/** a round tower's wall, `foot` across at the bottom */
export function drum(k: Kit, color: Col, wide: number, h: number, { y = 0, ...at }: Spot = {}, foot = wide, sides = 18) {
  const g = new THREE.CylinderGeometry(wide / 2, foot / 2, h, sides, 1).translate(0, h / 2, 0);
  const uv = g.getAttribute('uv');
  const round = Math.max(1, Math.round((Math.PI * wide) / SPAN_M));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * round, (uv.getY(i) * h + y) / SPAN_M);
  k.cover('stone', g, lit(color), { y, ...at });
}

/** a pointed arch `w` wide, its sides upright to `spring`, from the bottom `y0`: half of it, from the bottom to the point */
function halfArch(w: number, spring: number): [number, number][] {
  // each side is an arc round the foot of the other
  return [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => {
    const a = (t * Math.PI) / 3;
    return [-w / 2 + w * (1 - Math.cos(a)), spring + w * Math.sin(a)];
  });
}
/** how high a pointed arch reaches above its spring */
const RISE = Math.sin(Math.PI / 3);
function archPath(w: number, y0: number, spring: number) {
  const left = halfArch(w, spring);
  const pts = [[-w / 2, y0], ...left, ...left.slice(0, -1).reverse().map(([x, y]) => [-x, y]), [w / 2, y0]];
  return pts.map(([x, y]) => new THREE.Vector2(x, y));
}

/** A wall that faces +z, `t` thick, with this outline and pointed or round openings through it. */
function pierced(k: Kit, color: Col, outline: [number, number][], holes: THREE.Vector2[][], t: number, at: Spot = {}) {
  const s = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
  s.holes = holes.map((h) => new THREE.Path(h));
  k.cover('stone', coursed(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).translate(0, 0, -t / 2)), lit(color), at);
}

/** the molding round an arch, on both faces of a wall `t` thick */
function molding(k: Kit, color: Col, w: number, spring: number, t: number, from = spring) {
  const side = halfArch(w + 0.24, spring);
  const pts = [[-w / 2 - 0.12, from], ...side].map(([x, y]) => new THREE.Vector3(x, y, 0));
  for (const s of [-1, 1])
    for (const z of [-1, 1])
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]].map((v) => new THREE.Vector3(v.x * s, v.y, (z * t) / 2));
        if (a.distanceTo(b) > 0.05) k.tube(BOX, color, a, b, 0.26);
      }
}

/** a narrow slit of a window in a wall that faces +z */
function slit(k: Kit, g: Kit, glow: Col, h = 1.5) {
  k.add(SLAB, shade(STONE, 1.16), { sx: 1.1, sy: h + 0.5, sz: 0.2 });
  k.add(CONE4, shade(STONE, 1.16), { y: h / 2 + 0.25, sx: 1.1, sy: 0.5, sz: 0.2 });
  g.add(SLAB, glow, { z: 0.09, sx: 0.42, sy: h, sz: 0.06 });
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
    k.add(i % 3 ? SLAB : ROCK, shade(rand() < 0.5 ? STONE : DARK, 0.92 + rand() * 0.2), { x, y: ground(x, z) + s * 0.12, z, rx: (rand() - 0.5) * 0.9, ry: rand() * 3, rz: (rand() - 0.5) * 0.9, sx: s * 1.5, sy: s * 0.75, sz: s });
  }
}

/** a parapet with gaps along a wall top `long` m along x, facing +z, held out on little brackets */
function battlement(k: Kit, color: Col, long: number, brackets = true) {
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

export function castle({ k, g, ground, base, rand, glow }: Site) {
  // ---- the keep
  const ky = base(0, -6, 10);
  k.push(0, ky, -6);
  g.push(0, ky, -6);
  block(k, STONE, 10, 21, 10, { y: -5 });
  block(k, DARK, 11, 6.4, 11, { y: -5 });
  k.add(SLAB, shade(STONE, 1.2), { y: 1.45, sx: 10.7, sy: 0.24, sz: 10.7 });
  k.add(SLAB, shade(STONE, 1.2), { y: 9, sx: 10.35, sy: 0.26, sz: 10.35 });
  // square turrets on its corners
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      block(k, STONE, 2.5, 23.4, 2.5, { x: a * 4.7, y: -5, z: b * 4.7 });
      for (let s = 0; s < 4; s++) {
        k.push(a * 4.7, 18.4, b * 4.7, (s * Math.PI) / 2);
        for (const x of [-0.95, 0.95]) block(k, STONE, 0.8, 0.9, 0.45, { x, z: 1.15 });
        k.pop();
      }
    }
  for (let s = 0; s < 4; s++) {
    const ry = (s * Math.PI) / 2;
    k.push(Math.sin(ry) * 5.1, 16, Math.cos(ry) * 5.1, ry);
    battlement(k, STONE, 7);
    k.pop();
    for (const [x, y] of [[-2, 6], [2, 6], [-2, 12], [2, 12]]) {
      const [c, n] = [Math.cos(ry), Math.sin(ry)];
      for (const kit of [k, g]) kit.push(x * c + n * 5.02, y, -x * n + c * 5.02, ry);
      slit(k, g, glow);
      for (const kit of [k, g]) kit.pop();
    }
  }
  // the door at the top of some steps
  k.push(0, 0, 5.5);
  pierced(k, shade(STONE, 1.12), [[-1.7, -0.5], [1.7, -0.5], [1.7, 4.4], [-1.7, 4.4]], [archPath(2, 0.9, 2)], 0.5);
  k.add(BOX, '#4a3324', { y: 0.9, z: -0.1, sx: 2, sy: 2.7, sz: 0.16 });
  for (const x of [-0.5, 0, 0.5]) k.add(BOX, '#35241a', { x, y: 0.9, z: 0.0, sx: 0.06, sy: 2.6, sz: 0.06 });
  for (let i = 0; i < 4; i++) block(k, DARK, 3, 3 - i * 0.01, 0.55, { y: 0.9 - i * 0.28 - 3, z: 0.4 + i * 0.5 });
  k.pop();
  // its flag
  k.add(cyl(6), '#2b2e36', { y: 16, sx: 0.16, sy: 7, sz: 0.16 });
  k.add(SLAB, '#c0392b', { x: 0.8, y: 22, ry: 0.12, sx: 1.6, sy: 1.6, sz: 0.06 });
  for (const s of [-1, 1]) k.add(SLAB, '#c0392b', { x: 2.1, y: 22 + s * 0.42, ry: -0.15, rz: s * -0.1, sx: 1.4, sy: 0.7, sz: 0.06 });
  k.pop();
  g.pop();

  // ---- round towers: one with a slate roof, one broken off, one with battlements
  const towers: [number, number, number][] = [[-15, 6, 12], [14, 8, 9], [-4, 16, 7.5]];
  towers.forEach(([x, z, h], i) => {
    const y = base(x, z, 7);
    const color = i === 1 ? DARK : STONE;
    k.push(x, y, z);
    g.push(x, y, z);
    drum(k, color, 7, h + 4, { y: -4 });
    drum(k, DARK, 7.05, 4.6, { y: -3 }, 9);
    k.add(cyl(18), shade(STONE, 1.2), { y: h * 0.62, sx: 7.3, sy: 0.24, sz: 7.3 });
    if (i === 1) {
      // what's left of its rim, highest at the back
      k.add(cyl(18), '#57504a', { y: h, sx: 6.2, sy: 0.05, sz: 6.2 });
      for (let j = 0; j < 14; j++) {
        const a = (j / 14) * Math.PI * 2;
        const up = Math.max(0.15, 1.5 - Math.sin(a) * 1.7 + (rand() - 0.5) * 1.3);
        block(k, color, 1.6, up, 0.8, { x: Math.cos(a) * 3.08, y: h - 0.05, z: Math.sin(a) * 3.08, ry: Math.PI / 2 - a });
      }
    } else {
      drum(k, color, 8, 1, { y: h - 0.2 }, 7);
      if (i === 0) {
        drum(k, color, 7.4, 0.9, { y: h + 0.8 });
        spire(k, { of: 'slate', color: '#55607a' }, { wide: 9, h: 7, sides: 16, y: h + 1.6 });
        k.add(cyl(6), '#2b2e36', { y: h + 8.3, sx: 0.12, sy: 2.2, sz: 0.12 });
        k.add(SLAB, '#d4a73a', { x: 0.75, y: h + 10, sx: 1.4, sy: 0.7, sz: 0.05 });
      } else
        for (let j = 0; j < 10; j++) {
          const a = (j / 10) * Math.PI * 2;
          block(k, color, 1.35, 1, 0.6, { x: Math.cos(a) * 3.65, y: h + 0.8, z: Math.sin(a) * 3.65, ry: Math.PI / 2 - a });
        }
    }
    for (const a of [-0.7, 0.35, 1.4]) {
      for (const kit of [k, g]) kit.push(Math.sin(a) * 3.47, h * (a > 0 && a < 1 ? 0.78 : 0.42), Math.cos(a) * 3.47, a);
      slit(k, g, glow, 1.2);
      for (const kit of [k, g]) kit.pop();
    }
    k.pop();
    g.pop();
  });

  // ---- the walls between them, with a walk along the top
  const wall = (a: [number, number], b: [number, number], h: number, color: Col, ends = 0) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [mx, mz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const ry = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    const y = Math.min(ground(...a), ground(...b), ground(mx, mz));
    k.push(mx, y, mz, ry);
    block(k, color, long, h + 3, 1.6, { y: -3 });
    block(k, DARK, long, 3.9, 2.2, { y: -3 });
    k.push(0, h, 0.65);
    battlement(k, color, long - ends, false);
    k.pop();
    k.pop();
    return { y, ry };
  };
  wall([-15, 6], [-5, -1], 6, STONE);
  wall([5, -1], [9, 4], 6, STONE);
  wall([-15, 6], [-9, 13], 5, DARK);
  // broken off where the wall has fallen
  const stub = base(9.6, 4.8, 2);
  for (let i = 0; i < 3; i++) block(k, STONE, 0.9, 7.4 - i * 1.7, 1.6, { x: 9.2 + i * 0.55, y: stub - 3, z: 4.3 + i * 0.7, ry: -0.9 });
  // the gate, in the wall nearest the road
  const [from, to]: [number, number][] = [[-1, 17], [14, 8]];
  const along = (t: number): [number, number] => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
  wall(from, along(0.34), 4, STONE);
  const { ry } = wall(along(0.66), to, 4, STONE);
  const [gx, gz] = along(0.5);
  const gy = base(gx, gz, 5);
  k.push(gx, gy, gz, ry);
  g.push(gx, gy, gz, ry);
  const front: [number, number][] = [[-2.1, -3], [2.1, -3], [2.1, 6.6], [-2.1, 6.6]];
  for (const z of [-1.3, 1.3]) pierced(k, STONE, front, [archPath(2.6, -0.5, 1.9)], 0.7, { z });
  for (const s of [-1, 1]) {
    block(k, DARK, 1.5, 11, 3.8, { x: s * 2.5, y: -3 });
    for (const z of [-1.4, 0, 1.4]) block(k, STONE, 1.6, 0.95, 0.85, { x: s * 2.5, y: 8, z });
  }
  block(k, STONE, 3.6, 2.4, 2.2, { y: 4.3 });
  k.push(0, 6.6, 1.35);
  battlement(k, STONE, 3.5);
  k.pop();
  k.push(0, 0, 1.7);
  molding(k, shade(STONE, 1.2), 2.6, 1.9, 0.1, 0);
  k.pop();
  // a portcullis, half raised
  for (let x = -1.1; x <= 1.15; x += 0.44) k.add(BOX, '#2f2b2a', { x, y: 1.7, z: 1.1, sx: 0.12, sy: 2.6, sz: 0.12 });
  for (const y of [2.1, 2.8, 3.5]) k.add(BOX, '#2f2b2a', { y, z: 1.1, sx: 2.5, sy: 0.12, sz: 0.1 });
  for (const s of [-1, 1]) {
    k.add(SLAB, '#c0392b', { x: s * 2.5, y: 5.6, z: 1.98, sx: 0.85, sy: 2.6, sz: 0.06 });
    k.add(SLAB, '#d4a73a', { x: s * 2.5, y: 5.9, z: 2.02, rz: Math.PI / 4, sx: 0.4, sy: 0.4, sz: 0.05 });
  }
  k.pop();
  g.pop();

  // ---- ivy, and what's fallen
  const onTower = (x: number, z: number, a: number) => k.push(x + Math.sin(a) * 3.5, base(x, z, 7), z + Math.cos(a) * 3.5, a);
  onTower(-15, 6, 0.1);
  ivy(k, rand, 5, 7, 60, 3.5);
  k.pop();
  k.push(-3, ky + 1.4, -0.95);
  ivy(k, rand, 2.2, 3.4, 26);
  k.pop();
  onTower(14, 8, 0.3);
  ivy(k, rand, 5, 5.4, 56, 3.5);
  k.pop();
  rubble(k, ground, rand, 20, () => [9 + rand() * 5, 3.5 + rand() * 4]);
}

/** A ruined abbey: an arcade of tall pointed windows, half fallen on the road side, and a west front still standing. */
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
  const rose = Array.from({ length: 20 }, (_, i) => new THREE.Vector2(Math.cos((i / 20) * Math.PI * 2) * 1.05, 10.7 + Math.sin((i / 20) * Math.PI * 2) * 1.05));
  pierced(k, STONE, [[-5.1, -3], [5.1, -3], [5.1, 10], [2.2, 12.3], [1.7, 12.9], [0.9, 13.3], [0, 14.1], [-5.1, 10]], [archPath(2, -0.4, 1.7), archPath(3, 4.1, 6.1), rose], 1.2);
  molding(k, pale, 2, 1.7, 1.2, -0.3);
  molding(k, pale, 3, 6.1, 1.2, 4.1);
  k.add(SLAB, pale, { y: 4.05, sx: 3.6, sy: 0.24, sz: 1.6 });
  for (const x of [-0.5, 0.5]) k.add(BOX, pale, { x, y: 4.1, sx: 0.17, sy: 3.2, sz: 0.24 });
  k.add(new THREE.TorusGeometry(1.08, 0.15, 5, 20), pale, { y: 10.7, z: 0.6 });
  k.add(new THREE.TorusGeometry(1.08, 0.15, 5, 20), pale, { y: 10.7, z: -0.6 });
  k.add(new THREE.TorusGeometry(0.32, 0.08, 4, 10), pale, { y: 10.7 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.tube(BOX, pale, new THREE.Vector3(Math.cos(a) * 0.32, 10.7 + Math.sin(a) * 0.32, 0), new THREE.Vector3(Math.cos(a) * 1.06, 10.7 + Math.sin(a) * 1.06, 0), 0.12);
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
