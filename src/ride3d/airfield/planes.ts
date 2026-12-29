/**
 * The planes at Hollowbrook's airfield, built like real ones: a skin over the rings of a body and the ribs of a wing. Each
 * stands on its wheels at the origin, its nose to +z and its left wing to +x.
 */
import * as THREE from 'three/webgpu';
import { LINE } from '../camp';
import { BOX, CYL12, CYL8, cyl, SLAB, type Col, type Kit, type Paint } from '../kit';
import { strokesOf } from './strokes';

type Spot = [x: number, y: number, z: number];
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A smooth skin over lines of as many points each, one after another. `round`: each of them goes all the way round. */
export function skin(lines: Spot[][], round: boolean) {
  const n = lines[0].length;
  const of: number[] = [];
  for (let i = 1; i < lines.length; i++)
    for (let j = round ? 0 : 1; j < n; j++) {
      const before = (j + n - 1) % n;
      const [a, b, c, d] = [(i - 1) * n + before, (i - 1) * n + j, i * n + before, i * n + j];
      of.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines.flat(2), 3)).setIndex(of);
  g.computeVertexNormals();
  return g;
}

/** A ring of a body: how far forward it is, how high its middle, half its width and its height, and how square it is (2 is round). They're listed from the tail to the nose. */
export type Ring = [z: number, y: number, w: number, h: number, square?: number];

/** how far out a ring is at `u` of its half height */
const outAt = (w: number, square: number, u: number) => w * (1 - Math.abs(u) ** square) ** (1 / square);

const body = (rings: Ring[], sides = 18) =>
  skin(
    rings.map(([z, y, w, h, square = 2]) =>
      Array.from({ length: sides }, (_, j): Spot => {
        const a = ((j + 0.5) / sides) * Math.PI * 2;
        const [c, s] = [Math.cos(a), Math.sin(a)].map((v) => Math.sign(v) * Math.abs(v) ** (2 / square));
        return [w * c, y + h * s, z];
      }),
    ),
    true,
  );

/** What a body is like at some `z` between its rings. */
function ringAt(rings: Ring[], z: number): Required<Ring> {
  const i = Math.min(rings.length - 1, Math.max(1, rings.findIndex((r) => r[0] >= z)));
  const [a, b] = [rings[i - 1], rings[i]];
  const t = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0])));
  const of = (k: 1 | 2 | 3 | 4) => (a[k] ?? 2) + ((b[k] ?? 2) - (a[k] ?? 2)) * t;
  return [z, of(1), of(2), of(3), of(4)];
}

/** A piece of a body's side, just off it, for a stripe or a window: from one `z` to the next, and between two shares of its half height. On its left (1) or its right (-1). */
function patch(rings: Ring[], [z0, z1]: [number, number], [u0, u1]: [number, number], side: 1 | -1, out = 0.012) {
  const zs = [z0, ...rings.map((r) => r[0]).filter((z) => z > z0 && z < z1), z1];
  const rows = Math.ceil((u1 - u0) / 0.2) + 1;
  const line = (z: number) => {
    const [, y, w, h, square] = ringAt(rings, z);
    return Array.from({ length: rows + 1 }, (_, i): Spot => {
      const u = side > 0 ? u0 + ((u1 - u0) * i) / rows : u1 - ((u1 - u0) * i) / rows;
      return [side * (outAt(w, square, u) + out), y + h * u, z];
    });
  };
  return skin(zs.map(line), false);
}
/** A body's colors, by how far forward it is and how high up its side, as a share of half its height there. */
const by = (rings: Ring[], color: (z: number, u: number) => Col): Paint => (_x, y, z) => {
  const [, middle, , h] = ringAt(rings, z);
  return color(z, (y - middle) / h);
};

