/**
 * Shapes that are smooth all the way round, for materials that aren't flat-shaded: the walls of a building with rounded corners,
 * whose bands of windows, stripes and roof follow the same outline, and towers and their pointed roofs, as if turned on a wheel.
 */
import * as THREE from 'three/webgpu';
import { SPAN_M } from './coverings';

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

/** one side of a tower, from the bottom up: how far out it is, and how high */
export type Side = [r: number, y: number][];

/**
 * What a side makes when it's turned all the way round, in so many pieces. It has an edge at each of its corners, unless it `bends`:
 * then it's smooth from the bottom up too. A covering's picture goes a whole number of times round it.
 */
export function turned(side: Side, pieces = 28, bends = false): THREE.BufferGeometry {
  const [pos, way, uv, of]: number[][] = [[], [], [], []];
  const round = Math.max(1, Math.round((2 * Math.PI * Math.max(...side.map(([r]) => r))) / SPAN_M));
  // which way each part of it faces: out, and up
  const facing = side.slice(1).map(([r, y], i) => new THREE.Vector2(y - side[i][1], side[i][0] - r).normalize());
  const between = (i: number, k: number) => (bends && facing[k] ? facing[i].clone().add(facing[k]).normalize() : facing[i]);
  let up = side[0][1];
  for (let i = 0; i < facing.length; i++) {
    const ends = [side[i], side[i + 1]];
    const long = Math.hypot(ends[1][0] - ends[0][0], ends[1][1] - ends[0][1]);
    const first = pos.length / 3;
    ends.forEach(([r, y], e) => {
      const n = between(i, e ? i + 1 : i - 1);
      for (let j = 0; j <= pieces; j++) {
        const a = (j / pieces) * Math.PI * 2;
        const [sin, cos] = [Math.sin(a), Math.cos(a)];
        pos.push(r * sin, y, r * cos);
        way.push(n.x * sin, n.y, n.x * cos);
        uv.push((j / pieces) * round, (up + e * long) / SPAN_M);
      }
    });
    up += long;
    for (let j = 0; j < pieces; j++) {
      const [a, b, c, d] = [first + j, first + j + 1, first + pieces + 1 + j, first + pieces + 2 + j];
      if (ends[0][0]) of.push(a, b, d);
      if (ends[1][0]) of.push(a, d, c);
    }
  }
  return shape(pos, way, uv, of);
}

/** Blocks round the top of a round wall, on y = 0, with as wide gaps between them: `r` to their outside, `thick`, and `h` high. */
export function crown(r: number, n: number, h: number, thick = 0.6): THREE.BufferGeometry {
  const [pos, way, uv, of]: number[][] = [[], [], [], []];
  const half = Math.PI / n / 1.75;
  const inside = r - thick;
  const quad = (corners: [a: number, r: number, y: number][], facing: (a: number) => [number, number, number]) => {
    const first = pos.length / 3;
    for (const [a, out, y] of corners) {
      pos.push(Math.sin(a) * out, y, Math.cos(a) * out);
      way.push(...facing(a));
      uv.push((a * r) / SPAN_M, (y + r - out) / SPAN_M);
    }
    of.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  for (let i = 0; i < n; i++) {
    const mid = (i / n) * Math.PI * 2;
    const [from, to] = [mid - half, mid + half];
    for (const [a, b] of [[from, mid], [mid, to]]) {
      quad([[a, r, 0], [b, r, 0], [b, r, h], [a, r, h]], (t) => [Math.sin(t), 0, Math.cos(t)]);
      quad([[b, inside, 0], [a, inside, 0], [a, inside, h], [b, inside, h]], (t) => [-Math.sin(t), 0, -Math.cos(t)]);
      quad([[a, r, h], [b, r, h], [b, inside, h], [a, inside, h]], () => [0, 1, 0]);
    }
    quad([[to, r, 0], [to, inside, 0], [to, inside, h], [to, r, h]], (t) => [Math.cos(t), 0, -Math.sin(t)]);
    quad([[from, inside, 0], [from, r, 0], [from, r, h], [from, inside, h]], (t) => [-Math.cos(t), 0, Math.sin(t)]);
  }
  return shape(pos, way, uv, of);
}

function shape(pos: number[], way: number[], uv: number[], of: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(way, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g.setIndex(of);
}
