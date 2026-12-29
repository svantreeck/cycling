/** Small things that stand about at the faire, each in the kits' current frame, on y = 0, its front to +z. */
import * as THREE from 'three/webgpu';
import { BLOB, BOX, CONE4, cyl, CYL12, CYL8, shade, SLAB, type Col, type Kit } from '../kit';
import { FIRE } from '../lights';
import type { Cloth } from './cloth';
import { PAINTS, showing, type Paint, type Shown } from './heraldry';
import { lance } from './joust';
import type { MarketKits } from './market';

export interface FaireKits extends MarketKits {
  cloth: Cloth;
}

export const OAK = '#7a5a40';
export const PALE_OAK = '#a5825c';
export const DARK_OAK = '#5a3f2c';
export const IRON = '#33363e';
export const GOLD = '#d9ac3f';
const STRAW = '#dcb861';
export const POLE = cyl(6);
export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** a straw bale, `long` along x, tied twice */
export const BALE = { long: 1.1, high: 0.5, deep: 0.56 };
export function bale(k: Kit, x: number, y: number, z: number, ry = 0) {
  k.push(x, y, z, ry);
  k.add(BOX, (_x, up) => (up > 0.99 ? shade(STRAW, 1.08) : STRAW), { sx: BALE.long, sy: BALE.high, sz: BALE.deep });
  for (const e of [-0.28, 0.28]) k.add(BOX, '#a5813c', { x: e, y: -0.005, sx: 0.035, sy: BALE.high + 0.015, sz: BALE.deep + 0.02 });
  k.pop();
}

export function pumpkin(k: Kit, x: number, y: number, z: number, s: number) {
  for (let i = 0; i < 5; i++) k.add(BLOB, shade('#dd7a26', 0.92 + (i % 2) * 0.16), { x: x + Math.cos(i * 1.257) * 0.12 * s, y: y + 0.2 * s, z: z + Math.sin(i * 1.257) * 0.12 * s, sx: 0.36 * s, sy: 0.42 * s, sz: 0.36 * s });
  k.add(CYL8, '#5f7a3a', { x, y: y + 0.38 * s, z, sx: 0.07 * s, sy: 0.14 * s, sz: 0.07 * s });
}

/** A fire in an iron basket on a post, `h` up. */
export function torch(k: Kit, lit: Kit, h: number, dusk: boolean) {
  k.add(BOX, DARK_OAK, { y: -0.3, sx: 0.15, sy: h + 0.3, sz: 0.15 });
  k.add(cyl(7, 0.72), IRON, { y: h - 0.02, sx: 0.34, sy: 0.3, sz: 0.34 });
  lit.add(BLOB, dusk ? '#ffb04a' : '#d98c3a', { y: h + 0.42, sx: 0.28, sy: 0.52, sz: 0.28 });
  if (dusk) lit.lamp(0, h + 0.5, 0, FIRE);
}

/** a painted shield on something that faces +z, `s` high: arms, in a gold rim */
export function shield(k: Kit, signs: Kit, arms: Shown, x: number, y: number, z: number, s: number) {
  const outline = (r: number) => new THREE.Shape([[-0.42, 0.5], [0.42, 0.5], [0.42, 0.02], [0.3, -0.27], [0, -0.52], [-0.3, -0.27], [-0.42, 0.02]].map(([a, b]) => new THREE.Vector2(a * r, b * r)));
  k.add(new THREE.ExtrudeGeometry(outline(1.13), { depth: 0.05, bevelEnabled: false }), GOLD, { x, y, z, sx: s, sy: s });
  const g = new THREE.ShapeGeometry(outline(1));
  // the picture is of a square: its own corners say where on that they are
  const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + 0.5, p.getY(i) * 0.96 + 0.5);
  signs.add(showing(g, arms), '#ffffff', { x, y, z: z + 0.065, sx: s, sy: s });
}