/** A wing's rib: how far out it is and how high, where its front edge is, how long it is from there to the back, and how thick. */
interface Rib {
  x: number;
  y: number;
  z: number;
  chord: number;
  thick: number;
}
/** round a rib from its back edge over the top to the front, and back underneath: how far from the front, and how high for its thickness */
const PROFILE = [[1, 0], [0.72, 0.42], [0.42, 0.62], [0.2, 0.6], [0.06, 0.36], [0, 0], [0.06, -0.24], [0.3, -0.36], [0.7, -0.18], [1, 0]];
/** the same for what stands up at the tail: both its sides are alike */
const EVEN = [[1, 0], [0.7, 0.28], [0.4, 0.5], [0.18, 0.46], [0.05, 0.27], [0, 0], [0.05, -0.27], [0.18, -0.46], [0.4, -0.5], [0.7, -0.28], [1, 0]];
const wing = (ribs: Rib[], profile = PROFILE) => skin(ribs.map(({ x, y, z, chord, thick }) => profile.map(([back, up]): Spot => [x, y + up * thick, z - back * chord])), false);
/** the same with its tip rounded off over `m` more meters */
function tipped(ribs: Rib[], m: number) {
  const { x, y, z, chord, thick } = ribs[ribs.length - 1];
  return [...ribs, ...[0.4, 0.72, 0.92, 1].map((t) => {
    const by = Math.max(0.06, Math.sqrt(1 - t * t));
    return { x: x + m * t, y, z: z - chord * 0.42 * (1 - by), chord: chord * by, thick: thick * by };
  })];
}
/** from tip to tip, given its left half from the middle out */
const both = (ribs: Rib[]) => [...ribs.filter((r) => r.x > 0).reverse().map((r) => ({ ...r, x: -r.x })), ...ribs];

/** How high up and how far tipped a plane stands on its wheels, from where those touch the ground: the pair in front, and the one at its tail. */
function onWheels([y, z]: [number, number], [ty, tz]: [number, number]) {
  const rx = Math.atan2(y - ty, z - tz);
  return { up: z * Math.sin(rx) - y * Math.cos(rx), rx };
}

const TIRE = '#25272c';
const METAL = '#9aa2a9';
const GLASS = '#31465a';
const WHEEL = new THREE.TorusGeometry(0.36, 0.14, 7, 16).rotateY(Math.PI / 2);
const HUB = cyl(12).translate(0, -0.5, 0).rotateZ(Math.PI / 2);

function wheel(k: Kit, x: number, y: number, z: number, r: number, hub: Col = METAL) {
  k.add(WHEEL, TIRE, { x, y, z, sx: r * 2, sy: r * 2, sz: r * 2 });
  k.add(HUB, hub, { x, y, z, sx: r * 0.42, sy: r * 1.15, sz: r * 1.15 });
}

/** a propeller's blade, 1 m from the middle to its tip: how far out, how wide and thick it is there, and how far it's turned out of the way it goes round */
const BLADE = skin(
  [[0.05, 0.09, 0.08, 1], [0.2, 0.13, 0.06, 0.75], [0.45, 0.16, 0.035, 0.5], [0.72, 0.15, 0.024, 0.36], [0.9, 0.115, 0.018, 0.3], [0.97, 0.07, 0.014, 0.28], [1, 0.02, 0.01, 0.28]].map(([x, wide, thick, turn]) => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    return [[wide / 2, 0], [0, thick / 2], [-wide / 2, 0], [0, -thick / 2]].map(([a, b]): Spot => [x, a * c - b * s, a * s + b * c]);
  }),
  true,
);
const SPINNER = cyl(12, 0.28).translate(0, -0.35, 0).rotateX(Math.PI / 2);
/** a propeller's blades and its hub, `r` from the middle to a tip, as it stands still */
export function propeller(k: Kit, r: number, blades: number, turn: number, color: Col = '#2b2e34') {
  k.add(SPINNER, METAL, { sx: r * 0.24, sy: r * 0.24, sz: r * 0.3 });
  for (let i = 0; i < blades; i++) k.add(BLADE, (x) => (x > 0.9 ? '#e9b730' : color), { rz: turn + (i / blades) * Math.PI * 2, sx: r, sy: r, sz: r });
}

