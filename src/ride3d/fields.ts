/** What grows in the fields beside the road: tulips, lavender, sunflowers, vines and fruit trees. */
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BLOB, BOX, CYL12, CYL8, cyl, Kit, pick, rng, ROCK, shade, SLAB, type Col } from './kit';

/** the height of the ground at a spot in the field */
export type Ground = (x: number, z: number) => number;
interface Field {
  k: Kit;
  ground: Ground;
  rand: () => number;
  /** fewer flowers, for the lightest graphics */
  low: boolean;
}

const STEM = cyl(4);
const TRUNK = cyl(6, 0.34);

/** a flat shape from its corners, a triangle at a time, seen from both sides */
function leaf(tris: number[][]) {
  const at = tris.flatMap((t) => [...t, t[0], t[1], t[2], t[6], t[7], t[8], t[3], t[4], t[5]]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return g;
}
/** a long leaf that stands up and bends over toward +x, 1 m tall */
const BLADE = leaf([
  [0.12, 0.6, 0.13, 0.12, 0.6, -0.13, 0, 0, 0],
  [0.12, 0.6, -0.13, 0.12, 0.6, 0.13, 0.42, 1, 0],
]);
/** a wide leaf that reaches out along +x and droops, 1 m long */
const BROAD = leaf([
  [0, 0, 0, 0.45, 0.16, 0.32, 0.45, 0.22, 0],
  [0, 0, 0, 0.45, 0.22, 0, 0.45, 0.16, -0.32],
  [0.45, 0.22, 0, 0.45, 0.16, 0.32, 1, -0.14, 0],
  [0.45, 0.22, 0, 1, -0.14, 0, 0.45, 0.16, -0.32],
]);
/** just positions and normals, so that shapes of every kind merge */
const bare = (g: THREE.BufferGeometry) => {
  const flat = g.index ? g.toNonIndexed() : g.clone();
  flat.deleteAttribute('uv');
  return flat;
};
const placed = (g: THREE.BufferGeometry, x: number, y: number, z: number, s: [number, number, number], r: [number, number, number] = [0, 0, 0]) =>
  bare(g).applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')), new THREE.Vector3(...s)));

/** the way the ground tips from `z` to `z + long`, for a frame in its middle */
function lie(ground: Ground, x: number, z: number, long: number) {
  const [a, b] = [ground(x, z), ground(x, z + long)];
  return { y: (a + b) / 2, rx: Math.atan2(a - b, long) };
}

const TULIPS: Col[] = ['#e23b3b', '#f4c430', '#ff7fa0', '#f8f3ea', '#ee7f2d', '#9a59b8'];

/** beds of tulips, a color to a row */
export function tulips({ k, ground, rand, low }: Field) {
  const LONG = 2;
  // an open cup with pointed petals, dark inside
  const cup = mergeGeometries([bare(new THREE.CylinderGeometry(0.5, 0.3, 0.8, 5, 1, true).translate(0, 0.4, 0)), bare(new THREE.ConeGeometry(0.5, 0.5, 5, 1, true).rotateX(Math.PI).translate(0, 0.55, 0))]);
  const n = low ? 6 : 12;
  const beds = [1, 2, 3].map((s) => {
    const r = rng(s * 977);
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < n; i++) {
      const x = ((i % 3) - 1) * 0.52 + (r() - 0.5) * 0.36;
      const z = -LONG / 2 + ((Math.floor(i / 3) + 0.5) * LONG) / (n / 3) + (r() - 0.5) * 0.3;
      const h = 0.62 + r() * 0.24;
      const wide = 0.32 + r() * 0.1;
      parts.push(placed(cup, x, h, z, [wide, 0.42, wide], [(r() - 0.5) * 0.4, r() * 6, (r() - 0.5) * 0.4]));
      for (let j = 0; j < 2; j++) parts.push(placed(BLADE, x, 0.02, z, [0.5, 0.5 + r() * 0.22, 0.75], [0, r() * 6, 0]));
    }
    return mergeGeometries(parts);
  });
  const o = Math.floor(rand() * TULIPS.length);
  for (let i = 0, x = -14.4; x <= 14.4; x += 2.4, i++) {
    const color = TULIPS[(i + o) % TULIPS.length];
    const tones = [0.86, 1, 1.12].map((by) => shade(color, by));
    // no two rows end at the same place
    const [from, to] = [-18 + Math.floor(rand() * 2) * LONG, 14 - Math.floor(rand() * 2) * LONG];
    for (let z = from; z < to; z += LONG) {
      const { y, rx } = lie(ground, x, z, LONG);
      k.push(x + (rand() - 0.5) * 0.16, y, z + LONG / 2, 0, rx);
      k.add(SLAB, '#5f4a35', { sx: 1.9, sy: 0.24, sz: LONG + 0.06 });
      k.add(beds[Math.floor(rand() * 3)], (a, b, c) => (b < 0.6 ? (b < 0.2 ? '#3f6e35' : '#5b8f42') : tones[Math.abs(Math.floor(a * 7 + c * 5)) % 3]), { y: 0.08, ry: rand() < 0.5 ? Math.PI : 0 });
      k.pop();
    }
  }
}

