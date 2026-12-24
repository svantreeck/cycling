/** Roofs for the buildings along the road: gables, a barn's bent roof, spires and lean-tos, in any covering. */
import * as THREE from 'three';
import { SPAN_M, type Covering } from './coverings';
import { cyl, PRISM, shade, SLAB, type Col, type Kit } from './kit';

export interface Roof {
  of: Covering;
  color: Col;
}

/** the pictures are a little darker than the color they're given */
const lit = (c: Col) => shade(c, 1.28);
const RIDGE = cyl(6);

/** a flat piece of roof round its own middle, `long` down its slope (+z), with its pattern to scale */
function sheet(wide: number, thick: number, long: number) {
  const g = new THREE.BoxGeometry(wide, thick, long);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * wide) / SPAN_M, (uv.getY(i) * long) / SPAN_M);
  return g;
}

export interface Gable {
  /** the walls below: along the ridge, and across it (m) */
  w: number;
  d: number;
  /** from the top of the walls to the ridge */
  h: number;
  /** the top of the walls */
  y: number;
  z?: number;
  /** how far it hangs over the ends, and over the eaves */
  over?: number;
  eaves?: number;
  /** boards along the ends */
  trim?: Col;
  /** what fills the ends, up to the roof */
  wall?: Col;
  /** a barn's: steep, then flatter above */
  bent?: boolean;
}

/** A roof with its ridge along x. */
export function gable(k: Kit, roof: Roof, { w, d, h, y, z = 0, over = 0.35, eaves = 0.4, trim, wall, bent }: Gable) {
  const half = d / 2;
  const thick = roof.of === 'thatch' ? 0.42 : roof.of === 'metal' ? 0.1 : 0.18;
  // from the ridge down to the walls, on one side
  const line: [number, number][] = bent ? [[0, h], [half * 0.58, h * 0.68], [half, 0]] : [[0, h], [half, 0]];
  const color = lit(roof.color);
  for (const side of [-1, 1])
    for (let i = 1; i < line.length; i++) {
      const [z0, y0] = line[i - 1];
      let [z1, y1] = line[i];
      if (i === line.length - 1) {
        const on = 1 + eaves / Math.hypot(z1 - z0, y1 - y0);
        [z1, y1] = [z0 + (z1 - z0) * on, y0 + (y1 - y0) * on];
      }
      const long = Math.hypot(z1 - z0, y1 - y0);
      const tilt = Math.atan2(y0 - y1, z1 - z0);
      k.push(0, y + (y0 + y1) / 2, z + (side * (z0 + z1)) / 2, side > 0 ? 0 : Math.PI, tilt);
      k.cover(roof.of, sheet(w + over * 2, thick, long + 0.04), color, { y: thick / 2 });
      if (trim) for (const e of [-1, 1]) k.add(SLAB, trim, { x: e * (w / 2 + over - 0.05), y: -0.1, sx: 0.12, sy: 0.3, sz: long });
      k.pop();
    }
  const cap = roof.of === 'thatch' ? 0.85 : 0.4;
  k.add(RIDGE, shade(roof.color, roof.of === 'thatch' ? 0.85 : 0.8), { x: -(w / 2 + over + 0.04), y: y + h + thick * 0.75, z, rz: -Math.PI / 2, sx: cap, sy: w + over * 2 + 0.08, sz: cap });
  if (!wall) return;
  if (!bent) return k.add(PRISM, wall, { y: y - 0.02, z, sx: w - 0.02, sy: h, sz: d - 0.02 });
  const end = new THREE.Shape([...line.map(([a, b]) => new THREE.Vector2(a, b)), ...[...line].reverse().map(([a, b]) => new THREE.Vector2(-a, b))]);
  k.add(new THREE.ExtrudeGeometry(end, { depth: w - 0.02, bevelEnabled: false }).translate(0, 0, -(w - 0.02) / 2).rotateY(Math.PI / 2), wall, { y: y - 0.02, z });
}

/** A pointed roof on `sides` sides: 4 for a square tower `wide` across, more for a round one. */
export function spire(k: Kit, roof: Roof, { wide, h, sides, x = 0, y, z = 0 }: { wide: number; h: number; sides: number; x?: number; y: number; z?: number }) {
  const r = sides === 4 ? (wide / 2) * Math.SQRT2 : wide / 2;
  // in rings, so that the tiles narrow evenly to the top
  const g = new THREE.ConeGeometry(r, h, sides, 5).rotateY(sides === 4 ? Math.PI / 4 : 0);
  const uv = g.getAttribute('uv');
  const round = Math.max(1, Math.round((sides === 4 ? wide * 4 : Math.PI * wide) / SPAN_M));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * round, (uv.getY(i) * Math.hypot(h, wide / 2)) / SPAN_M);
  k.cover(roof.of, g, lit(roof.color), { x, y: y + h / 2, z });
}

/** One flat slope, from `y` at its top edge (z) down toward +z, tipped by `tilt`. */
export function lean(k: Kit, roof: Roof, { w, long, y, z, tilt }: { w: number; long: number; y: number; z: number; tilt: number }) {
  k.push(0, y, z, 0, tilt);
  k.cover(roof.of, sheet(w, 0.14, long), lit(roof.color), { z: long / 2 });
  k.pop();
}