/** A board with something painted on it, in a frame: its middle at (x, y, z). */
export function sign(k: Kit, signs: Kit, what: Shown, w: number, h: number, x: number, y: number, z: number, frame: Col = OAK) {
  k.add(SLAB, frame, { x, y, z, sx: w + 0.2, sy: h + 0.2, sz: 0.1 });
  signs.add(showing(new THREE.PlaneGeometry(w, h), what), '#ffffff', { x, y, z: z + 0.06 });
}

/** Lances in a rack, in a knight's two colors, and his shield before it. */
export function lances(k: Kit, signs: Kit, a: Paint, b: Paint, arms: Shown) {
  for (const x of [-0.9, 0.9]) k.add(BOX, OAK, { x, y: -0.1, sx: 0.12, sy: 1.5, sz: 0.12 });
  for (const y of [0.55, 1.3]) k.add(SLAB, OAK, { y, sx: 2, sy: 0.1, sz: 0.1 });
  for (let i = 0; i < 4; i++) {
    k.push(-0.6 + i * 0.4, 1, 0.12, 0, -Math.PI / 2 + 0.09);
    lance(k, PAINTS[a], PAINTS[b]);
    k.pop();
  }
  shield(k, signs, arms, 0, 0.72, 0.32, 0.95);
}

/** Rails between posts that stand on these spots, in the kit's own coordinates. */
export function rails(k: Kit, spots: THREE.Vector3[], high = 1.05) {
  spots.forEach((p, i) => {
    k.add(BOX, OAK, { x: p.x, y: p.y - 0.35, z: p.z, sx: 0.15, sy: high + 0.45, sz: 0.15 });
    const next = spots[i + 1];
    if (!next) return;
    for (const y of [high * 0.48, high * 0.93]) k.tube(CYL8, PALE_OAK, p.clone().add(V(0, y, 0)), next.clone().add(V(0, y, 0)), 0.095);
  });
}

/** A small tree trimmed to a cone, in a tub: by a door. */
export function topiary(k: Kit) {
  k.add(cyl(10, 0.56), OAK, { sx: 0.62, sy: 0.5, sz: 0.62 });
  k.add(CYL12, IRON, { y: 0.3, sx: 0.64, sy: 0.06, sz: 0.64 });
  for (const [y, w, h] of [[0.5, 0.86, 0.8], [0.98, 0.64, 0.7], [1.4, 0.42, 0.62]]) k.add(new THREE.ConeGeometry(0.5, 1, 9).translate(0, 0.5, 0), shade('#4f7d3a', 0.86 + y * 0.12), { y, sx: w, sy: h, sz: w });
}

/** a sign that hangs over the way from an iron arm: a small coat of arms on both sides */
export function hanging(k: Kit, signs: Kit, arms: Shown) {
  k.add(SLAB, IRON, { z: 0.55, sx: 0.06, sy: 0.06, sz: 1.1 });
  k.add(SLAB, IRON, { y: -0.2, z: 0.3, rx: 0.7, sx: 0.05, sy: 0.05, sz: 0.7 });
  for (const z of [0.4, 0.9]) k.add(SLAB, IRON, { y: -0.12, z, sx: 0.03, sy: 0.24, sz: 0.03 });
  k.add(SLAB, GOLD, { y: -0.62, z: 0.65, sx: 0.06, sy: 0.84, sz: 0.84 });
  for (const e of [-1, 1]) signs.add(showing(new THREE.PlaneGeometry(0.74, 0.74), arms), '#ffffff', { x: e * 0.04, y: -0.62, z: 0.65, ry: (e * Math.PI) / 2 });
}

/** the finial on a post: a gold point */
export const finial = (k: Kit, x: number, y: number, z: number, s = 1) => {
  k.add(BLOB, GOLD, { x, y: y + 0.1 * s, z, sx: 0.24 * s, sy: 0.24 * s, sz: 0.24 * s });
  k.add(CONE4, GOLD, { x, y: y + 0.16 * s, z, sx: 0.13 * s, sy: 0.34 * s, sz: 0.13 * s });
};