/** lavender in long rows of round clumps, with beehives beside it */
export function lavender({ k, ground, rand, low }: Field) {
  const spike = bare(new THREE.SphereGeometry(0.5, 3, 2));
  const n = low ? 10 : 24;
  const clumps = [1, 2, 3].map((s) => {
    const r = rng(s * 1201);
    const parts = [placed(ROCK, 0, 0.2, 0, [1.05, 0.75, 1.2])];
    for (let i = 0; i < n; i++) {
      // out from the middle, the outer ones leaning further
      const a = i * 2.4;
      const out = Math.sqrt((i + 0.5) / n);
      const h = 1.05 - out * 0.4 + r() * 0.14;
      parts.push(placed(spike, Math.cos(a) * out * 0.72, h, Math.sin(a) * out * 0.84, [0.17, 0.6, 0.17], [Math.sin(a) * out * 0.7, 0, -Math.cos(a) * out * 0.7]));
    }
    return mergeGeometries(parts);
  });
  const tones: Col[] = ['#8a68cf', '#a07fe0', '#7a59bd', '#b598ea'];
  for (let x = -14; x <= 14; x += 2.8)
    for (let z = -18 + rand() * 1.5; z <= 14; z += 1.45) {
      const s = 0.9 + rand() * 0.3;
      k.add(clumps[Math.floor(rand() * 3)], (a, b, c) => (Math.hypot(a, c) < 0.62 && b < 0.58 ? '#7f9c70' : tones[Math.abs(Math.floor(a * 9 + c * 7)) % 4]), { x: x + (rand() - 0.5) * 0.24, y: ground(x, z) - 0.08, z, ry: rand() * 6, sx: s, sy: s, sz: s });
    }
  for (let i = 0; i < 5; i++) {
    const z = -6 + i * 3;
    const y = ground(19, z);
    const c = pick(rand, ['#f2efe8', '#f3d77a', '#9fc3d9', '#f2b8a0']);
    for (const s of [-0.38, 0.38]) k.add(BOX, '#6b5a48', { x: 19 + s, y: y - 0.3, z, sx: 0.12, sy: 0.55, sz: 0.9 });
    for (const [h, tall] of [[0.24, 0.42], [0.69, 0.34]]) {
      k.add(BOX, c, { x: 19, y: y + h, z, sx: 1, sy: tall, sz: 1 });
      k.add(BOX, shade(c, 0.82), { x: 19, y: y + h + tall, z, sx: 1.06, sy: 0.03, sz: 1.06 });
    }
    k.add(BOX, '#2f2a26', { x: 18.48, y: y + 0.27, z, sx: 0.06, sy: 0.07, sz: 0.55 });
    k.add(BOX, '#8a9097', { x: 19, y: y + 1.06, z, sx: 1.18, sy: 0.12, sz: 1.18 });
  }
}

