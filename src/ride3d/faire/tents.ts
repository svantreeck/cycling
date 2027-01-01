/**
 * Tents and awnings of striped cloth. They go into two kits: `c`, whose material is smooth and shows both its sides, takes the
 * cloth, and `k` the poles and ropes. Each is drawn in their current frame, on y = 0, its front to +z.
 */
import * as THREE from 'three/webgpu';
import { LINE } from '../camp';
import { SPAN_M } from '../coverings';
import { BLOB, BOX, cyl, shade, type Col, type Kit } from '../kit';
import { fitted } from '../walls';

export interface Tenting {
  c: Kit;
  k: Kit;
}
/** two colors that go by turns */
export type Stripes = readonly [Col, Col];

const POLE = cyl(6);
const OAK = '#7a5a40';
const GOLD = '#d9ac3f';
const ROPE = '#e3d9c0';
const DARK = '#2b2420';
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** flat pieces of cloth, each from corner to corner */
export function sheets(...pieces: [number, number, number][][]): THREE.BufferGeometry {
  const pos = pieces.flatMap((p) => p.slice(2).flatMap((q, i) => [...p[0], ...p[i + 1], ...q]));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return fitted(g);
}

/** a spot on a tent's outline, seen from above: which way is out there, and where on its ridge it hangs from, along x */
interface Spot {
  nx: number;
  nz: number;
  over: number;
}
/** a stripe is two pieces wide */
const WIDE = 2;

/** The outline of a round tent `r` out, pulled apart by `long` meters along x: from the middle of the front round by the right. */
function outline(r: number, long: number, pieces: number): Spot[] {
  const straight = long ? 2 * Math.max(1, Math.round((long * pieces) / (2 * Math.PI * r) / 2)) : 0;
  const line = (n: number, from: number, to: number, nz: number) => Array.from({ length: n }, (_, i): Spot => ({ nx: 0, nz, over: from + ((to - from) * i) / n }));
  const bow = (from: number, over: number) => Array.from({ length: pieces / 2 }, (_, i): Spot => ({ nx: Math.sin(from + (i / pieces) * 2 * Math.PI), nz: Math.cos(from + (i / pieces) * 2 * Math.PI), over }));
  const h = long / 2;
  return [...line(straight / 2, 0, h, 1), ...bow(0, h), ...line(straight, h, -h, -1), ...bow(Math.PI, -h), ...line(straight / 2, -h, 0, 1)];
}

/** Cloth all round an outline, from the bottom up: how far out it is, and how high. In stripes, but where `open` says there's none. */
function skin(c: Kit, spots: Spot[], side: [out: number, y: number][], stripes: Stripes, open: (i: number) => boolean = () => false) {
  const n = spots.length;
  const all = new THREE.BufferGeometry();
  all.setAttribute('position', new THREE.Float32BufferAttribute(spots.flatMap(({ nx, nz, over }) => side.flatMap(([out, y]) => [over + nx * out, y, nz * out])), 3));
  // its folds run down it, and out from the middle of its front by both sides, so that they meet again at the back
  const [out] = side[0];
  let round = 0;
  const along = spots.map((s, i) => (i ? (round += Math.hypot(s.over + s.nx * out - spots[i - 1].over - spots[i - 1].nx * out, (s.nz - spots[i - 1].nz) * out)) : 0));
  let [down, last] = [0, side[0]];
  const depths = side.map((s) => ((down += Math.hypot(s[0] - last[0], s[1] - last[1])), (last = s), down));
  all.setAttribute('uv', new THREE.Float32BufferAttribute(along.flatMap((a) => depths.flatMap((d) => [Math.min(a, round - a) / SPAN_M, d / SPAN_M])), 2));
  const of = (i: number) =>
    side.slice(1).flatMap((_, j) => {
      const [a, b] = [i, (i + 1) % n].map((s) => s * side.length + j);
      return [a, b, b + 1, a, b + 1, a + 1];
    });
  all.setIndex(spots.flatMap((_, i) => of(i)));
  all.computeVertexNormals();
  stripes.forEach((color, s) => {
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, all.getAttribute(name));
    g.setIndex(spots.flatMap((_, i) => (Math.floor(i / WIDE) % 2 === s && !open(i) ? of(i) : [])));
    if (g.index!.count) c.add(g, color);
  });
}

/** the points that hang all round its eaves, each in the color its stripe isn't */
function points(c: Kit, spots: Spot[], out: number, y: number, long: number, stripes: Stripes) {
  const at = ({ nx, nz, over }: Spot, up: number): [number, number, number] => [over + nx * out, up, nz * out];
  stripes.forEach((color, s) =>
    c.add(
      sheets(
        ...spots.flatMap((p, i) => {
          if (Math.floor(i / WIDE) % 2 === s) return [];
          const q = spots[(i + 1) % spots.length];
          const mid = { nx: (p.nx + q.nx) / 2, nz: (p.nz + q.nz) / 2, over: (p.over + q.over) / 2 };
          return [[at(p, y), at(mid, y - long), at(q, y)]];
        }),
      ),
      color,
    ),
  );
}

