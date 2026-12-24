/** The houses, cabins, barns and churches of the landmarks: each in its own frame, its front to +z, on its footing. */
import * as THREE from 'three';
import { BOX, CYL12, CYL8, cyl, ROCK, shade, SLAB, type Col, type Kit } from './kit';
import { gable, lean, type Roof } from './roofs';

const LOG = cyl(6);
const TRIM = '#f1eadb';
const DOOR = '#3b2a22';
export const BLOOMS = ['#d9486a', '#e8b23a', '#e86a4a', '#f3f0ea', '#b07ad0'];

export interface HouseSpec {
  /** along its front, and back from it, and up to the roof (m) */
  w: number;
  d: number;
  h: number;
  wall: Col;
  roof: Roof;
  roofH: number;
  stone: Col;
  /** the panes, which glow */
  window: Col;
  kind?: 'cottage' | 'cabin' | 'barn' | 'church' | 'shed';
  /** the front door and the shutters */
  accent?: Col;
  /** a timber frame on the walls */
  beams?: Col;
  chimney?: boolean;
  door?: boolean;
  /** no little roof over the door */
  bare?: boolean;
}

/** a frame that faces along a wall: `out` from the middle of the house, turned by `ry` */
const onWall = (k: Kit, g: Kit, x: number, y: number, z: number, ry: number, draw: () => void) => {
  k.push(x, y, z, ry);
  g.push(x, y, z, ry);
  draw();
  k.pop();
  g.pop();
};

/** A window in the current frame: its middle at the origin, on a wall that faces +z. */
function pane(k: Kit, g: Kit, w: number, h: number, o: { window: Col; trim?: Col; shutters?: Col; box?: Col; arched?: boolean }) {
  const trim = o.trim ?? TRIM;
  k.add(SLAB, trim, { sx: w + 0.26, sy: h + 0.26, sz: 0.12 });
  g.add(SLAB, o.window, { z: 0.05, sx: w, sy: h, sz: 0.06 });
  if (o.arched) {
    k.add(CYL12, trim, { y: h / 2, z: -0.06, rx: Math.PI / 2, sx: w + 0.26, sy: 0.12, sz: w + 0.26 });
    g.add(CYL12, o.window, { y: h / 2, z: 0.02, rx: Math.PI / 2, sx: w, sy: 0.06, sz: w });
  }
  // glazing bars
  k.add(SLAB, trim, { z: 0.09, sx: 0.07, sy: h, sz: 0.04 });
  k.add(SLAB, trim, { y: h * 0.08, z: 0.09, sx: w, sy: 0.07, sz: 0.04 });
  k.add(SLAB, trim, { y: -h / 2 - 0.14, z: 0.09, sx: w + 0.44, sy: 0.12, sz: 0.3 });
  if (o.shutters) for (const e of [-1, 1]) k.add(SLAB, o.shutters, { x: e * (w * 0.75 + 0.16), z: 0.06, sx: w * 0.46, sy: h + 0.16, sz: 0.1 });
  if (o.box) {
    k.add(SLAB, '#6b4a33', { y: -h / 2 - 0.2, z: 0.3, sx: w + 0.3, sy: 0.26, sz: 0.34 });
    for (const x of [-0.3, 0, 0.3]) k.add(ROCK, x ? o.box : '#4f7d3a', { x: x * w * 1.2, y: -h / 2 + 0.02, z: 0.32, sx: 0.42, sy: 0.36, sz: 0.4 });
  }
}

/** a door with a frame, on a step, in a wall that faces +z */
function door(k: Kit, w: number, h: number, color: Col, stone: Col, trim: Col = TRIM) {
  k.add(BOX, trim, { sx: w + 0.3, sy: h + 0.16, sz: 0.12 });
  k.add(BOX, color, { z: 0.04, sx: w, sy: h, sz: 0.12 });
  for (const x of [-0.25, 0.25]) for (const y of [0.12, 0.54]) k.add(BOX, shade(color, 1.35), { x: x * w, y: y * h, z: 0.1, sx: w * 0.34, sy: h * 0.32, sz: 0.04 });
  k.add(BOX, stone, { y: -0.5, z: 0.45, sx: w + 0.8, sy: 0.55, sz: 0.9 });
}

