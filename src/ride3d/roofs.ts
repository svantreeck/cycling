/** Roofs for the buildings along the road: gables, a barn's bent roof, spires and lean-tos, in any covering. */
import * as THREE from 'three/webgpu';
import { isBarrel, lit, SPAN_M, TILE_ENDS, tileTop, type Facing } from './coverings';
import { cyl, PRISM, shade, SLAB, type Col, type Kit } from './kit';
import { face, fitted } from './walls';

export type Roof = Facing;
const RIDGE = cyl(6);
/** the upper half of it, lying down as below: the rest is inside the roof */
const RIDGE_TOP = new THREE.CylinderGeometry(0.5, 0.5, 1, 3, 1, false, Math.PI, Math.PI).translate(0, 0.5, 0);

/** a flat piece of roof round its own middle, `long` down its slope (+z), with its pattern to scale */
function sheet(wide: number, thick: number, long: number, of?: Roof['of']) {
  const g = new THREE.BoxGeometry(wide, thick, long);
  const uv = g.getAttribute('uv');
  const ends = of && isBarrel(of) && tileTop(of);
  for (let i = 0; i < uv.count; i++) {
    const [a, b] = [uv.getX(i), uv.getY(i)];
    // along its sides, the first 8 corners, lies a row of round tiles, and along the eaves, on the side facing +z, you see their ends
    if (ends && i < 8) uv.setXY(i, ends[0] + b * (ends[1] - ends[0]), (a * long) / SPAN_M);
    // straw runs down the ends of the roof as well, and is cut off short at the eaves
    else if (of === 'thatch' && i < 8) uv.setXY(i, (b * thick) / SPAN_M, (a * long) / SPAN_M);
    else if (of === 'thatch' && i >= 16) uv.setXY(i, (a * wide) / SPAN_M, (b * thick) / SPAN_M);
    else uv.setXY(i, (a * wide) / SPAN_M, ends && i >= 16 && i < 20 ? TILE_ENDS[b] : (b * long) / SPAN_M);
  }
  return g;
}

/** the straw over a thatched ridge: how far it comes down either side, how wide the scallops along its edge are, and how thick it is (m) */
const SADDLE = { down: 0.95, scallop: 0.95, deep: 0.24, thick: 0.13 };
/** One side of that, lying flat, its ridge along x at z 0 and its edge toward +z, and the hazel rods that hold it down. */
function saddle(k: Kit, color: Col, wide: number) {
  const { down, deep, thick } = SADDLE;
  const n = Math.max(2, Math.round(wide / SADDLE.scallop));
  const each = wide / n;
  const at = (i: number) => -wide / 2 + i * each;
  // from the shape's y, which goes up the roof
  const edge = Array.from({ length: n }, (_, i) => [0, 0.2, 0.5, 0.8].map((t) => new THREE.Vector2(at(i + t), -(down - deep) - deep * Math.sin(t * Math.PI)))).flat();
  const shape = new THREE.Shape([new THREE.Vector2(-wide / 2, 0), ...edge, new THREE.Vector2(wide / 2, -(down - deep)), new THREE.Vector2(wide / 2, 0)]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: false }).rotateX(-Math.PI / 2);
  k.cover('thatch', fitted(g), lit({ of: 'thatch', color: shade(color, 0.9) }));
  const rod = (x0: number, z0: number, x1: number, z1: number) =>
    k.add(ROD, '#6e5232', { x: (x0 + x1) / 2, y: thick + 0.015, z: (z0 + z1) / 2, ry: -Math.atan2(z1 - z0, x1 - x0), sx: Math.hypot(x1 - x0, z1 - z0), sz: 0.045 });
  const [z0, z1] = [0.24, 0.62];
  for (const z of [z0, z1]) rod(-wide / 2, z, wide / 2, z);
  for (let i = 0; i < n; i++) {
    rod(at(i), z0, at(i + 1), z1);
    rod(at(i), z1, at(i + 1), z0);
  }
}
const ROD = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** a row of round tiles along a ridge, `long` and standing up, each over the end of the next */
function ridgeTiles([left, right]: number[], wide: number, long: number) {
  const g = RIDGE_TOP.clone().scale(wide, long, wide);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, left + uv.getX(i) * (right - left), (uv.getY(i) * long) / SPAN_M);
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
  wall?: Col | Facing;
  /** its ends go on from a wall that is its building's front */
  front?: boolean;
  /** a barn's: steep, then flatter above */
  bent?: boolean;
}

