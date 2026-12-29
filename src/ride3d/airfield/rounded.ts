/** Walls that run round a building with rounded corners, smooth all the way: its bands of windows, its stripes and its roof follow the same outline. */
import * as THREE from 'three/webgpu';
import { SPAN_M } from '../coverings';

/** a spot on an outline seen from above, and which way is out there */
interface Spot {
  x: number;
  z: number;
  nx: number;
  nz: number;
}
export type Outline = Spot[];

/** a corner is made of pieces that turn by about this much (rad) */
const TURN = 0.21;

/**
 * A rectangle from (x0, z0) to (x1, z1), each corner rounded off by its own radius: the front right one (+x, +z), the back
 * right, the back left, and the front left. It goes round once, from the front right corner on.
 */
export function roundedBox(x0: number, x1: number, z0: number, z1: number, radii: [number, number, number, number]): Outline {
  const corners: [x: number, z: number, from: number][] = [[x1, z1, 0], [x1, z0, 1], [x0, z0, 2], [x0, z1, 3]];
  return corners.flatMap(([x, z, i]) => {
    // from facing the front, round by the right
    const r = Math.max(radii[i], 0.001);
    const [cx, cz] = [x - Math.sign(x - (x0 + x1) / 2) * r, z - Math.sign(z - (z0 + z1) / 2) * r];
    const n = Math.max(1, Math.ceil(Math.PI / 2 / TURN / (radii[i] ? 1 : 99)));
    return Array.from({ length: n + 1 }, (_, k) => {
      const a = ((i + k / n) * Math.PI) / 2;
      const [nx, nz] = [Math.sin(a), Math.cos(a)];
      return { x: cx + nx * r, z: cz + nz * r, nx, nz };
    });
  });
}

/** Where it would be so far out from it. */
const outBy = (line: Outline, out: number) => line.map((s) => ({ ...s, x: s.x + s.nx * out, z: s.z + s.nz * out }));

/** The wall along it from one height to another, `out` meters out from it. `open`: it doesn't close, from its last spot to its first. */
export function wall(outline: Outline, y0: number, y1: number, { out = 0, open = false } = {}): THREE.BufferGeometry {
  const line = outBy(outline, out);
  if (!open) line.push(line[0]);
  const [pos, way, uv, of]: number[][] = [[], [], [], []];
  let along = 0;
  line.forEach((s, i) => {
    if (i) along += Math.hypot(s.x - line[i - 1].x, s.z - line[i - 1].z);
    for (const y of [y0, y1]) {
      pos.push(s.x, y, s.z);
      way.push(s.nx, 0, s.nz);
      uv.push(along / SPAN_M, y / SPAN_M);
    }
    const n = i * 2;
    if (i) of.push(n - 2, n, n - 1, n - 1, n, n + 1);
  });
  return shape(pos, way, uv, of);
}

/** What closes it on top, or underneath: it has to be nowhere hollow. */
export function lid(outline: Outline, y: number, { out = 0, under = false } = {}): THREE.BufferGeometry {
  const line = outBy(outline, out);
  const [pos, way, uv, of]: number[][] = [[], [], [], []];
  line.forEach((s, i) => {
    pos.push(s.x, y, s.z);
    way.push(0, under ? -1 : 1, 0);
    uv.push(s.x / SPAN_M, s.z / SPAN_M);
    if (i > 1) of.push(...(under ? [0, i, i - 1] : [0, i - 1, i]));
  });
  return shape(pos, way, uv, of);
}

/** Spots along part of it, about so far apart, from one share of its length to another: for posts, or for what stands between windows. */
export function spotsOn(outline: Outline, every: number, from = 0, to = 1): Spot[] {
  const line = [...outline, outline[0]];
  const ends = [0];
  for (let i = 1; i < line.length; i++) ends.push(ends[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z));
  const [a, b] = [from, to].map((f) => f * ends[ends.length - 1]);
  const n = Math.max(1, Math.round((b - a) / every));
  return Array.from({ length: n + 1 }, (_, k) => {
    const s = a + ((b - a) * k) / n;
    const i = Math.min(line.length - 1, Math.max(1, ends.findIndex((e) => e >= s - 1e-6)));
    const t = (s - ends[i - 1]) / (ends[i] - ends[i - 1] || 1);
    const [p, q] = [line[i - 1], line[i]];
    const [nx, nz] = [p.nx + (q.nx - p.nx) * t, p.nz + (q.nz - p.nz) * t];
    const long = Math.hypot(nx, nz);
    return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t, nx: nx / long, nz: nz / long };
  });
}

function shape(pos: number[], way: number[], uv: number[], of: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(way, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g.setIndex(of);
}