/** sunflowers with their heads all turned the same way, and a scarecrow */
export function sunflowers({ k, ground, rand, low }: Field) {
  // two rings of petals, facing +z
  const petals = [0, 1].flatMap((ring) =>
    Array.from({ length: 11 }, (_, i) => {
      const a = ((i + ring * 0.5) / 11) * Math.PI * 2;
      const at = (r: number, off: number, z: number) => [Math.cos(a + off) * r, Math.sin(a + off) * r, z];
      return [...at(0.2, -0.3, 0), ...at(ring ? 0.56 : 0.5, 0, ring ? -0.03 : 0.12), ...at(0.2, 0.3, 0)];
    }),
  );
  const flower = leaf(petals);
  const face = new THREE.SphereGeometry(0.25, 9, 3, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1, 0.45);
  const back = new THREE.ConeGeometry(0.24, 0.2, 7, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -0.08);
  const step = low ? 2.6 : 1.7;
  for (let x = -14; x <= 14; x += 2.3)
    for (let z = -16; z <= 12; z += step) {
      if (rand() < 0.05) continue;
      const [px, pz] = [x + (rand() - 0.5) * 0.4, z + (rand() - 0.5) * 0.5];
      const y = ground(px, pz);
      const h = 1.9 + rand() * 0.8;
      const s = 1.05 + rand() * 0.4;
      k.push(px, y, pz, (rand() - 0.5) * 0.6);
      k.add(STEM, '#5b8a3c', { y: -0.2, sx: 0.13, sy: h + 0.2, sz: 0.13 });
      for (let i = 0; i < 4; i++) k.add(BROAD, i % 2 ? '#4a7a34' : '#588c3c', { y: h * (0.25 + i * 0.16), ry: i * 2.3 + rand(), rz: 0.15, sx: 0.85 - i * 0.08, sy: 0.9, sz: 0.85 });
      // the heads hang forward a little
      k.push(0, h, 0.1, 0, 0.15 + rand() * 0.35);
      k.add(flower, rand() < 0.3 ? '#f7b526' : '#ffd23a', { rz: rand(), sx: s, sy: s, sz: s });
      k.add(face, (a, b) => (Math.hypot(a, b) < 0.13 ? '#3b2814' : '#6b451f'), { sx: s, sy: s, sz: s });
      k.add(back, '#5b8a3c', { sx: s, sy: s, sz: s });
      k.pop();
      k.pop();
    }
  // the scarecrow: a checked shirt on a cross of poles, straw at the cuffs, and a wide hat
  const y = ground(0, 15.5);
  k.push(0, y, 15.5);
  k.add(BOX, '#6b4a33', { y: -0.3, sx: 0.13, sy: 3, sz: 0.13 });
  k.add(BOX, '#6b4a33', { y: 1.92, sx: 2.3, sy: 0.11, sz: 0.11 });
  k.add(cyl(8, 0.36), '#3a6ea5', { y: 1.05, sx: 0.95, sy: 1.05, sz: 0.6 });
  k.add(BOX, '#2c4f7a', { y: 1.35, sx: 0.98, sy: 0.12, sz: 0.62 });
  for (const s of [-1, 1]) {
    k.add(CYL8, '#3a6ea5', { x: s * 0.3, y: 1.96, rz: -s * (Math.PI / 2 + 0.12), sx: 0.36, sy: 0.72, sz: 0.36 });
    for (let i = 0; i < 4; i++) k.add(BLADE, '#dcb95f', { x: s * 0.98, y: 1.86, rx: i * 1.6, rz: -s * 1.7, sx: 0.4, sy: 0.36, sz: 0.5 });
  }
  k.add(BLOB, '#dcc08a', { y: 2.52, sx: 0.55, sy: 0.62, sz: 0.55 });
  k.add(CYL12, '#c9a04a', { y: 2.7, rx: 0.08, sx: 1.15, sy: 0.05, sz: 1.15 });
  k.add(cyl(8, 0.36), '#c9a04a', { y: 2.72, rx: 0.08, sx: 0.56, sy: 0.36, sz: 0.56 });
  k.add(CYL8, '#8a3b2f', { y: 2.74, rx: 0.08, sx: 0.6, sy: 0.08, sz: 0.6 });
  k.pop();
}

/** a bunch of grapes hanging from its top, 1 m long */
const BUNCH = (() => {
  const grape = new THREE.OctahedronGeometry(0.5, 0);
  const spots: [number, number, number][] = [[0.14, -0.18, 0.06], [-0.16, -0.22, -0.06], [0.02, -0.48, 0.02], [0, -0.76, 0.02]];
  return mergeGeometries(spots.map(([x, y, z], i) => placed(grape, x, y, z, [0.44, 0.38, 0.44], [i, i * 2, 0])));
})();

