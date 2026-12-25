/** What people wear and carry for their work, so you can tell a priest from a lumberjack. Drawn over the egg (egg.ts), one unit tall and facing +z. */
import * as THREE from 'three/webgpu';
import { NECK, reach, slice } from './egg';
import type { Ends } from './farParts';
import { BLOB, CONE4, cyl, CYL12, CYL8, Kit, ROCK, SLAB, type Col } from './kit';

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const POLE = cyl(5);
const BRIM = cyl(16);

/** a garment round the body, open at the front by `gap` radians each way */
const coat = (k: Kit, color: Col, from: number, to: number, grow = 1.05, gap = 0) => k.add(slice(from, to, 9, grow, [gap, Math.PI * 2 - gap * 2]), color);
/** something across the front, `half` radians each way */
const front = (k: Kit, color: Col, from: number, to: number, half: number, grow = 1.05, mid = 0) => k.add(slice(from, to, 8, grow, [mid - half, half * 2]), color);
/** close over the hair */
const cap = (k: Kit, color: Col) => k.add(slice(0.8, 1, 4, 1.3).translate(0, -0.8, 0), color, { y: 0.845, z: -0.008, rx: -0.14, sy: 1.16 });
const brim = (k: Kit, color: Col, wide: number) => k.add(BRIM, color, { y: 0.85, z: -0.01, rx: -0.12, sx: wide, sy: 0.022, sz: wide });
/** over the head, open at the face */
const hood = (k: Kit, color: Col) => {
  k.add(slice(0.56, 0.99, 6, 1.24, [0.95, Math.PI * 2 - 1.9]), color);
  cap(k, color);
};
const peak = (k: Kit, color: Col) => k.add(SLAB, color, { y: 0.865, z: 0.21, rx: 0.12, sx: 0.24, sy: 0.02, sz: 0.14 });
/** a stick in the right hand, from the ground up to `h` */
const staff = (k: Kit, color: Col, h: number, w = 0.03) => k.tube(POLE, color, at(-0.33, 0, 0.12), at(-0.33, h, 0.12), w);
const basket = (k: Kit, x: number, z: number, of: Col[]) => {
  k.add(cyl(10, 0.62), '#a87a4c', { x, y: 0.3, z, sx: 0.26, sy: 0.14, sz: 0.22 });
  k.add(new THREE.TorusGeometry(0.11, 0.012, 4, 8, Math.PI), '#8a5f3c', { x, y: 0.43, z });
  of.forEach((c, i) => k.add(BLOB, c, { x: x + Math.cos(i * 2.1) * 0.06, y: 0.45, z: z + Math.sin(i * 2.1) * 0.05, sx: 0.09, sy: 0.09, sz: 0.09 }));
};

