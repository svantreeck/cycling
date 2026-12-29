/** What the places by the road are built with. Each is drawn in its own measures, its front (+z) to who comes up the road (landmarks.ts). */
import * as THREE from 'three/webgpu';
import type { Covering } from '../coverings';
import { BOX, cyl, shade, SLAB, type Col, type Kit } from '../kit';
import type { Site } from '../stonework';

export interface Yard extends Site {
  dusk: boolean;
  /** what no snow stays on, as it moves about: animals and the like. Elsewhere it's the same as `k`. */
  dry: Kit;
  /** what's painted, all on one sheet (sheets.ts) */
  art: Kit;
  /** What's round, by what covers it: it's smooth. Each shape in it has to know where it is on the covering's picture. */
  round: (of: Covering) => Kit;
  /** Have something turn at (x, y, z), about the way it faces, so many radians a second. */
  turns: (one: Kit, x: number, y: number, z: number, ry: number, speed: number) => void;
  /** Have one of these grow at each of those places: thin, and lit from above like the crops (farmland.ts). Not on low graphics. */
  plants: (one: THREE.BufferGeometry, at: THREE.Matrix4[]) => void;
}

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const [WHITE, WOOD, IRON, TIRE] = ['#f4efe2', '#8a6a4d', '#33363c', '#26272b'];

/** Draw in a frame of its own, in all of these kits. */
export function within(kits: Kit[], x: number, y: number, z: number, ry: number, draw: () => void) {
  for (const kit of kits) kit.push(x, y, z, ry);
  draw();
  for (const kit of kits) kit.pop();
}

/** where a spot in a frame like that is, outside of it */
export const inFrame = (f: { x: number; z: number; ry?: number }, x: number, z: number): { x: number; z: number } => {
  const [c, s] = [Math.cos(f.ry ?? 0), Math.sin(f.ry ?? 0)];
  return { x: f.x + x * c + z * s, z: f.z + z * c - x * s };
};

/** the same shape with its covering's picture turned a quarter: boards that stand upright */
export function upright(g: THREE.BufferGeometry) {
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i));
  return g;
}

/** Wheels of `r`, `wide`, at so far to either side: along x, before the kit's frame turns them. */
export function wheels(k: Kit, r: number, wide: number, half: number, rim: Col, ...xs: number[]) {
  const [tire, hub] = [r, r * 0.55].map((size, i) => new THREE.CylinderGeometry(size, size, wide + i * 0.06, i ? 10 : 18).rotateX(Math.PI / 2));
  for (const x of xs)
    for (const e of [-1, 1]) {
      k.add(tire, TIRE, { x, y: r, z: e * half });
      k.add(hub, rim, { x, y: r, z: e * half });
    }
}

/** Spots from corner to corner, about so far apart, on the ground. */
export function line(ground: Site['ground'], every: number, ...corners: (readonly [x: number, z: number])[]) {
  const out = [V(corners[0][0], ground(...corners[0]), corners[0][1])];
  corners.slice(1).forEach(([x, z], i) => {
    const [x0, z0] = corners[i];
    const n = Math.max(1, Math.round(Math.hypot(x - x0, z - z0) / every));
    for (let j = 1; j <= n; j++) {
      const [px, pz] = [x0 + ((x - x0) * j) / n, z0 + ((z - z0) * j) / n];
      out.push(V(px, ground(px, pz), pz));
    }
  });
  return out;
}

/** rungs between two rails, from one end to the other */
export function rungs(k: Kit, a: THREE.Vector3, b: THREE.Vector3, wide: THREE.Vector3, color: Col = IRON) {
  for (const e of [-0.5, 0.5]) k.tube(BOX, color, a.clone().addScaledVector(wide, e), b.clone().addScaledVector(wide, e), 0.06);
  const n = Math.round(a.distanceTo(b) / 0.55);
  for (let i = 1; i < n; i++) {
    const p = a.clone().lerp(b, i / n);
    k.tube(BOX, color, p.clone().addScaledVector(wide, -0.5), p.clone().addScaledVector(wide, 0.5), 0.045);
  }
}

/** a crate of slats, `long` along x, for whatever `fill` puts in it */
export function crate(k: Kit, x: number, y: number, z: number, tilt: number, fill: (at: (u: number, v: number) => { x: number; y: number; z: number }) => void, long = 0.86, color: Col = '#b8935f') {
  const [deep, high] = [0.6, 0.24];
  k.push(x, y, z, 0, tilt);
  for (const e of [-1, 1]) {
    k.add(BOX, color, { x: (e * long) / 2, sx: 0.05, sy: high, sz: deep });
    k.add(BOX, shade(color, 0.94), { z: (e * deep) / 2, sx: long, sy: high - 0.03, sz: 0.04 });
  }
  k.add(SLAB, shade(color, 0.55), { y: 0.06, sx: long, sy: 0.03, sz: deep });
  fill((u, v) => ({ x: (u - 0.5) * (long - 0.16), y: 0.2, z: (v - 0.5) * (deep - 0.14) }));
  k.pop();
}

/** a pumpkin 1 m across with ribs, that sits on y 0 */
const PUMPKIN = (() => {
  const g = new THREE.SphereGeometry(0.5, 14, 6);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const out = Math.hypot(x, z);
    // in at every other line, and sunk in round its stalk
    const rib = 1 - 0.12 * (Math.round((Math.atan2(x, z) / Math.PI) * 7 + 14) % 2);
    p.setXYZ(i, x * rib, (y * 0.78 - (y > 0 ? 0.16 * (1 - out / 0.5) ** 2 : 0) + 0.38) * 0.98, z * rib);
  }
  g.computeVertexNormals();
  return g;
})();
export function pumpkin(k: Kit, x: number, y: number, z: number, s: number, color: Col = '#dd7a26') {
  k.add(PUMPKIN, color, { x, y, z, ry: x * 7 + z * 3, sx: s, sy: s, sz: s });
  k.add(cyl(5, 0.34), '#6b7a3a', { x, y: y + 0.6 * s, z, rz: 0.3, sx: 0.15 * s, sy: 0.24 * s, sz: 0.15 * s });
}
