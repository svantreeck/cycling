/** Up in the snow, a camp of sled dogs: a log cabin, a row of kennels with their names on, and a team before a sled, ready to go. */
import * as THREE from 'three/webgpu';
import { dog } from '../animals';
import { BLOB, BOX, cyl, CYL12, CYL8, PRISM, shade, SLAB, type Col, type Kit } from '../kit';
import type { Local } from '../locals';
import { block, face, fitted } from '../walls';
import { DOGS, emberBoard } from './sheets';
import { IRON, V, within, type Yard } from './yard';

const [WOOD, PALE, RED, BLUE] = ['#6b4a33', '#a5825c', '#a8392c', '#2f5f7a'];
/** gray, black, red and brown */
const COATS = ['#6d7580', '#2f3138', '#9a5a38', '#7a5f49', '#565c66', '#3a3532'];
const LARGE = 1.36;

/** the cabin: its middle, and the way it faces */
export const CABIN = { x: 5.4, z: -7.4, ry: -0.2, w: 7, d: 4.8 };
/** the kennels, from the first to the last, and the way their doors look */
const KENNELS = { from: [-9.8, -5.4], to: [-1.2, -10.4], ry: 0.16 } as const;
/** the sled: the middle of it, and the way it goes: along by the road, so that you see all of the team from there */
export const SLED = { x: 2.2, z: 3.6, ry: -1.98 };
/** pairs of dogs before it: how far the first is from its middle, and from one to the next */
const TEAM = { pairs: 3, first: 3, every: 1.75, side: 0.46 };

/** in the landmark's measures, what's `ahead` of the sled's middle and so far to its left */
const bySled = (ahead: number, left: number): [x: number, z: number] => [SLED.x + Math.sin(SLED.ry) * ahead + Math.cos(SLED.ry) * left, SLED.z + Math.cos(SLED.ry) * ahead - Math.sin(SLED.ry) * left];

/** A sled, its front to +z, on y 0: runners, a bed of slats, a bow in front and a bar to hold on to behind. */
function sled(k: Kit) {
  for (const e of [-1, 1]) {
    const x = e * 0.36;
    k.tube(BOX, PALE, V(x, 0.05, -1.7), V(x, 0.05, 1), 0.075);
    k.tube(BOX, PALE, V(x, 0.05, 1), V(x * 0.8, 0.28, 1.42), 0.075);
    k.tube(BOX, PALE, V(x * 0.8, 0.28, 1.42), V(x * 0.7, 0.62, 1.5), 0.07);
    for (const z of [-0.8, -0.1, 0.6]) k.tube(BOX, WOOD, V(x, 0.06, z), V(x * 0.92, 0.42, z + 0.05), 0.06);
    // the rail along its side, up to the bar
    k.tube(CYL8, PALE, V(x * 0.7, 0.6, 1.5), V(x, 0.74, -0.7), 0.05);
    k.tube(CYL8, PALE, V(x, 0.42, -0.9), V(x * 0.86, 1.28, -1.06), 0.06);
    k.tube(CYL8, PALE, V(x, 0.74, -0.7), V(x * 0.9, 1.05, -1), 0.05);
    k.add(SLAB, '#3a3f45', { x, y: 0.1, z: -1.4, sx: 0.12, sy: 0.02, sz: 0.5 });
  }
  k.tube(CYL8, PALE, V(-0.33, 1.28, -1.06), V(0.33, 1.28, -1.06), 0.07);
  k.tube(CYL8, PALE, V(-0.25, 0.62, 1.5), V(0.25, 0.62, 1.5), 0.07);
  for (let i = 0; i < 5; i++) k.add(SLAB, PALE, { x: -0.28 + i * 0.14, y: 0.44, z: 0.2, sx: 0.09, sy: 0.03, sz: 2.2 });
  // what it's carrying, under furs and tied down
  k.add(BOX, BLUE, { y: 0.45, z: 0.75, sx: 0.56, sy: 0.34, sz: 0.62 });
  k.add(BOX, '#c9a24a', { y: 0.45, z: 0.12, sx: 0.52, sy: 0.24, sz: 0.5 });
  k.add(BLOB, '#8a6a4d', { y: 0.55, z: -0.42, sx: 0.66, sy: 0.4, sz: 0.76 });
  for (const z of [0.55, 0.95]) k.add(SLAB, '#d8322a', { y: 0.62, z, sx: 0.6, sy: 0.36, sz: 0.04 });
}

