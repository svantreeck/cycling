/** What clothes are cut from: pieces that go over the egg (egg.ts), one unit tall and facing +z, each in a color of its own or in one of the wearer's. */
import * as THREE from 'three/webgpu';
import { NECK, reach, slice, WAIST, WIDE } from './egg';
import { BLOB, cyl, SLAB, type Col, type Kit } from './kit';

export const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const POLE = cyl(5);
const BRIM = cyl(16);

/** what's added to a color that stands for one of the wearer's, for each of those there are (weeble.ts) */
const OWN = 10;
const own = (which: number) => (by = 1) => new THREE.Color(by + OWN * (which + 1), by, by);
/** the color of the wearer's own shirt, skin or hat, `by` times as light: there needn't be a hat */
export const [SHIRT, SKIN, HAT] = [0, 1, 3].map(own);
/** a part in a color of its own */
const PLAIN = 4;

/** Take what stands for the wearer's colors out of a shape's own, and say in `takes` which of theirs each corner has. False if it's none of them. */
export function ownColors(g: THREE.BufferGeometry) {
  const { array, count } = g.getAttribute('color');
  const takes = new Float32Array(count).fill(PLAIN);
  for (let i = 0; i < count; i++) {
    const which = Math.floor(array[i * 3] / OWN) - 1;
    if (which < 0) continue;
    takes[i] = which;
    array[i * 3] -= OWN * (which + 1);
  }
  if (takes.every((t) => t === PLAIN)) return false;
  g.setAttribute('takes', new THREE.BufferAttribute(takes, 1));
  return true;
}

/** so many rings make something this high round enough: finer than the body under it (crowd.ts), or that would come through */
const rings = (from: number, to: number) => Math.max(1, Math.ceil((to - from) / 0.09 - 0.01));
/** a garment round the body, open at the front by `gap` radians each way */
export const coat = (k: Kit, color: Col, from: number, to: number, grow = 1.05, gap = 0) => k.add(slice(from, to, rings(from, to), grow, [gap, Math.PI * 2 - gap * 2]), color);
/** a band round it */
export const band = (k: Kit, color: Col, from: number, to: number, grow = 1.05) => k.add(slice(from, to, 1, grow), color);
/** something across the front, `half` radians each way */
export const front = (k: Kit, color: Col, from: number, to: number, half: number, grow = 1.05, mid = 0) => k.add(slice(from, to, rings(from, to), grow, [mid - half, half * 2]), color);
/** close over the hair */
export const cap = (k: Kit, color: Col) => k.add(slice(0.8, 1, 4, 1.3).translate(0, -0.8, 0), color, { y: 0.845, z: -0.008, rx: -0.14, sy: 1.16 });
export const brim = (k: Kit, color: Col, wide: number) => k.add(BRIM, color, { y: 0.85, z: -0.01, rx: -0.12, sx: wide, sy: 0.022, sz: wide });
/** over the head, open at the face */
export const hood = (k: Kit, color: Col) => {
  k.add(slice(0.56, 0.99, 6, 1.24, [0.95, Math.PI * 2 - 1.9]), color);
  cap(k, color);
};
export const peak = (k: Kit, color: Col) => k.add(SLAB, color, { y: 0.865, z: 0.21, rx: 0.12, sx: 0.24, sy: 0.02, sz: 0.14 });
/** a stick in the right hand, from the ground up to `h` */
export const staff = (k: Kit, color: Col, h: number, w = 0.03) => k.tube(POLE, color, at(-0.33, 0, 0.12), at(-0.33, h, 0.12), w);
export const basket = (k: Kit, x: number, z: number, of: Col[]) => {
  k.add(cyl(10, 0.62), '#a87a4c', { x, y: 0.3, z, sx: 0.26, sy: 0.14, sz: 0.22 });
  k.add(new THREE.TorusGeometry(0.11, 0.012, 4, 8, Math.PI), '#8a5f3c', { x, y: 0.43, z });
  of.forEach((c, i) => k.add(BLOB, c, { x: x + Math.cos(i * 2.1) * 0.06, y: 0.45, z: z + Math.sin(i * 2.1) * 0.05, sx: 0.09, sy: 0.09, sz: 0.09 }));
};
/** a wide pointed hat of straw */
export const straw = (k: Kit, wide: number) => {
  k.add(STRAW, '#dcbf78', { y: 0.84, z: -0.01, rx: -0.12, sx: wide, sy: 0.27, sz: wide });
  k.add(STRAW, '#c4a45c', { y: 0.905, z: -0.02, rx: -0.12, sx: wide * 0.62, sy: 0.215, sz: wide * 0.62 });
};
const STRAW = new THREE.ConeGeometry(0.5, 1, 16).translate(0, 0.5, 0);
/** quilted with down: so many rolls of it, one on the other */
export const quilted = (k: Kit, color: Col, from: number, to: number, rolls: number, grow = 1.04) => {
  const pts = Array.from({ length: rolls * 3 + 1 }, (_, i) => {
    const y = from + ((to - from) * i) / (rolls * 3);
    return new THREE.Vector2(reach(y) * grow + (i % 3 ? 0.026 : 0), y);
  });
  k.add(new THREE.LatheGeometry(pts, 14), color);
};
/** down to the hands, which have mittens on */
export const sleeves = (k: Kit, color: Col, mittens: Col) => {
  for (const s of [-1, 1]) {
    k.add(BLOB, color, { x: s * (reach(0.42) + 0.02), y: 0.43, z: 0.04, rz: s * 0.25, sx: 0.125, sy: 0.27, sz: 0.16 });
    k.add(MITTEN, mittens, { x: s * (reach(0.3) + 0.065), y: 0.3, z: 0.06, rz: s * 0.25, sx: 0.1, sy: 0.13, sz: 0.12 });
  }
};
const MITTEN = new THREE.OctahedronGeometry(0.5, 1);
/** wound round the neck, with an end of it hanging down in front */
export const scarf = (k: Kit, color: Col, trim: Col) => {
  k.add(new THREE.TorusGeometry(reach(NECK) + 0.012, 0.036, 5, 12).rotateX(Math.PI / 2), color, { y: NECK, sy: 1.25 });
  k.push(0.085, 0.44, reach(0.44) + 0.045, 0.3, -0.16);
  k.add(SLAB, color, { sx: 0.075, sy: 0.21, sz: 0.02 });
  for (const y of [-0.075, -0.045]) k.add(SLAB, trim, { y, sx: 0.077, sy: 0.014, sz: 0.022 });
  k.pop();
};