/** A radial engine behind its propeller, the front of its cowl at the origin: `r` across from the middle, going back `long`. */
function radial(k: Kit, r: number, long: number, paint: Paint) {
  k.add(body([[-long, 0, r * 0.94, r * 0.94], [-long * 0.45, 0, r, r], [-r * 0.16, 0, r * 0.97, r * 0.97], [0, 0, r * 0.88, r * 0.88], [-r * 0.04, 0, r * 0.8, r * 0.8], [-r * 0.5, 0, r * 0.78, r * 0.78]]), (x, y, z) => (Math.hypot(x, y) < r * 0.79 ? '#2a2d32' : typeof paint === 'function' ? paint(x, y, z) : paint));
  k.add(CYL12, '#1d1f24', { z: -r * 0.5, rx: Math.PI / 2, sx: r * 1.6, sy: 0.02, sz: r * 1.6 });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.22;
    k.tube(CYL8, '#6f767d', at(Math.cos(a) * r * 0.22, Math.sin(a) * r * 0.22, -r * 0.28), at(Math.cos(a) * r * 0.74, Math.sin(a) * r * 0.74, -r * 0.28), r * 0.26);
  }
  k.add(cyl(12, 0.3).rotateX(Math.PI / 2), '#8b939a', { z: -r * 0.42, sx: r * 0.62, sy: r * 0.62, sz: r * 0.36 });
}

/** a wing, tailplane or fin that stands up from (y, z) */
const fin = (k: Kit, ribs: Rib[], paint: Paint, y: number, z: number) => k.add(wing(ribs, EVEN), paint, { y, z, rz: Math.PI / 2 });

// ------------------------------------------------------------ the airliner

const LINER: Ring[] = [
  [-12.95, 0.62, 0.03, 0.06],
  [-12.3, 0.58, 0.2, 0.3],
  [-10.8, 0.42, 0.5, 0.62],
  [-8.6, 0.22, 0.86, 0.95],
  [-6, 0.08, 1.14, 1.22],
  [-3, 0, 1.3, 1.32],
  [1.2, 0, 1.32, 1.34],
  [3.3, 0.02, 1.3, 1.33],
  [4.25, 0.05, 1.22, 1.28],
  [4.9, -0.05, 1.12, 1.12],
  [5.5, -0.12, 0.97, 0.95],
  [6.15, -0.17, 0.72, 0.71],
  [6.55, -0.19, 0.45, 0.45],
  [6.75, -0.2, 0.2, 0.2],
  [6.8, -0.2, 0.02, 0.02],
];
/** where its door is, on its left at the back, from the middle of its wheels as it stands: the sill is what the stairs come up to */
const LINER_WHEELS: [number, number] = [-3.1, 1.3];
const LINER_STANDS = onWheels(LINER_WHEELS, [-1.0, -10.4]);
export const LINER_DOOR = (() => {
  const { up, rx } = LINER_STANDS;
  const [y, z] = [-0.62, -6.35];
  return { x: 1.16, y: up + y * Math.cos(rx) - z * Math.sin(rx), z: y * Math.sin(rx) + z * Math.cos(rx) };
})();