/** The house stands on y = 0. Gives back the top of its chimney, if it has one. */
export function house(k: Kit, g: Kit, o: HouseSpec, rand: () => number): THREE.Vector3 | null {
  const { w, d, h, wall, stone, roofH, kind = 'cottage' } = o;
  const F = 0.4;
  const logs = kind === 'cabin';
  /** how far the walls' surface is outside w × d */
  const out = logs ? 0.2 : 0;
  const accent = o.accent ?? DOOR;
  k.add(BOX, stone, { y: -4, sx: w + 0.3 + out * 2, sy: 4 + F, sz: d + 0.3 + out * 2 });
  k.add(BOX, logs ? shade(wall, 0.55) : wall, { y: F, sx: w, sy: h, sz: d });

  if (logs) {
    // round logs, crossing at the corners
    const n = Math.round(h / 0.44);
    for (let i = 0; i < n; i++) {
      const y = F + (i + 0.5) * (h / n);
      const c = shade(wall, 0.86 + rand() * 0.3);
      for (const s of [-1, 1]) {
        k.add(LOG, c, { x: -w / 2 - 0.45, y, z: (s * d) / 2, rz: -Math.PI / 2, sx: 0.48, sy: w + 0.9, sz: 0.48 });
        k.add(LOG, c, { x: (s * w) / 2, y: y + 0.2, z: -d / 2 - 0.45, rx: Math.PI / 2, sx: 0.48, sy: d + 0.9, sz: 0.48 });
      }
    }
  }
  if (kind === 'barn') {
    // boards over the joints, and white corners
    for (const s of [-1, 1]) {
      for (let x = -w / 2 + 0.6; x < w / 2; x += 0.95) k.add(BOX, shade(wall, 0.8), { x, y: F, z: (s * d) / 2, sx: 0.13, sy: h, sz: 0.12 });
      for (let z = -d / 2 + 0.6; z < d / 2; z += 0.95) k.add(BOX, shade(wall, 0.8), { x: (s * w) / 2, y: F, z, sx: 0.12, sy: h, sz: 0.13 });
      for (const e of [-1, 1]) k.add(BOX, TRIM, { x: (s * w) / 2, y: F, z: (e * d) / 2, sx: 0.34, sy: h, sz: 0.34 });
    }
  }
  if (o.beams) {
    const beam = (x: number, y: number, z: number, ry: number, long: number, high: number, rz = 0) => {
      k.push(x, y, z, ry);
      k.add(SLAB, o.beams!, { rz, sx: long, sy: high, sz: 0.1 });
      k.pop();
    };
    for (const s of [-1, 1]) {
      const ry = s > 0 ? 0 : Math.PI;
      for (const y of [0.12, h * 0.52, h - 0.1]) {
        beam(0, F + y, (s * d) / 2, ry, w, 0.22);
        beam((s * w) / 2, F + y, 0, (s * Math.PI) / 2, d, 0.22);
      }
      for (const e of [-1, 1]) {
        beam(e * (w / 2 - 0.12), F + h / 2, (s * d) / 2, ry, 0.24, h);
        beam((s * w) / 2, F + h / 2, e * (d / 2 - 0.12), (s * Math.PI) / 2, 0.24, h);
        beam(e * (w / 2 - 0.62), F + h * 0.76, (s * d) / 2, ry, 0.18, h * 0.62, e * s * 0.62);
      }
      // the gable end above
      beam((s * w) / 2, F + h + roofH * 0.42, 0, (s * Math.PI) / 2, 0.22, roofH * 0.8);
    }
  }

  const trim = kind === 'cottage' ? TRIM : kind === 'barn' ? '#e9e2d4' : kind === 'church' ? '#d8d0bf' : shade(wall, 0.62);
  gable(k, o.roof, { w, d, h: roofH, y: F + h, trim: kind === 'church' ? undefined : trim, wall, bent: kind === 'barn', over: kind === 'cabin' ? 0.6 : 0.35, eaves: kind === 'cabin' ? 0.75 : 0.45 });

  // windows along the front and back, and one in each end
  const n = Math.max(1, Math.floor(w / 2.6));
  const wy = F + h * 0.56;
  const tall = kind === 'church';
  const [pw, ph] = tall ? [0.85, h * 0.42] : [0.85, 1];
  const look = { window: o.window, trim: kind === 'cabin' ? '#d9c39a' : kind === 'church' ? '#cfc6b4' : TRIM, arched: tall };
  const shutters = kind === 'cottage' ? accent : undefined;
  const bloom = BLOOMS[Math.floor(rand() * BLOOMS.length)];
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (w / n) * (i + 0.5);
    if (o.door !== false && i === Math.floor(n / 2)) {
      k.push(x, F, d / 2 + out);
      door(k, 1.05, Math.min(2.1, h * 0.64), accent, stone, look.trim);
      k.pop();
    } else if (kind !== 'barn') onWall(k, g, x, wy, d / 2 + out, 0, () => pane(k, g, pw, ph, { ...look, shutters, box: kind === 'cottage' ? bloom : undefined }));
    onWall(k, g, x, wy, -d / 2 - out, Math.PI, () => pane(k, g, pw, ph, look));
  }
  for (const s of [-1, 1]) {
    if (tall) continue;
    onWall(k, g, s * (w / 2 + out), wy, 0, (s * Math.PI) / 2, () => pane(k, g, pw, ph, { ...look, shutters }));
    // and a little one up in the gable, or a barn's hatch for hay
    if (kind === 'barn')
      onWall(k, g, (s * w) / 2, F + h + roofH * 0.34, 0, (s * Math.PI) / 2, () => {
        k.add(SLAB, TRIM, { sx: 1.9, sy: 1.9, sz: 0.12 });
        k.add(SLAB, '#2f2320', { z: 0.03, sx: 1.5, sy: 1.5, sz: 0.12 });
        k.add(ROCK, '#d9b45a', { y: -0.45, z: 0.1, sx: 1.4, sy: 0.7, sz: 0.5 });
      });
    else if (roofH > 2.4 && !o.beams) onWall(k, g, (s * w) / 2, F + h + roofH * 0.3, 0, (s * Math.PI) / 2, () => pane(k, g, 0.6, 0.7, look));
  }
  if (kind === 'church')
    // buttresses between the windows
    for (const s of [-1, 1])
      for (let i = 0; i <= n; i++) {
        const x = -w / 2 + (w / n) * i;
        k.add(BOX, shade(wall, 0.92), { x, y: -2, z: s * (d / 2 + 0.25), sx: 0.55, sy: 2 + F + h * 0.72, sz: 0.7 });
        k.add(SLAB, '#6d7280', { x, y: F + h * 0.76, z: s * (d / 2 + 0.28), rx: s * 0.6, sx: 0.66, sy: 0.12, sz: 0.9 });
      }

  const doorX = -w / 2 + (w / n) * (Math.floor(n / 2) + 0.5);
  if (kind === 'cabin') {
    // a porch along the front
    const [deep, top] = [1.7, F + h * 0.92];
    k.add(BOX, shade(wall, 1.1), { y: -3, z: d / 2 + out + deep / 2, sx: w, sy: 3 + F - 0.06, sz: deep });
    lean(k, o.roof, { w: w + 0.7, long: deep + 0.8, y: top + 0.35, z: d / 2, tilt: 0.24 });
    for (const x of [-w / 2 + 0.15, doorX - 0.95, doorX + 0.95, w / 2 - 0.15]) k.add(LOG, shade(wall, 1.15), { x, y: F - 0.1, z: d / 2 + deep, sx: 0.24, sy: h * 0.8, sz: 0.24 });
    for (const [a, b] of [[-w / 2 + 0.15, doorX - 0.95], [doorX + 0.95, w / 2 - 0.15]]) {
      if (b - a < 0.4) continue;
      for (const y of [0.45, 0.9]) k.add(SLAB, shade(wall, 1.15), { x: (a + b) / 2, y: F + y, z: d / 2 + deep, sx: b - a, sy: 0.12, sz: 0.12 });
    }
  } else if (kind === 'cottage' && o.door !== false && !o.bare) {
    // a little roof over the door
    k.push(doorX, F + Math.min(2.1, h * 0.64) + 0.28, d / 2 + 0.55, Math.PI / 2);
    gable(k, o.roof, { w: 1.1, d: 1.7, h: 0.55, y: 0, over: 0.05, eaves: 0.12, trim: TRIM });
    k.pop();
    for (const e of [-1, 1]) k.add(SLAB, TRIM, { x: doorX + e * 0.78, y: F + Math.min(2.1, h * 0.64) - 0.02, z: d / 2 + 0.42, rx: -0.75, sx: 0.12, sy: 0.12, sz: 1.05 });
  }
  if (!o.chimney) return null;
  const [cx, cz] = [w * 0.28, -d * 0.12];
  const top = F + h + roofH * 0.9 + 0.7;
  k.add(BOX, stone, { x: cx, y: F + h, z: cz, sx: 0.8, sy: top - F - h, sz: 0.8 });
  k.add(BOX, shade(stone, 0.82), { x: cx, y: top - 0.22, z: cz, sx: 1.02, sy: 0.22, sz: 1.02 });
  for (const e of [-0.2, 0.2]) k.add(CYL8, '#a4553a', { x: cx + e, y: top, z: cz, sx: 0.28, sy: 0.4, sz: 0.28 });
  return new THREE.Vector3(cx, top + 0.4, cz);
}