/** rows of vines trained along wires, with grapes on them */
export function vines({ k, ground, rand, low }: Field) {
  const greens: Col[] = pick(rand, [
    ['#4f7d3a', '#5f8a3a', '#6f9a42', '#44702f'],
    ['#5f8a3a', '#7d9438', '#a8932f', '#4f7d3a'],
  ]);
  const grapes: Col = pick(rand, ['#4b2650', '#5a2f63', '#b9c25a']);
  const LONG = 4;
  for (let x = -15; x <= 15; x += 3.75) {
    const post = (z: number, lean: number) => k.add(BOX, '#7a5c43', { x, y: ground(x, z) - 0.4, z, rx: lean, sx: 0.13, sy: 2.4, sz: 0.13 });
    for (let z = -16; z < 14 - 0.1; z += LONG) {
      const { y, rx } = lie(ground, x, z, LONG);
      const long = Math.min(LONG, 14 - z);
      post(z, z === -16 ? -0.14 : 0);
      k.push(x, y, z + LONG / 2, 0, rx);
      const off = (long - LONG) / 2;
      // bare earth along the row
      k.add(SLAB, '#7d6146', { z: off, sx: 1.1, sy: 0.16, sz: long + 0.05 });
      for (const h of [0.85, 1.35, 1.8]) k.add(SLAB, '#9aa0a4', { y: h, z: off, sx: 0.03, sy: 0.03, sz: long });
      for (let i = 0; i < 2; i++) {
        const at = -LONG / 2 + (i + 0.5) * (LONG / 2);
        if (at > long - LONG / 2) continue;
        // a gnarled stem that bends up to the wire
        const [a, b, c] = [new THREE.Vector3(0, -0.2, at), new THREE.Vector3((rand() - 0.5) * 0.26, 0.45, at + (rand() - 0.5) * 0.3), new THREE.Vector3(0, 0.95, at + (rand() - 0.5) * 0.3)];
        k.tube(TRUNK, '#5a4030', a, b, 0.2);
        k.tube(TRUNK, '#5a4030', b, c, 0.16);
      }
      const n = low ? 7 : 13;
      for (let i = 0; i < n; i++) {
        const at = -LONG / 2 + ((i + rand()) / n) * long;
        const s = 0.55 + rand() * 0.4;
        k.add(ROCK, pick(rand, greens), { x: (rand() - 0.5) * 0.34, y: 0.98 + (i % 3) * 0.36 + rand() * 0.16, z: at, rx: rand() * 3, ry: rand() * 3, sx: s, sy: s * 0.85, sz: s * 1.2 });
      }
      // and a shoot or two above the wires
      for (let i = 0; i < 3; i++) k.add(BLADE, pick(rand, greens), { y: 1.7, z: -LONG / 2 + rand() * long, ry: rand() * 6, sx: 0.6, sy: 0.6 + rand() * 0.3, sz: 1.3 });
      for (const s of [-1, 1])
        for (let i = 0; i < (low ? 1 : 2); i++)
          if (rand() < 0.8) k.add(BUNCH, grapes, { x: s * 0.33, y: 1.02 + rand() * 0.12, z: -LONG / 2 + 0.4 + rand() * (long - 0.8), ry: rand() * 6, sx: 0.42, sy: 0.55, sz: 0.42 });
      k.pop();
    }
    post(14, 0.14);
  }
}

export interface Fruit {
  crowns: Col[];
  /** or in blossom */
  fruit: Col | null;
  /** how wide and how tall the crown is (m) */
  wide: number;
  tall: number;
}
export const FRUITS: Fruit[] = [
  { crowns: ['#3f6e2f', '#4a7a3a', '#558544'], fruit: '#d63a2f', wide: 3.9, tall: 2.7 },
  { crowns: ['#f4c6d6', '#f7d9e3', '#eab3c8'], fruit: null, wide: 4.3, tall: 2.6 },
  { crowns: ['#4a7a3a', '#557f3a', '#3f6e2f'], fruit: '#e8a33a', wide: 3.6, tall: 2.8 },
  { crowns: ['#4f7d3a', '#5d8b44', '#3f6e2f'], fruit: '#dcd24a', wide: 2.9, tall: 4 },
];