/** A silver airliner with two engines, 29 m from tip to tip. `band` is the color of the stripe along it. */
export function airliner(k: Kit, band: Col) {
  const { up, rx } = LINER_STANDS;
  const silver = '#dfe4e8';
  k.push(0, up, 0, 0, rx);
  // the panes of the cockpit are part of its nose
  k.add(body(LINER, 22), by(LINER, (z, u) => (z > 4.25 && z < 4.9 && u > 0.4 ? '#2c3c4d' : z > 4.9 && z < 6.15 && u > 0.6 ? '#4c5546' : silver)));
  k.tube(BOX, silver, at(0, 0.98, 4.98), at(0, 1.36, 4.22), 0.07);
  for (const s of [1, -1] as const) {
    k.tube(BOX, silver, at(s * 0.62, 0.86, 4.94), at(s * 0.66, 1.17, 4.24), 0.06);
    k.add(patch(LINER, [3.42, 4.2], [0.36, 0.72], s), GLASS);
    // a stripe from the nose to the tail, that runs out in a point
    k.add(patch(LINER, [-9.6, 6.1], [-0.13, 0.13], s), band);
    k.add(patch(LINER, [-9.6, 6.1], [-0.25, -0.2], s), band);
    for (let i = 0; i < 7; i++) k.add(patch(LINER, [-4.9 + i * 1.12, -4.36 + i * 1.12], [0.3, 0.62], s, 0.02), GLASS);
  }
  // its door is open
  k.add(patch(LINER, [-6.95, -5.75], [-0.6, 0.62], 1, 0.03), '#c3cad0');
  k.add(patch(LINER, [-6.82, -5.88], [-0.55, 0.57], 1, 0.045), '#3b322b');

  // the wings: level as far as the engines, then up and back
  const main: Rib[] = [{ x: 0, y: -0.98, z: 2, chord: 4.4, thick: 0.66 }, { x: 2.9, y: -0.98, z: 2, chord: 4.4, thick: 0.66 }, { x: 8.4, y: -0.52, z: 0.42, chord: 3, thick: 0.42 }, { x: 13.3, y: -0.1, z: -0.98, chord: 1.72, thick: 0.22 }];
  k.add(wing(both(tipped(main, 1.1))), silver);
  const tail: Rib[] = [{ x: 0, y: 0.72, z: -9.7, chord: 2.55, thick: 0.26 }, { x: 3.5, y: 0.72, z: -10.55, chord: 1.55, thick: 0.15 }];
  k.add(wing(both(tipped(tail, 0.75))), silver);
  // a fin with a long foot, with a sun behind hills on it
  const up2: Rib[] = [{ x: 0, y: 0, z: 0, chord: 4.6, thick: 0.3 }, { x: 0.5, y: 0, z: -1.35, chord: 3.3, thick: 0.3 }, { x: 1.7, y: 0, z: -2, chord: 2.75, thick: 0.24 }, { x: 2.5, y: 0, z: -2.42, chord: 2.2, thick: 0.18 }];
  fin(k, tipped(up2, 0.55), (x) => (x > 2.5 ? band : silver), 0.75, -8.3);
  for (const s of [-1, 1]) {
    k.add(CYL12, '#e9b84a', { x: s * 0.14 + 0.04, y: 2.35, z: -11.35, rz: Math.PI / 2, sx: 1.05, sy: 0.08, sz: 1.05 });
    k.add(BOX, band, { x: s * 0.17, y: 1.75, z: -11.35, sx: 0.05, sy: 0.52, sz: 1.3 });
  }

  for (const s of [-1, 1]) {
    // engines, in long nacelles
    k.push(s * 2.95, -0.62, 4.05);
    radial(k, 0.74, 1.35, (_x, _y, z) => (z > -0.55 ? band : silver));
    k.add(body([[-5.6, -0.1, 0.05, 0.05], [-4.6, -0.1, 0.36, 0.36], [-3, -0.05, 0.6, 0.62], [-1.3, 0, 0.66, 0.68], [-1.05, 0, 0.6, 0.62]]), silver);
    k.push(0, 0, 0.26);
    propeller(k, 1.72, 3, s > 0 ? 0.35 : 1.1);
    k.pop();
    k.pop();
    // and under each a wheel between two legs
    for (const e of [-0.36, 0.36]) {
      k.tube(CYL8, METAL, at(s * 2.95 + e, -1.1, 1.6), at(s * 2.95 + e, LINER_WHEELS[0] + 0.58, LINER_WHEELS[1]), 0.13);
      k.tube(CYL8, METAL, at(s * 2.95 + e, -1.15, 0.2), at(s * 2.95 + e, LINER_WHEELS[0] + 0.62, LINER_WHEELS[1]), 0.08);
    }
    k.add(HUB, METAL, { x: s * 2.95, y: LINER_WHEELS[0] + 0.58, z: LINER_WHEELS[1], sx: 0.8, sy: 0.16, sz: 0.16 });
    wheel(k, s * 2.95, LINER_WHEELS[0] + 0.58, LINER_WHEELS[1], 0.58);
  }
  k.tube(CYL8, METAL, at(0, 0, -10.1), at(0, -0.8, -10.4), 0.1);
  wheel(k, 0, -0.8, -10.4, 0.2);
  // a mast, and a loop to find its way by
  k.tube(CYL8, METAL, at(0, 1.3, 2.4), at(0, 1.85, 2.2), 0.06);
  k.add(new THREE.TorusGeometry(0.2, 0.035, 6, 14), '#3a3f45', { y: 1.62, z: 3.1 });
  k.pop();
}