/** A roof with its ridge along x. */
export function gable(k: Kit, roof: Roof, { w, d, h, y, z = 0, over = 0.35, eaves = 0.4, trim, wall, front, bent }: Gable) {
  const half = d / 2;
  const thick = roof.of === 'thatch' ? 0.42 : roof.of === 'metal' ? 0.1 : 0.18;
  // from the ridge down to the walls, on one side
  const line: [number, number][] = bent ? [[0, h], [half * 0.58, h * 0.68], [half, 0]] : [[0, h], [half, 0]];
  const color = lit(roof);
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
      k.cover(roof.of, () => sheet(w + over * 2, thick, long + 0.04, roof.of), color, { y: thick / 2 });
      if (trim) for (const e of [-1, 1]) k.add(SLAB, trim, { x: e * (w / 2 + over - 0.05), y: -0.1, sx: 0.12, sy: 0.3, sz: long });
      k.pop();
    }
  const cap = 0.4;
  const along = w + over * 2 + 0.08;
  const ridge = { x: -along / 2, y: y + h + thick * 0.75, z, rz: -Math.PI / 2 };
  if (isBarrel(roof.of)) {
    // their edges rest on the slopes, sunk in a little
    const steep = Math.atan2(h - line[1][1], line[1][0]);
    const rests = thick / Math.cos(steep) - (cap / 2) * Math.tan(steep) - 0.02;
    const ends = tileTop(roof.of);
    k.cover(roof.of, () => ridgeTiles(ends, cap, along), color, { ...ridge, y: y + h + rests });
  } else if (roof.of === 'thatch') {
    const tilt = Math.atan2(h - line[1][1], line[1][0]);
    for (const side of [0, Math.PI]) {
      k.push(0, y + h + thick / Math.cos(tilt), z, side, tilt);
      saddle(k, roof.color, along);
      k.pop();
    }
  } else k.add(RIDGE, shade(roof.color, 0.8), { ...ridge, sx: cap, sy: along, sz: cap });
  if (!wall) return;
  if (!bent) return face(k, wall, () => fitted(PRISM.clone().scale(w - 0.02, h, d - 0.02), y, typeof wall === 'object' && 'of' in wall ? { of: wall.of, w, d, front } : undefined), { y: y - 0.02, z });
  const end = new THREE.Shape([...line.map(([a, b]) => new THREE.Vector2(a, b)), ...[...line].reverse().map(([a, b]) => new THREE.Vector2(-a, b))]);
  face(k, wall, fitted(new THREE.ExtrudeGeometry(end, { depth: w - 0.02, bevelEnabled: false }).translate(0, 0, -(w - 0.02) / 2).rotateY(Math.PI / 2), y), { y: y - 0.02, z });
}

/** A pointed roof on `sides` sides: 4 for a square tower `wide` across, more for a round one. */
export function spire(k: Kit, roof: Roof, { wide, h, sides, x = 0, y, z = 0 }: { wide: number; h: number; sides: number; x?: number; y: number; z?: number }) {
  const r = sides === 4 ? (wide / 2) * Math.SQRT2 : wide / 2;
  // in rings, so that the tiles narrow evenly to the top
  const g = new THREE.ConeGeometry(r, h, sides, 5).rotateY(sides === 4 ? Math.PI / 4 : 0);
  const uv = g.getAttribute('uv');
  const round = Math.max(1, Math.round((sides === 4 ? wide * 4 : Math.PI * wide) / SPAN_M));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * round, (uv.getY(i) * Math.hypot(h, wide / 2)) / SPAN_M);
  k.cover(roof.of, g, lit(roof), { x, y: y + h / 2, z });
}

/** One flat slope, from `y` at its top edge (z) down toward +z, tipped by `tilt`. */
export function lean(k: Kit, roof: Roof, { w, long, y, z, tilt }: { w: number; long: number; y: number; z: number; tilt: number }) {
  k.push(0, y, z, 0, tilt);
  k.cover(roof.of, sheet(w, 0.14, long, roof.of), lit(roof), { z: long / 2 });
  k.pop();
}

/** Four slopes round a flat roof, meeting at the corners: `w` × `d` at the eaves, rising `h` over `inset` meters inwards. */
export function skirt(k: Kit, roof: Roof, { w, d, h, inset, y, z = 0 }: { w: number; d: number; h: number; inset: number; y: number; z?: number }) {
  const [pos, uv]: number[][] = [[], []];
  const long = Math.hypot(inset, h);
  for (let i = 0; i < 4; i++) {
    const [half, out] = i % 2 ? [d / 2, w / 2] : [w / 2, d / 2];
    const [cos, sin] = [Math.cos((i * Math.PI) / 2), Math.sin((i * Math.PI) / 2)];
    const corner = (e: number, up: number) => {
      const [a, b] = [e * (half - up * inset), out - up * inset];
      pos.push(a * cos + b * sin, up * h, b * cos - a * sin);
      uv.push(a / SPAN_M, (up * long) / SPAN_M);
    };
    for (const [e, up] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) corner(e, up);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  k.cover(roof.of, g, lit(roof), { y, z });
}