export interface Tent {
  /** how far out its walls are, and how much longer than that it is along x (m) */
  r: number;
  long?: number;
  /** its walls, and its roof over them (m) */
  wall: number;
  roof: number;
  stripes: Stripes;
  /** no walls on the front, but posts */
  open?: boolean;
  /** no door, and no ropes: a turret */
  bare?: boolean;
}

/** A tent with a roof that sweeps up to a point, or to a ridge if it's long. Gives how high that is. */
export function tent({ c, k }: Tenting, { r, long = 0, wall, roof, stripes, open, bare }: Tent) {
  const spots = outline(r, long, 24);
  const top = wall + roof;
  const eaves = r + 0.26;
  const front = (i: number) => {
    const [a, b] = [spots[i], spots[(i + 1) % spots.length]];
    return a.nz + b.nz > 1.2;
  };
  skin(c, spots, [[r * 1.03, 0], [r, wall]], stripes, open ? front : undefined);
  skin(c, spots, [[eaves, wall - 0.06], [r * 0.72, wall + roof * 0.27], [r * 0.4, wall + roof * 0.58], [r * 0.15, wall + roof * 0.86], [0.03, top]], stripes);
  points(c, spots, eaves, wall - 0.05, 0.36, stripes);
  if (open) {
    // what holds its front up, and the way in, dark
    spots.forEach((s, i) => {
      if (s.nz > 0.75 && i % 2 === 0) k.add(POLE, OAK, { x: s.over + s.nx * r, z: s.nz * r, sx: 0.12, sy: wall, sz: 0.12 });
    });
  } else if (!bare) {
    // its door: dark inside, with a flap tied back on each side
    const z = r * 1.02 + 0.05;
    c.add(sheets([[-0.62, 0, z], [0.62, 0, z], [0.42, 1.35, z], [0, wall * 0.93, z - 0.02], [-0.42, 1.35, z]]), DARK);
    for (const e of [-1, 1]) c.add(sheets([[e * 0.02, wall * 0.95, z + 0.02], [e * 0.52, 1.1, z + 0.13], [e * 0.98, 0.02, z + 0.02], [e * 0.78, 1, z - 0.02]]), shade(stripes[0], 1.08));
  }
  const ends = long ? [-long / 2, long / 2] : [0];
  for (const x of ends) {
    k.add(POLE, OAK, { x, y: top - 0.1, sx: 0.1, sy: 0.4, sz: 0.1 });
    k.add(BLOB, GOLD, { x, y: top + 0.34, sx: 0.24, sy: 0.24, sz: 0.24 });
  }
  // ropes to pegs
  spots.forEach((s, i) => {
    if (bare || i % 3 || (s.nz > 0.8 && Math.abs(s.over + s.nx * r) < 1.6)) return;
    const [x, z] = [s.over + s.nx * (r + 1.5), s.nz * (r + 1.5)];
    k.tube(LINE, ROPE, V(s.over + s.nx * eaves, wall - 0.05, s.nz * eaves), V(x, 0.03, z), 0.035);
    k.add(BOX, OAK, { x, y: -0.1, z, sx: 0.07, sy: 0.26, sz: 0.07 });
  });
  return top;
}

/** An awning over four posts, `w` × `d`, its ridge along x: `h` to its eaves, rising by `rise`. Stripes go down both its slopes. */
export function canopy({ c, k }: Tenting, { w, d, h, rise, stripes, n = 9 }: { w: number; d: number; h: number; rise: number; stripes: Stripes; n?: number }) {
  const [hw, hd] = [w / 2 + 0.2, d / 2 + 0.2];
  const line: [number, number][] = [[hd, h], [hd * 0.5, h + rise * 0.44], [0, h + rise]];
  stripes.forEach((color, s) => {
    const own = Array.from({ length: n }, (_, i) => i).filter((i) => i % 2 === s);
    const x = (i: number) => -hw + (2 * hw * i) / n;
    c.add(
      sheets(
        ...own.flatMap((i) => [-1, 1].flatMap((e) => line.slice(1).map(([z1, y1], j): [number, number, number][] => [[x(i), line[j][1], e * line[j][0]], [x(i + 1), line[j][1], e * line[j][0]], [x(i + 1), y1, e * z1], [x(i), y1, e * z1]]))),
      ),
      color,
    );
    // the points along its edges, two to a stripe
    c.add(sheets(...own.flatMap((i) => [-1, 1].flatMap((e) => [0, 0.5].map((f): [number, number, number][] => [[x(i + f), h + 0.02, e * hd], [x(i + f + 0.25), h - 0.32, e * hd], [x(i + f + 0.5), h + 0.02, e * hd]])))), stripes[1 - s]);
  });
  for (const e of [-1, 1]) {
    c.add(sheets([[e * hw, h, -hd], [e * hw, h, hd], [e * hw, h + rise * 0.44, hd * 0.5], [e * hw, h + rise, 0], [e * hw, h + rise * 0.44, -hd * 0.5]]), stripes[0]);
    for (const z of [-1, 1]) k.add(POLE, OAK, { x: (e * w) / 2, y: -0.2, z: (z * d) / 2, sx: 0.13, sy: h + 0.24, sz: 0.13 });
  }
  k.add(POLE, OAK, { x: -hw - 0.1, y: h + rise - 0.03, rz: -Math.PI / 2, sx: 0.1, sy: 2 * hw + 0.2, sz: 0.1 });
}