// ------------------------------------------------------------ small ones

const CUB: Ring[] = [
  [-4.95, 0.2, 0.025, 0.12, 2.5],
  [-4.6, 0.18, 0.06, 0.2, 3],
  [-3, 0.1, 0.2, 0.33, 4],
  [-1.25, 0.02, 0.36, 0.5, 5],
  [-0.45, 0.1, 0.42, 0.66, 6],
  [0.52, 0.12, 0.43, 0.7, 6],
  [0.98, -0.06, 0.42, 0.52, 5],
  [1.55, -0.14, 0.4, 0.43, 4],
  [2.05, -0.17, 0.34, 0.35, 3],
  [2.24, -0.17, 0.22, 0.23, 2],
  [2.27, -0.17, 0.02, 0.02, 2],
];
const CUB_WHEELS: [number, number] = [-1.27, 0.55];
/** how a light plane stands, and where its propeller is on it */
const CUB_STANDS = onWheels(CUB_WHEELS, [-0.27, -4.62]);
const CUB_PROP = { y: -0.16, z: 2.4, r: 0.96 };
/** the same on one that flies, whose wheels' foot is where it is */
export const FLOWN_PROP = { ...CUB_PROP, y: CUB_PROP.y - CUB_WHEELS[0], z: CUB_PROP.z - CUB_WHEELS[1] };

export interface Colors {
  paint: Col;
  trim: Col;
}

/** Paint the numbers a plane is known by on something that bends at these heights: `on` says where a spot so far across and up is. */
function numbers(k: Kit, text: string, high: number, color: Col, bends: number[], on: (u: number, v: number) => Spot) {
  for (const [[v0, l0, r0], [v1, l1, r1]] of strokesOf(text)) {
    const vs = [v0, ...bends.map((v) => v / high).filter((v) => v > v0 && v < v1).sort((a, b) => a - b), v1];
    k.add(skin(vs.map((v) => {
      const t = (v - v0) / (v1 - v0);
      return [l0 + (l1 - l0) * t, r0 + (r1 - r0) * t].map((u) => on(u * high, v * high));
    }), false), color);
  }
}