/** rows of fruit trees with a picker's ladder, and crates of the crop at the front */
export function orchard({ k, ground, rand, low }: Field, { crowns, fruit, wide, tall }: Fruit) {
  for (let ix = 0; ix < 6; ix++)
    for (let iz = 0; iz < 5; iz++) {
      const x = -16 + ix * 6.4 + (rand() - 0.5) * 0.9;
      const z = -15 + iz * 6.6 + (rand() - 0.5) * 0.9;
      const s = 0.82 + rand() * 0.34;
      k.push(x, ground(x, z), z, rand() * 6);
      // a short trunk that forks into the crown
      const fork = new THREE.Vector3((rand() - 0.5) * 0.4, 1.25 * s, (rand() - 0.5) * 0.4);
      k.tube(TRUNK, '#6b4d38', new THREE.Vector3(0, -0.3, 0), fork, 0.46 * s);
      const n = 4;
      const mid = 1.6 * s + (tall * s) / 2;
      const balls: [THREE.Vector3, number][] = [[new THREE.Vector3(0, mid + tall * 0.2 * s, 0), 0.72]];
      for (let i = 0; i < n; i++) {
        const a = ((i + rand() * 0.5) / n) * Math.PI * 2;
        const at = new THREE.Vector3(Math.cos(a) * wide * 0.26 * s, mid + (rand() - 0.6) * tall * 0.3 * s, Math.sin(a) * wide * 0.26 * s);
        balls.push([at, 0.56 + rand() * 0.14]);
        if (i < 3) k.tube(TRUNK, '#6b4d38', fork, at, 0.24 * s);
      }
      for (const [at, by] of balls) k.add(BLOB, pick(rand, crowns), { x: at.x, y: at.y, z: at.z, rx: rand() * 3, ry: rand() * 3, sx: wide * by * s, sy: tall * by * 0.95 * s, sz: wide * by * s });
      for (let j = 0; j < (low ? 5 : 11); j++) {
        // on the outside of one of the balls
        const [at, by] = balls[j % balls.length];
        const a = Math.atan2(at.z, at.x) + (rand() - 0.5) * 2.2;
        const up = (rand() - 0.55) * 1.1;
        const [rx, ry] = [(wide * by * s) / 2, (tall * by * s) / 2];
        const spot = { x: at.x + Math.cos(a) * Math.cos(up) * rx, y: at.y + Math.sin(up) * ry, z: at.z + Math.sin(a) * Math.cos(up) * rx };
        if (fruit) k.add(ROCK, fruit, { ...spot, sx: 0.32, sy: tall > 3 ? 0.42 : 0.32, sz: 0.32 });
        else k.add(ROCK, '#fff3f7', { ...spot, ry: a, sx: 0.5, sy: 0.36, sz: 0.5 });
      }
      // some of it has dropped
      for (let j = 0; j < (fruit ? 3 : 9); j++) {
        const [a, r] = [rand() * 6.3, 0.7 + rand() * wide * 0.5];
        k.add(ROCK, fruit ?? '#f7dbe5', { x: Math.cos(a) * r, y: fruit ? 0.08 : 0.03, z: Math.sin(a) * r, sx: fruit ? 0.26 : 0.4, sy: fruit ? 0.26 : 0.07, sz: fruit ? 0.26 : 0.4 });
      }
      k.pop();
    }
  // a ladder up into a tree at the front
  const [lx, lz] = [-9.6, 13.2];
  const foot = ground(lx, lz);
  const side = (s: number) => [new THREE.Vector3(lx + s * 0.34, foot, lz), new THREE.Vector3(lx + s * 0.2, foot + 3.3, lz - 1.25)] as const;
  for (const s of [-1, 1]) k.tube(BOX, '#c9a26a', ...side(s), 0.09);
  for (let i = 1; i < 8; i++) k.tube(BOX, '#b08a5a', side(-1)[0].clone().lerp(side(-1)[1], i / 8), side(1)[0].clone().lerp(side(1)[1], i / 8), 0.06);
  // slatted crates, two high
  const heap = fruit ?? '#e9e2d2';
  for (let i = 0; i < 5; i++) {
    const [x, z] = [6.4 + (i % 3) * 1.2 + (i > 2 ? 0.6 : 0), 15.5];
    k.push(x, ground(7.6, z) + (i > 2 ? 0.62 : 0) - 0.03, z, (rand() - 0.5) * 0.16);
    k.add(BOX, '#7a5c3c', { y: 0.02, sx: 0.98, sy: 0.4, sz: 0.68 });
    for (const y of [0.02, 0.22, 0.42]) for (const s of [-1, 1]) k.add(BOX, '#c09a68', { y, z: s * 0.36, sx: 1.06, sy: 0.15, sz: 0.05 });
    for (const s of [-1, 1]) for (const y of [0.02, 0.22, 0.42]) k.add(BOX, '#b08a5a', { x: s * 0.52, y, sx: 0.05, sy: 0.15, sz: 0.74 });
    for (let j = 0; j < 8; j++) k.add(ROCK, heap, { x: -0.36 + (j % 4) * 0.24, y: 0.52 + rand() * 0.06, z: j < 4 ? -0.15 : 0.15, ry: j, sx: 0.3, sy: 0.28, sz: 0.3 });
    k.pop();
  }
}