/** a dog's harness, from its chest to the line, and round its body */
function harness(k: Kit, color: Col, s: number) {
  for (const [z, r, tilt] of [[0.24, 0.2, 0.5], [-0.02, 0.175, 0]]) k.add(new THREE.TorusGeometry(r, 0.018, 4, 12), color, { y: 0.52 * s, z: z * s, rx: tilt, sx: s * 0.86, sy: s, sz: s });
  k.add(SLAB, color, { y: 0.675 * s, z: 0.02, sx: 0.05, sy: 0.02, sz: 0.62 * s });
}

export function dogCamp({ k, dry, art, ground, base, rand, dusk, g }: Yard) {
  // ---- a kennel for each, a post by it, and most of them outside
  const { from, to, ry } = KENNELS;
  DOGS.forEach((_, i) => {
    const t = i / (DOGS.length - 1);
    const [x, z] = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    within([k, art], x, base(x, z, 1.3), z, ry, () => {
      const paint = i % 2 ? BLUE : RED;
      block(k, paint, 1.24, 0.98, 1.3, { y: -0.1 }, 'planks');
      k.add(PRISM, paint, { y: 0.88, ry: Math.PI / 2, sx: 1.28, sy: 0.46, sz: 1.22 });
      for (const e of [-1, 1]) {
        k.push(e * 0.36, 1.14, 0, 0);
        k.frame.multiply(new THREE.Matrix4().makeRotationZ(-e * 0.64));
        face(k, { of: 'shake', color: '#6b5444' }, fitted(new THREE.BoxGeometry(0.94, 0.07, 1.56)));
        k.pop();
      }
      k.add(BOX, '#1d1b1f', { y: 0.04, z: 0.62, sx: 0.58, sy: 0.52, sz: 0.06 });
      k.add(cyl(12), '#1d1b1f', { y: 0.56, z: 0.62, rx: Math.PI / 2, sx: 0.58, sy: 0.06, sz: 0.58 });
      k.add(BLOB, '#d9b861', { y: 0.06, z: 0.68, sx: 0.66, sy: 0.12, sz: 0.24 });
      art.add(emberBoard(`dog${i}`, 0.62, 0.19), '#ffffff', { y: 0.99, z: 0.66 });
    });
  });
  // three of them stay at home today
  for (const [x, z, turn, coat] of [[-8.4, -3.7, 0.5, 1], [-4.9, -5.9, -0.3, 3], [-2.6, -8.2, 0.9, 5]] as const) {
    dry.push(x, ground(x, z), z, turn);
    dog(dry, { s: LARGE, coat: COATS[coat] }, rand);
    dry.pop();
    k.add(CYL8, IRON, { x: x - 0.7, y: ground(x - 0.7, z - 0.2) - 0.3, z: z - 0.2, sx: 0.06, sy: 1, sz: 0.06 });
    k.tube(BOX, '#8f979d', V(x - 0.7, ground(x - 0.7, z - 0.2) + 0.4, z - 0.2), V(x - 0.1, ground(x, z) + 0.72, z + 0.3), 0.03);
    k.add(cyl(10, 0.42), '#9aa5ab', { x: x + 0.6, y: ground(x + 0.6, z + 0.5), z: z + 0.5, sx: 0.36, sy: 0.12, sz: 0.36 });
  }

  // ---- the sled with its team, two and two along one line
  within([dry], SLED.x, ground(SLED.x, SLED.z), SLED.z, SLED.ry, () => sled(dry));
  const line = (ahead: number) => {
    const [x, z] = bySled(ahead, 0);
    return V(x, ground(x, z) + 0.62, z);
  };
  const { pairs, first, every, side } = TEAM;
  dry.tube(BOX, '#d8322a', line(1.5).setY(line(1.5).y - 0.1), line(first + (pairs - 1) * every + 0.4), 0.045);
  for (let i = 0; i < pairs; i++)
    for (const e of [-1, 1]) {
      const [x, z] = bySled(first + i * every, e * side);
      dry.push(x, ground(x, z), z, SLED.ry + e * 0.05);
      const s = LARGE * (0.96 + rand() * 0.1);
      dog(dry, { s, coat: COATS[(i * 2 + (e > 0 ? 1 : 0)) % COATS.length], down: i > 0 && e > 0 }, rand);
      harness(dry, i % 2 ? '#e8b23a' : '#d8322a', s);
      dry.pop();
      const tail = bySled(first + i * every - 0.6, e * side * 0.8);
      dry.tube(BOX, '#e8b23a', V(tail[0], ground(...tail) + 0.86, tail[1]), line(first + i * every - 1.1), 0.03);
    }
  // the anchor that holds them, for now
  const [ax, az] = bySled(-2.3, 0.3);
  k.tube(BOX, '#8f979d', V(ax, ground(ax, az) + 0.02, az), V(...bySledUp(ground, -1.5, 0.2)), 0.03);
  k.add(SLAB, '#8f979d', { x: ax, y: ground(ax, az) + 0.08, z: az, ry: SLED.ry, rx: 0.5, sx: 0.4, sy: 0.05, sz: 0.36 });

  // ---- the sign, on two logs
  within([k, art], SIGN[0], ground(...SIGN), SIGN[1], 0.12, () => {
    for (const e of [-1, 1]) k.add(cyl(10), WOOD, { x: e * 2.05, y: -0.5, sx: 0.3, sy: 3.6, sz: 0.3 });
    k.add(CYL12, WOOD, { x: 2.5, y: 2.94, rz: Math.PI / 2, sx: 0.26, sy: 5, sz: 0.26 });
    for (const e of [-1, 1]) k.add(SLAB, IRON, { x: e * 1.4, y: 2.76, sx: 0.04, sy: 0.24, sz: 0.04 });
    k.add(SLAB, shade(WOOD, 0.8), { y: 2.14, sx: 3.75, sy: 1.02, sz: 0.1 });
    for (const e of [1, -1]) art.add(emberBoard('dogs', 3.6, 0.87), '#ffffff', { y: 2.14, z: e * 0.056, ry: e > 0 ? 0 : Math.PI });
  });

  // ---- by the cabin: snowshoes and harnesses on its wall, a stack of straw, and a lantern on a pole
  within([k], CABIN.x, base(CABIN.x, CABIN.z, CABIN.w + 1) + 0.4, CABIN.z, CABIN.ry, () => {
    for (const x of [-2.9, -2.4]) {
      k.add(SHOE, PALE, { x, y: 1.75, z: CABIN.d / 2 + 0.47, rz: x < -2.6 ? 0.16 : -0.16 });
      k.add(SLAB, PALE, { x, y: 1.75, z: CABIN.d / 2 + 0.47, rz: x < -2.6 ? 0.16 : -0.16, sx: 0.3, sy: 0.05, sz: 0.03 });
    }
  });
  const [lx, lz] = [-0.5, -3.8];
  const ly = ground(lx, lz);
  k.add(BOX, WOOD, { x: lx, y: ly - 0.4, z: lz, sx: 0.14, sy: 3, sz: 0.14 });
  k.add(SLAB, WOOD, { x: lx + 0.3, y: ly + 2.45, z: lz, sx: 0.75, sy: 0.09, sz: 0.09 });
  (dusk ? g : k).add(BOX, dusk ? '#ffd98a' : '#efe8d2', { x: lx + 0.55, y: ly + 1.95, z: lz, sx: 0.24, sy: 0.32, sz: 0.24 });
  k.add(cyl(4, 0.1), IRON, { x: lx + 0.55, y: ly + 2.26, z: lz, ry: Math.PI / 4, sx: 0.44, sy: 0.16, sz: 0.44 });
  if (dusk) g.lamp(lx + 0.55, ly + 2.1, lz, { color: '#ffcf80', reach: 11, pool: 5 });
}
const SIGN: [number, number] = [4.6, 9.2];
const bySledUp = (ground: Yard['ground'], ahead: number, left: number): [number, number, number] => {
  const [x, z] = bySled(ahead, left);
  return [x, ground(x, z) + 0.12, z];
};
/** the rim of a snowshoe */
const SHOE = new THREE.TorusGeometry(0.2, 0.025, 4, 14).scale(1, 2, 1);

/** the musher on the runners, somebody in the sled's way, and two who came to pet them */
export const MUSHERS: Local[] = [
  { x: bySled(-1.55, 0)[0], z: bySled(-1.55, 0)[1], ry: SLED.ry, up: 0.1, wears: 'furs', shirt: '#8a5a3a', does: 'cheer' },
  { x: -6.3, z: -2.6, ry: 2.6, wears: 'woolly', shirt: '#d8322a' },
  { x: -7.2, z: -2.4, ry: 2.9, size: 0.62, wears: 'snowsuit', shirt: '#f2b632' },
  { x: 3.6, z: -2.6, ry: -0.3, wears: 'furs', shirt: '#6d7580', does: 'cheer' },
];