/** A light plane with its wing on top, for two. `flying`: it stands on nothing yet, with its wheels' foot at the origin, and has no propeller. */
export function cub(k: Kit, { paint, trim }: Colors, { flying = false, name = '' } = {}) {
  const { up, rx } = CUB_STANDS;
  if (flying) k.push(0, -CUB_WHEELS[0], -CUB_WHEELS[1]);
  else k.push(0, up, 0, 0, rx);
  k.add(body(CUB, 16), by(CUB, (z, u) => (u < 0.25 || z < 0.52 ? paint : z < 0.98 ? GLASS : trim)));
  for (const s of [1, -1] as const) {
    k.tube(BOX, paint, at(s * 0.34, 0.46, 0.99), at(s * 0.38, 0.8, 0.53), 0.045);
    // windows, and a flash of the other color from its nose to its tail
    for (const [a, b] of [[-0.42, 0.02], [0.08, 0.5]]) k.add(patch(CUB, [a, b], [0.22, 0.84], s, 0.01), GLASS);
    k.add(patch(CUB, [-1.12, -0.52], [0.34, 0.8], s, 0.01), GLASS);
    k.add(patch(CUB, [-0.7, 1.9], [-0.3, -0.06], s), trim);
    k.add(patch(CUB, [-4.3, -0.4], [-0.14, 0.12], s), trim);
    // the engine's cylinders look out of its cowl
    for (const z of [1.38, 1.78]) {
      k.add(HUB, '#5a6067', { x: s * 0.46, y: -0.1, z, sx: 0.24, sy: 0.22, sz: 0.22 });
      k.add(HUB, '#2b2e34', { x: s * 0.6, y: -0.1, z, sx: 0.06, sy: 0.26, sz: 0.26 });
    }
    k.tube(CYL8, METAL, at(s * 0.24, -0.42, 1.62), at(s * 0.26, -0.7, 1.24), 0.08);
    // two struts to each wing, and three to each wheel
    for (const z of [0.36, -0.52]) k.tube(CYL8, paint, at(s * 0.42, -0.42, 0.3), at(s * 2.75, 0.87, z), 0.055);
    for (const [x, y, z] of [[0.36, -0.44, 0.9], [0.36, -0.44, 0.05]]) k.tube(CYL8, trim, at(s * x, y, z), at(s * 0.86, CUB_WHEELS[0] + 0.27, CUB_WHEELS[1]), 0.06);
    k.tube(CYL8, trim, at(-s * 0.1, -0.62, 0.5), at(s * 0.86, CUB_WHEELS[0] + 0.27, CUB_WHEELS[1]), 0.05);
    wheel(k, s * 0.94, CUB_WHEELS[0] + 0.27, CUB_WHEELS[1], 0.27, paint);
  }
  const main: Rib[] = [0, 1.6, 3.2, 4.4, 4.95].map((x) => ({ x, y: 0.86 + x * 0.012, z: 0.72, chord: 1.62, thick: 0.26 }));
  k.add(wing(both(tipped(main, 0.42))), (x) => (Math.abs(x) > 4.4 ? trim : paint));
  const tail: Rib[] = [{ x: 0, y: 0.24, z: -3.95, chord: 1.05, thick: 0.08 }, { x: 0.95, y: 0.24, z: -4.12, chord: 0.86, thick: 0.07 }];
  k.add(wing(both(tipped(tail, 0.5))), paint);
  fin(k, tipped([{ x: 0, y: 0, z: 0, chord: 1.45, thick: 0.08 }, { x: 0.42, y: 0, z: -0.42, chord: 1.05, thick: 0.08 }, { x: 0.8, y: 0, z: -0.55, chord: 0.9, thick: 0.07 }], 0.42), (x) => (x > 0.8 ? trim : paint), 0.26, -3.75);
  k.tube(CYL8, METAL, at(0, 0, -4.4), at(0, -0.16, -4.62), 0.05);
  wheel(k, 0, -0.17, -4.62, 0.1);
  // on its right wing from above, and on its left from below, to be read from behind
  const [front, chord, thick] = [main[0].z, main[0].chord, main[0].thick];
  const middle = front - chord * 0.52;
  for (const s of name ? [-1, 1] : []) {
    const side = PROFILE.slice(...(s < 0 ? [0, 6] : [5])).sort((a, b) => a[0] - b[0]);
    numbers(k, name, 0.84, trim, side.map(([back]) => front - back * chord - middle), (u, v) => {
      const [x, z] = [s * (2.75 + u), middle + v];
      const back = (front - z) / chord;
      const i = side.findIndex((p) => p[0] >= back);
      const [a, b] = [side[i - 1], side[i]];
      return [x, 0.86 + Math.abs(x) * 0.012 + (a[1] + ((b[1] - a[1]) * (back - a[0])) / (b[0] - a[0])) * thick - s * 0.012, z];
    });
  }
  if (!flying) {
    k.push(0, CUB_PROP.y, CUB_PROP.z);
    propeller(k, CUB_PROP.r, 2, 0.5, '#6b4a33');
    k.pop();
  }
  k.pop();
}

const BIPLANE: Ring[] = [
  [-4.35, 0.34, 0.025, 0.12, 2.4],
  [-4, 0.3, 0.08, 0.24, 2.6],
  [-2.6, 0.2, 0.27, 0.38, 3],
  [-1.3, 0.1, 0.42, 0.53, 3],
  [-0.4, 0.07, 0.48, 0.58, 3],
  [0.6, 0.02, 0.52, 0.58, 2.6],
  [1.25, -0.02, 0.56, 0.58, 2],
];
const BIPLANE_WHEELS: [number, number] = [-1.52, 0.8];

