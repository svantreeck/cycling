/** A knight's horse, in the colors of its arms from its ears to its fetlocks. It faces +z and stands on y = 0. */
import * as THREE from 'three/webgpu';
import { along, HORSE, type Step } from '../animals';
import { BLOB, CONE4, CONE8, cyl, shade, SLAB, type Col, type Kit } from '../kit';
import { sheets } from './tents';

export interface Trappings {
  coat: Col;
  /** the colors of its cloth, which goes in quarters, and what that's trimmed with */
  a: Col;
  b: Col;
  trim: Col;
}

/** it's this much larger than those in the fields */
export const HORSE_SIZE = 1.34;
/** where its rider sits (m) */
export const SADDLE_M = 1.6 * HORSE_SIZE;
/** where its legs are fixed, and how high: in front, and behind (m) */
export const LEGS = [
  { z: HORSE.legs.front, y: HORSE.legs.fore[0][0] },
  { z: HORSE.legs.back, y: HORSE.legs.hind[0][0] },
].flatMap(({ z, y }) => [-1, 1].map((e) => new THREE.Vector3(e * HORSE.legs.x, y, z).multiplyScalar(HORSE_SIZE)));

/** One of them, down from where it's fixed. */
export function leg(k: Kit, coat: Col) {
  const steps = HORSE.legs.fore;
  const top = steps[0][0];
  const S = HORSE_SIZE;
  k.add(along(steps.map(([y, z, r]) => [y - top, z, r, r]), 7), (_x, y) => (y + top < 0.09 ? '#2b2523' : y + top < 0.4 ? '#f2ede4' : coat), { sx: S, sy: S, sz: S });
}

/** the cloth from its hem up: how high, how wide and how long it is there, and how much it's in folds */
const RINGS: [y: number, wide: number, long: number, folds: number][] = [
  [0.4, 1.16, 1.09, 0.055],
  [0.6, 1.1, 1.05, 0.042],
  [0.98, 1.03, 1.01, 0.018],
  [1.3, 0.96, 0.96, 0],
  [1.52, 0.78, 0.88, 0],
  [1.64, 0.44, 0.76, 0],
  [1.67, 0.02, 0.62, 0],
];
const [HALF_W, HALF_L, MID_Z] = [0.42, 1.03, -0.04];
const ROUND = 32;

/** Its cloth: in quarters over its back, with a hem. */
function caparison(k: Kit, { a, b, trim }: Trappings) {
  const at = (r: number, j: number): [number, number, number] => {
    const [y, wide, long, folds] = RINGS[r];
    const t = (j / ROUND) * Math.PI * 2;
    // rounder than a box, and fuller than an oval
    const [s, c] = [Math.sin(t), Math.cos(t)].map((x) => Math.sign(x) * Math.abs(x) ** 0.78);
    const fold = 1 + folds * Math.sin(j * (Math.PI / 2)) * 1.6;
    return [s * HALF_W * wide * fold, y, MID_Z + c * HALF_L * long * (1 + (fold - 1) * 0.4)];
  };
  const S = HORSE_SIZE;
  const parts = new Map<Col, [number, number, number][][]>();
  for (let r = 0; r + 1 < RINGS.length; r++)
    for (let j = 0; j < ROUND; j++) {
      const color = r === 0 ? trim : j < ROUND / 4 || (j >= ROUND / 2 && j < (ROUND * 3) / 4) ? a : b;
      parts.set(color, [...(parts.get(color) ?? []), [at(r, j), at(r, j + 1), at(r + 1, j + 1), at(r + 1, j)]]);
    }
  for (const [color, quads] of parts) k.add(sheets(...quads), color, { sx: S, sy: S, sz: S });
}

/** All of it but its legs. */
export function charger(k: Kit, o: Trappings) {
  const S = HORSE_SIZE;
  const size = { sx: S, sy: S, sz: S };
  k.add(along(HORSE.body, 9), o.coat, size);
  caparison(k, o);
  // the cloth goes up its neck too, over the mane
  const neck = HORSE.neck.up.map(([y, z, w, h]): Step => [y, z, w * 1.18, h * 1.13]);
  k.add(along(neck, 10), (x) => (x > 0 ? o.a : o.b), size);
  const [y, z] = HORSE.neck.up[HORSE.neck.up.length - 1];
  k.add(new THREE.TorusGeometry(0.105, 0.028, 5, 12), o.trim, { y: (y - 0.05) * S, z: (z - 0.04) * S, rx: 0.75, sx: S, sy: S * 1.35, sz: S });
  k.add(along(HORSE.tail, 6), shade(o.coat, 0.55), size);
  k.push(0, y * S, z * S, 0, HORSE.tilt.up);
  k.add(along(HORSE.head.map(([dz, w, h]) => [0, dz, w * 1.05, h * 1.05]), 9), (_x, _y, dz) => (dz > 0.44 ? shade(o.coat, 0.6) : dz > 0.36 ? o.trim : o.a), size);
  for (const e of [-1, 1]) {
    k.add(CONE4, o.a, { x: e * 0.06 * S, y: 0.12 * S, rx: -0.5, rz: -e * 0.15, sx: 0.08, sy: 0.2, sz: 0.06 });
    // its eyes, in rings of the other color
    k.add(BLOB, o.b, { x: e * 0.1 * S, y: 0.05 * S, z: 0.17 * S, sx: 0.06, sy: 0.1, sz: 0.1 });
    k.add(BLOB, '#1c1a1e', { x: e * 0.115 * S, y: 0.05 * S, z: 0.18 * S, sx: 0.045, sy: 0.065, sz: 0.065 });
  }
  // a plume between its ears
  for (const [dx, tilt] of [[-0.05, -0.75], [0.05, -0.55], [0, -0.95]]) k.add(CONE8, dx ? o.trim : o.b, { x: dx, y: 0.14 * S, z: 0.02, rx: tilt, sx: 0.12, sy: 0.42, sz: 0.1 });
  k.pop();
  // the saddle, high in front and behind, and the reins
  const top = 1.64 * S;
  k.add(SLAB, '#5a3524', { y: top + 0.02, z: -0.08, sx: 0.5, sy: 0.12, sz: 0.74 });
  for (const [dz, h] of [[0.3, 0.3], [-0.46, 0.38]]) {
    k.add(SLAB, '#6f4229', { y: top + h / 2 + 0.03, z: dz, rx: dz > 0 ? 0.2 : -0.2, sx: 0.5, sy: h, sz: 0.09 });
    k.add(SLAB, o.trim, { y: top + h + 0.05, z: dz * 1.1, rx: dz > 0 ? 0.2 : -0.2, sx: 0.52, sy: 0.05, sz: 0.11 });
  }
  for (const e of [-1, 1]) k.tube(cyl(4), '#4a3024', new THREE.Vector3(e * 0.12, y * S - 0.36, (z + 0.36) * S), new THREE.Vector3(e * 0.16, top + 0.5, 0.36), 0.035);
}