const drawn = {
  priest(k: Kit) {
    coat(k, '#24232b', 0.02, NECK);
    k.add(slice(0.545, 0.6, 1, 1.07), '#f7f4ec');
    for (const s of [-1, 1]) front(k, '#efe6cf', 0.14, 0.55, 0.13, 1.08, s * 0.42);
    for (const s of [-1, 1]) front(k, '#c9a13a', 0.17, 0.2, 0.14, 1.1, s * 0.42);
    // a little cross on a chain
    k.add(SLAB, '#d4a73a', { y: 0.43, z: reach(0.43) + 0.02, sx: 0.018, sy: 0.09, sz: 0.012 });
    k.add(SLAB, '#d4a73a', { y: 0.445, z: reach(0.43) + 0.02, sx: 0.055, sy: 0.018, sz: 0.012 });
    brim(k, '#24232b', 0.66);
    cap(k, '#24232b');
  },
  monk(k: Kit) {
    coat(k, '#6b4a33', 0.01, 0.6, 1.06);
    k.add(slice(0.32, 0.36, 1, 1.12), '#d9c39a');
    k.tube(POLE, '#d9c39a', at(0.09, 0.33, 0.27), at(0.1, 0.13, 0.26), 0.022);
    hood(k, '#5d4029');
  },
  lumberjack(k: Kit) {
    // a checked shirt, braces, a beard, and an axe over the shoulder
    for (const y of [0.25, 0.35, 0.45]) k.add(slice(y, y + 0.03, 1, 1.02), '#4a1a19');
    for (let i = 0; i < 6; i++) front(k, '#4a1a19', 0.2, 0.56, 0.05, 1.018, (i / 6) * Math.PI * 2);
    for (const s of [-1, 1]) front(k, '#2f3238', 0.2, 0.56, 0.06, 1.05, s * 0.45);
    front(k, '#6b3f22', 0.57, 0.65, 1.2, 1.1);
    k.add(BLOB, '#6b3f22', { y: 0.57, z: 0.19, sx: 0.24, sy: 0.2, sz: 0.12 });
    cap(k, '#3a5f3f');
    k.add(slice(0.8, 0.86, 1, 1.42), '#4d7a52');
    k.tube(POLE, '#b9854f', at(-0.3, 0.32, 0.2), at(-0.2, 1.02, -0.14), 0.034);
    k.add(SLAB, '#aab2b8', { x: -0.205, y: 0.98, z: -0.17, rx: 0.4, sx: 0.035, sy: 0.12, sz: 0.2 });
  },
  farmer(k: Kit) {
    coat(k, '#3f5f8f', 0.08, 0.4);
    front(k, '#3f5f8f', 0.4, 0.52, 0.7);
    for (const s of [-1, 1]) front(k, '#35507a', 0.5, 0.57, 0.09, 1.07, s * 0.55);
    brim(k, '#dcb95f', 0.8);
    cap(k, '#dcb95f');
    k.add(slice(0.86, 0.9, 1, 1.52), '#8a3b2f');
    staff(k, '#9a7550', 0.92);
    k.add(SLAB, '#7d858c', { x: -0.33, y: 0.93, z: 0.12, sx: 0.16, sy: 0.022, sz: 0.022 });
    for (const x of [-0.07, 0, 0.07]) k.tube(POLE, '#7d858c', at(-0.33 + x, 0.93, 0.12), at(-0.33 + x, 1.13, 0.15), 0.018);
  },
  picker(k: Kit) {
    front(k, '#7f9a5a', 0.1, 0.5, 1);
    brim(k, '#e3c878', 0.8);
    cap(k, '#e3c878');
    k.add(slice(0.86, 0.9, 1, 1.52), '#c8553d');
    basket(k, 0, 0.33, ['#d63a2f', '#e8a33a', '#d63a2f']);
  },
  baker(k: Kit) {
    front(k, '#f4f0e6', 0.12, 0.5, 1.15, 1.07);
    k.add(slice(0.3, 0.33, 1, 1.09), '#e2dccd');
    k.add(cyl(12), '#f8f5ee', { y: 0.86, z: -0.02, rx: -0.12, sx: 0.4, sy: 0.16, sz: 0.4 });
    k.add(BLOB, '#ffffff', { y: 1.06, z: -0.05, sx: 0.5, sy: 0.2, sz: 0.5 });
  },
  waiter(k: Kit) {
    front(k, '#26262c', 0.05, 0.36, 1.2);
    k.add(slice(0.35, 0.38, 1, 1.06), '#26262c');
    for (const s of [-1, 1]) k.add(CONE4, '#c0392b', { x: s * 0.0, y: 0.55, z: reach(0.55) + 0.02, rz: s * (Math.PI / 2), sx: 0.07, sy: 0.06, sz: 0.03 });
    // a tray, with two cups
    k.add(CYL12, '#c9ced2', { x: -0.34, y: 0.58, z: 0.14, sx: 0.32, sy: 0.02, sz: 0.32 });
    for (const [x, z] of [[-0.4, 0.12], [-0.28, 0.18]]) k.add(cyl(8, 0.62), '#ffffff', { x, y: 0.6, z, sx: 0.09, sy: 0.08, sz: 0.09 });
    k.add(CYL8, '#e4e4e4', { x: -0.29, y: 0.42, z: 0.12, sx: 0.07, sy: 0.16, sz: 0.07 });
  },
  ranger(k: Kit) {
    k.add(slice(0.2, 0.24, 1, 1.05), '#4a3626');
    front(k, '#d9b34a', 0.44, 0.49, 0.12, 1.05, 0.5);
    brim(k, '#9a7748', 0.78);
    cap(k, '#9a7748');
    k.add(slice(0.86, 0.9, 1, 1.52), '#4a3626');
    // binoculars round the neck
    for (const s of [-1, 1]) k.add(CYL8, '#26262c', { x: s * 0.045, y: 0.41, z: reach(0.42) + 0.02, rx: 0.5, sx: 0.075, sy: 0.12, sz: 0.075 });
  },
  hiker(k: Kit) {
    k.add(ROCK, '#e07b2e', { y: 0.44, z: -0.29, sx: 0.36, sy: 0.4, sz: 0.24 });
    k.add(CYL8, '#3f7f8a', { x: 0.18, y: 0.66, z: -0.27, rz: Math.PI / 2, sx: 0.12, sy: 0.36, sz: 0.12 });
    for (const s of [-1, 1]) front(k, '#a8541c', 0.3, 0.56, 0.09, 1.05, s * 0.6);
    staff(k, '#8a6a4a', 0.72);
  },
  astronomer(k: Kit) {
    coat(k, '#f3f2ee', 0.1, 0.57, 1.07, 0.28);
    for (const s of [-1, 1]) k.add(new THREE.TorusGeometry(0.048, 0.01, 4, 10), '#2b2e36', { x: s * 0.075, y: 0.745, z: reach(0.745) + 0.012 });
    k.add(SLAB, '#2b2e36', { y: 0.75, z: reach(0.745) + 0.02, sx: 0.05, sy: 0.012, sz: 0.012 });
    // a chart of the stars under the arm
    k.add(CYL12, '#dfe7f2', { x: 0.29, y: 0.38, z: -0.16, rx: Math.PI / 2 - 0.2, sx: 0.09, sy: 0.4, sz: 0.09 });
    k.add(CYL12, '#34567f', { x: 0.29, y: 0.4, z: 0.0, rx: Math.PI / 2 - 0.2, sx: 0.1, sy: 0.05, sz: 0.1 });
  },
  knight(k: Kit) {
    hood(k, '#8b939b');
    k.add(slice(0.8, 1, 4, 1.36).translate(0, -0.8, 0), '#b7c0c7', { y: 0.86, rx: -0.14, sy: 1.2 });
    k.add(CONE4, '#d4a73a', { y: 1.08, z: -0.03, sx: 0.05, sy: 0.1, sz: 0.05 });
    coat(k, '#8b939b', 0.04, 0.2);
    k.add(slice(0.31, 0.35, 1, 1.06), '#4a3024');
    for (const [w, h] of [[0.05, 0.17], [0.15, 0.05]]) k.add(SLAB, '#f2d36b', { y: 0.45, z: reach(0.45) + 0.012, rx: -0.2, sx: w, sy: h, sz: 0.012 });
    staff(k, '#7a5236', 1.3, 0.034);
    k.add(CONE4, '#c9d1d7', { x: -0.33, y: 1.3, z: 0.12, sx: 0.09, sy: 0.2, sz: 0.03 });
  },
  shepherd(k: Kit) {
    coat(k, '#7d6a4f', 0.1, 0.56, 1.06, 0.16);
    cap(k, '#5f5140');
    peak(k, '#5f5140');
    staff(k, '#8a6a4a', 1.05);
    k.add(new THREE.TorusGeometry(0.07, 0.015, 5, 10, Math.PI * 1.25), '#8a6a4a', { x: -0.26, y: 1.05, z: 0.12 });
  },
  rider(k: Kit) {
    front(k, '#26262c', 0.2, 0.56, 1.9, 1.03, Math.PI);
    cap(k, '#26262c');
    peak(k, '#26262c');
  },
  cyclist(k: Kit) {
    k.add(slice(0.32, 0.4, 1, 1.03), '#ffffff');
    cap(k, '#f2f2f0');
    for (const x of [-0.09, 0, 0.09]) k.add(SLAB, '#2b2e36', { x, y: 1.03 - Math.abs(x) * 0.3, z: -0.03, rx: -0.12, sx: 0.03, sy: 0.03, sz: 0.26 });
  },
  shopper(k: Kit) {
    front(k, '#efe6d2', 0.08, 0.44, 0.9);
    hood(k, '#c2566a');
    basket(k, -0.33, 0.1, ['#d9a25a', '#c98a45', '#6fa04a']);
  },
} satisfies Record<string, (k: Kit) => void>;

export type Outfit = keyof typeof drawn;
export const OUTFITS = Object.keys(drawn) as Outfit[];
/** these leave the head bare, so a bobble hat goes with them */
const BARE: Outfit[] = ['hiker'];
export const hasHat = (o: Outfit) => !BARE.includes(o);

/** its shape, and where to stop drawing it to leave out the smallest parts (farParts.ts) */
export function outfit(o: Outfit) {
  const k = new Kit();
  drawn[o](k);
  const { geometry, userData } = k.build(new THREE.Material())!;
  return { geometry, ends: userData.ends as Ends };
}