/** A biplane with a round engine and two open seats, one behind the other. */
export function biplane(k: Kit, { paint, trim }: Colors, turn = 0.9) {
  const { up, rx } = onWheels(BIPLANE_WHEELS, [-0.3, -3.95]);
  k.push(0, up, 0, 0, rx);
  k.add(body(BIPLANE, 16), paint);
  for (const s of [1, -1] as const) k.add(patch(BIPLANE, [-3.9, 1.22], [-0.16, 0.2], s), trim);
  k.push(0, -0.02, 2.02);
  radial(k, 0.64, 0.82, (_x, _y, z) => (z > -0.35 && z < -0.07 ? trim : paint));
  k.push(0, 0, 0.2);
  propeller(k, 1.24, 2, turn, '#6b4a33');
  k.pop();
  k.pop();
  // where they sit: a dark hole with a leather rim, a small screen in front of it
  for (const [z, y] of [[0.18, 0.61], [-0.98, 0.62]]) {
    k.add(CYL12, '#2a1e18', { y: y - 0.03, z, sx: 0.62, sy: 0.05, sz: 0.74 });
    k.add(new THREE.TorusGeometry(0.33, 0.045, 6, 18).rotateX(Math.PI / 2), '#7a4a2c', { y: y + 0.02, z, sz: 1.16 });
    k.push(0, y + 0.02, z + 0.42);
    k.add(SLAB, '#8fb0c4', { y: 0.14, rx: -0.6, sx: 0.4, sy: 0.32, sz: 0.02 });
    for (const s of [-1, 1]) k.add(SLAB, '#7d9db1', { x: s * 0.25, y: 0.12, z: -0.07, rx: -0.6, ry: s * 0.7, sx: 0.2, sy: 0.28, sz: 0.02 });
    k.pop();
  }
  k.add(body([[-2.7, 0.5, 0.03, 0.03], [-2, 0.56, 0.16, 0.14], [-1.5, 0.6, 0.2, 0.2], [-1.4, 0.6, 0.02, 0.02]], 12), paint);

  const lines = [0, 0.9, 1.8, 2.7, 3.15, 3.6, 4.05];
  const top: Rib[] = lines.map((x) => ({ x, y: 1.36, z: 1.2, chord: 1.46, thick: 0.2 }));
  const low: Rib[] = lines.filter((x) => x < 4).map((x) => ({ x, y: -0.42 + x * 0.03, z: 0.62, chord: 1.34, thick: 0.18 }));
  const striped = (x: number) => (Math.abs(x) > 3.6 || (Math.abs(x) > 2.7 && Math.abs(x) < 3.15) ? trim : paint);
  k.add(wing(both(tipped(top, 0.6))), striped);
  k.add(wing(both(tipped(low, 0.55))), striped);
  for (const s of [-1, 1]) {
    // an N of struts far out, and two by the body, with wires crossed between them
    const [tf, tb, lf, lb] = [at(s * 3, 1.28, 0.95), at(s * 3, 1.28, 0.1), at(s * 3, -0.25, 0.4), at(s * 3, -0.25, -0.42)];
    for (const [a, b] of [[lf, tf], [lb, tb], [lb, tf]]) k.tube(CYL8, trim, a, b, 0.07);
    for (const [y, z0, z1] of [[0.55, 0.85, 0.95], [0.6, 0.05, 0.1]]) k.tube(CYL8, trim, at(s * 0.36, y, z0), at(s * 0.62, 1.28, z1), 0.06);
    for (const [a, b] of [[at(s * 0.5, -0.36, 0.35), at(s * 2.95, 1.26, 0.9)], [at(s * 0.5, -0.36, -0.3), at(s * 2.95, 1.26, 0.12)], [at(s * 0.64, 1.26, 0.92), at(s * 2.95, -0.22, 0.38)]]) k.tube(LINE, '#c9ced3', a, b, 0.02);
    // wheels in spats
    for (const z of [0.95, 0.35]) k.tube(CYL8, paint, at(s * 0.34, -0.46, z), at(s * 0.88, BIPLANE_WHEELS[0] + 0.36, BIPLANE_WHEELS[1]), 0.1);
    wheel(k, s * 0.94, BIPLANE_WHEELS[0] + 0.32, BIPLANE_WHEELS[1], 0.32, trim);
    k.push(s * 0.94, BIPLANE_WHEELS[0] + 0.44, BIPLANE_WHEELS[1]);
    k.add(body([[-0.72, 0.06, 0.02, 0.04], [-0.35, 0.02, 0.15, 0.2], [0.05, 0, 0.2, 0.32], [0.38, 0, 0.14, 0.24], [0.5, 0, 0.02, 0.04]], 12), paint);
    k.pop();
  }
  k.add(wing(both(tipped([{ x: 0, y: 0.38, z: -3.3, chord: 1.15, thick: 0.09 }, { x: 1, y: 0.38, z: -3.5, chord: 0.94, thick: 0.08 }], 0.52))), paint);
  fin(k, tipped([{ x: 0, y: 0, z: 0, chord: 1.4, thick: 0.09 }, { x: 0.5, y: 0, z: -0.42, chord: 1.08, thick: 0.09 }, { x: 0.8, y: 0, z: -0.55, chord: 0.96, thick: 0.08 }], 0.46), (x) => (x > 0.5 ? trim : paint), 0.36, -3.2);
  k.tube(CYL8, METAL, at(0, 0.1, -3.7), at(0, -0.18, -3.95), 0.06);
  wheel(k, 0, -0.18, -3.95, 0.12);
  k.pop();
}