/** where a hat sits: tipped back, off the forehead. What's added is round its rim, and up is 0 there */
export const onHead = (k: Kit, add: (k: Kit) => void) => {
  k.push(0, 0.845, -0.008, 0, -0.14);
  add(k);
  k.pop();
};
/** a piece of the head, from `from` to `to` up from a hat's rim */
export const crown = (from: number, to: number, rings: number, grow: number, turn?: [number, number]) => slice(0.8 + from, 0.8 + to, rings, grow, turn).translate(0, -0.8, 0);

/** a round-topped hat with a wide brim, and a ribbon round it */
export const sunHat = (k: Kit, ribbon: Col, wide = 0.8, color: Col = '#e6cb86') => {
  brim(k, color, wide);
  cap(k, color);
  onHead(k, () => k.add(crown(0.012, 0.05, 1, 1.35), ribbon, { sy: 1.16 }));
};

/** On the surface of the body at height `y`, `turn` radians round from the front: out from it is +z there, and up along it +y. */
export const onBody = (k: Kit, y: number, turn: number, grow: number, add: (k: Kit) => void) => {
  const [h, r] = [y - WAIST, reach(y)];
  k.push(0, y, 0, turn);
  k.push(0, 0, r * grow, 0, -Math.atan2(h / (h < 0 ? WAIST : 1 - WAIST) ** 2, r / WIDE ** 2));
  add(k);
  k.pop();
  k.pop();
};
/** a round spot on it */
export const spot = (k: Kit, color: Col, y: number, turn: number, w: number, grow = 1.05) => onBody(k, y, turn, grow, () => k.add(DISC, color, { sx: w, sy: w }));
const DISC = new THREE.CircleGeometry(0.5, 7);