const GLIDER: Ring[] = [
  [-4.7, 0.62, 0.05, 0.08],
  [-3.6, 0.6, 0.09, 0.12],
  [-1.4, 0.56, 0.17, 0.22],
  [-0.4, 0.55, 0.28, 0.38],
  [0.6, 0.52, 0.31, 0.46],
  [1.5, 0.46, 0.28, 0.4],
  [2.2, 0.38, 0.17, 0.24],
  [2.55, 0.34, 0.05, 0.08],
  [2.6, 0.33, 0.01, 0.01],
];
/** A glider, 16 m from tip to tip, on its one wheel, or resting on one of its wings. */
export function glider(k: Kit, band: Col, { rests = false } = {}) {
  const white = '#f4f6f7';
  k.push(0, rests ? 0.06 : 0, 0);
  if (rests) k.frame.multiply(new THREE.Matrix4().makeRotationZ(-0.09));
  k.add(body(GLIDER, 14), by(GLIDER, (z, u) => (z > 2.2 ? band : z > 0.6 && u > 0.3 ? '#3d5a72' : white)));
  const main: Rib[] = [[0, 0.95], [2.6, 0.92], [5.2, 0.74], [6.9, 0.56], [7.6, 0.44]].map(([x, chord]) => ({ x, y: 0.88 + x * 0.045, z: 0.55 - (0.95 - chord) * 0.3, chord, thick: chord * 0.16 }));
  k.add(wing(both(tipped(main, 0.4))), (x) => (Math.abs(x) > 6.9 ? band : white));
  fin(k, [{ x: 0, y: 0, z: 0, chord: 0.95, thick: 0.1 }, { x: 1.15, y: 0, z: -0.25, chord: 0.66, thick: 0.08 }], white, 0.62, -3.85);
  k.add(wing(both(tipped([{ x: 0, y: 1.76, z: -4, chord: 0.62, thick: 0.07 }, { x: 1.15, y: 1.76, z: -4.1, chord: 0.46, thick: 0.05 }], 0.2))), white);
  for (const s of [1, -1] as const) k.add(patch(GLIDER, [-3.4, 1.9], [-0.18, 0.06], s, 0.008), band);
  wheel(k, 0, 0.18, 0.35, 0.18);
  k.pop();
}
