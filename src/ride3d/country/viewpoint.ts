/** A place to stop and look on the way down from Emberpeak: a wooden frame as large as a barn to have your picture taken in, a deck with a telescope, and a signpost for those on foot. */
import * as THREE from 'three/webgpu';
import { BLOB, BOX, cyl, CYL12, CYL8, shade, SLAB } from '../kit';
import type { Local } from '../locals';
import { boulder } from '../rocks';
import { block } from '../walls';
import { ARMS, emberBoard } from './sheets';
import { inFrame, IRON, V, within, type Yard } from './yard';

const [TIMBER, PALE, LARCH, STONE, YELLOW] = ['#6b4a33', '#a5825c', '#b98a56', '#857c70', '#efc02f'];
/** the deck: the middle of its edge over the drop, the way out from there, and its size (m) */
export const DECK = { x: 7.4, z: -7.2, ry: 2.2, w: 7.6, d: 4.6, up: 1.35 };
const STEPS = 6;
/** the frame for pictures: where it stands, the way you look into it, and how large it is inside */
export const FRAME = { x: -4.4, z: 2.2, ry: -0.1, w: 6.6, h: 3.9, up: 0.8 };
const POST = { x: 4.4, z: 5.4 };

/** Says how high the deck is. */
export function viewpoint({ k, g, art, ground, base, rand }: Yard) {
  // ---- the frame, of beams, with the peaks' name on top
  within([k, art], FRAME.x, base(FRAME.x, FRAME.z, 5), FRAME.z, FRAME.ry, () => {
    const { w, h, up } = FRAME;
    const thick = 0.55;
    const side = w / 2 + thick / 2;
    for (const e of [-1, 1]) {
      block(k, LARCH, thick, h + thick * 2, 0.42, { x: e * side, y: up - thick }, 'timber');
      block(k, STONE, 1.3, 1.25, 1.2, { x: e * side, y: -0.95 });
      k.tube(BOX, TIMBER, V(e * side, 0.2, -1.9), V(e * side, 2.9, -0.15), 0.24);
      // iron where the beams meet
      for (const y of [up - thick / 2, up + h + thick / 2]) {
        k.add(SLAB, IRON, { x: e * side, y, sx: thick + 0.05, sy: 0.14, sz: 0.48 });
        for (const s of [-0.16, 0.16]) k.add(CYL8, shade(IRON, 1.6), { x: e * side + s, y, z: 0.23, rx: Math.PI / 2, sx: 0.08, sy: 0.05, sz: 0.08 });
      }
    }
    for (const y of [up - thick, up + h]) block(k, LARCH, w, thick, 0.42, { y }, 'timber');
    block(k, TIMBER, 6.6, 1.06, 0.14, { y: up + h + thick - 0.02 }, 'timber');
    art.add(emberBoard('peaks', 6.2, 0.88), '#ffffff', { y: up + h + thick + 0.51, z: 0.085 });
  });

  // ---- the deck over the drop, on legs, with a rail round three sides
  const floor = base(DECK.x - Math.sin(DECK.ry) * 3, DECK.z - Math.cos(DECK.ry) * 3, 2) + DECK.up;
  within([k, g, art], DECK.x, floor, DECK.z, DECK.ry, () => {
    const { w, d } = DECK;
    block(k, PALE, w, 0.16, d, { y: -0.16, z: -d / 2 }, 'planks');
    for (const x of [-w / 2 + 0.3, 0, w / 2 - 0.3]) {
      k.add(BOX, TIMBER, { x, y: -0.4, z: -d / 2, sx: 0.24, sy: 0.26, sz: d - 0.1 });
      for (const z of [-0.4, -d + 0.6]) k.add(BOX, TIMBER, { x, y: -4, z, sx: 0.26, sy: 3.8, sz: 0.26 });
      k.tube(BOX, TIMBER, V(x, -DECK.up, -d + 0.7), V(x, -0.35, -0.5), 0.16);
    }
    // the way up to it
    for (let i = 0; i < STEPS; i++) k.add(BOX, shade(PALE, 0.95), { y: (-(i + 1) * DECK.up) / (STEPS + 0.4) - 0.1, z: -d - (i + 0.5) * 0.32, sx: 2.2, sy: 0.1, sz: 0.36 });
    for (const e of [-1, 1]) {
      const [a, b] = [V(e * 1.05, -0.16, -d), V(e * 1.05, -DECK.up - 0.1, -d - STEPS * 0.32)];
      k.tube(BOX, TIMBER, a, b, 0.16);
      k.tube(BOX, PALE, a.clone().setY(1), b.clone().setY(1 - DECK.up), 0.11);
      k.add(BOX, TIMBER, { x: b.x, y: b.y, z: b.z, sx: 0.13, sy: 1.1, sz: 0.13 });
    }
    const posts: THREE.Vector3[] = [V(-1.1, 0, -d), V(-w / 2, 0, -d), V(-w / 2, 0, -d / 2), V(-w / 2, 0, 0), V(-w / 6, 0, 0), V(w / 6, 0, 0), V(w / 2, 0, 0), V(w / 2, 0, -d / 2), V(w / 2, 0, -d), V(1.1, 0, -d)];
    posts.forEach((p, i) => {
      k.add(BOX, TIMBER, { x: p.x, y: -0.1, z: p.z, sx: 0.16, sy: 1.25, sz: 0.16 });
      const q = posts[i + 1];
      if (!q) return;
      for (const up of [0.38, 0.72]) k.tube(BOX, IRON, p.clone().setY(up), q.clone().setY(up), 0.035);
      k.tube(BOX, PALE, p.clone().setY(1.16), q.clone().setY(1.16), 0.14);
    });
    // a drawing of all you see from there
    k.push(-1.4, 0.98, -0.16, Math.PI, 0.7);
    k.add(SLAB, TIMBER, { sx: 1.9, sy: 0.86, sz: 0.06 });
    k.pop();
    art.push(-1.4, 0.98, -0.16, Math.PI, 0.7);
    art.add(emberBoard('view', 1.76, 0.74), '#ffffff', { z: 0.036, rx: 0 });
    art.pop();
    // the telescope: a coin, and it opens its eye
    k.push(SCOPE[0], 0, SCOPE[1]);
    k.add(cyl(10, 0.34), '#3f6b5a', { sx: 0.42, sy: 0.14, sz: 0.42 });
    k.add(CYL8, '#3f6b5a', { sx: 0.13, sy: 1.12, sz: 0.13 });
    k.add(BLOB, '#3f6b5a', { y: 1.16, sx: 0.24, sy: 0.24, sz: 0.24 });
    k.push(0, 1.34, 0, 0, 0.1);
    k.add(CYL12, '#c9ced1', { z: -0.36, rx: Math.PI / 2, sx: 0.27, sy: 0.72, sz: 0.27 });
    k.add(CYL12, '#3f6b5a', { z: 0.2, rx: Math.PI / 2, sx: 0.34, sy: 0.22, sz: 0.34 });
    k.add(CYL12, '#223038', { z: 0.41, rx: Math.PI / 2, sx: 0.27, sy: 0.02, sz: 0.27 });
    k.add(BOX, '#d8322a', { x: 0.17, y: -0.1, z: -0.1, sx: 0.12, sy: 0.24, sz: 0.2 });
    k.pop();
    k.pop();
  });

  // ---- the signpost: yellow arms, each to somewhere else
  within([k, art], POST.x, ground(POST.x, POST.z), POST.z, 0, () => {
    k.add(cyl(8, 0.44), '#7f878c', { y: -0.4, sx: 0.13, sy: 4.3, sz: 0.13 });
    for (let i = 0; i < 6; i++) boulder(k, STONE, { x: Math.sin(i * 1.05) * 0.4, y: 0.05, z: Math.cos(i * 1.05) * 0.4, ry: i, sx: 0.5, sy: 0.34, sz: 0.42 });
    ARMS.forEach((_, i) => {
      const [up, turn] = [3.55 - i * 0.36, [0.5, -0.45, 0.2, 2.85, -0.15][i]];
      within([k, art], 0, up, 0, turn, () => {
        const [long, high] = [1.75, 0.3];
        k.add(ARROW, YELLOW, { x: 0.12, z: -0.03, sx: long, sy: high, sz: 0.05 });
        // the words are on both sides, and run toward the point on this one
        for (const e of [1, -1]) art.add(emberBoard(`arm${i}`, long * 0.84, high * 0.84), '#ffffff', { x: 0.12 + long * 0.43, z: e * 0.028 - 0.005, ry: e > 0 ? 0 : Math.PI });
      });
    });
  });

  // ---- cairns
  for (const [x, z, s] of [[-10.6, -4.6, 1.3], [10.4, -0.6, 1.05]]) {
    let y = ground(x, z) - 0.1;
    for (let size = s; size > s * 0.3; size *= 0.77) {
      boulder(k, ['#8d877c', '#9c958a', '#7d776d', '#a8a195'][Math.floor(rand() * 4)], { x: x + (rand() - 0.5) * 0.1, y: y + size * 0.27, z: z + (rand() - 0.5) * 0.1, ry: rand() * 3, sx: size * 1.1, sy: size * 0.64, sz: size });
      y += size * 0.47;
    }
  }
  return floor;
}
/** where the telescope is on the deck */
const SCOPE: [x: number, z: number] = [1.7, -0.72];
/** a board that ends in a point at +x, 1 m each way */
const ARROW = new THREE.ExtrudeGeometry(new THREE.Shape([[0, -0.5], [0.88, -0.5], [1, 0], [0.88, 0.5], [0, 0.5]].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 1, bevelEnabled: false });

/** where those who are photographed stand, and whoever takes the picture */
const [POSING, TAKING] = [inFrame(FRAME, 0, 0.9), inFrame(FRAME, 0.6, 6.4)];
/** where it's worn bare: round the frame, the signpost and the steps to the deck */
export const VIEW_WORN = {
  rounds: [[POSING.x, POSING.z, 2.8], [POST.x, POST.z, 1.7], [2.8, -4, 2.2]],
  ways: [[TAKING.x, TAKING.z, POSING.x, POSING.z, 1.3], [TAKING.x, TAKING.z, POST.x, POST.z, 0.8], [POST.x, POST.z, 2.8, -4, 0.9]],
} as const;

/** two in the frame and one who takes their picture, some on the deck, and one who reads the signpost */
export const VIEW_FOLK: Local[] = [
  { ...inFrame(FRAME, -0.9, 0.9), ry: FRAME.ry, does: 'cheer', wears: 'hiker', shirt: '#e8c23a' },
  { ...inFrame(FRAME, 0.7, 0.8), ry: FRAME.ry, does: 'jump', wears: 'cyclist', shirt: '#d8432f' },
  { ...TAKING, ry: FRAME.ry + Math.PI, wears: 'hiker', shirt: '#3f9d5b' },
  { ...inFrame(DECK, SCOPE[0], SCOPE[1] - 0.75), ry: DECK.ry, floor: true, wears: 'hiker', shirt: '#e87aa4' },
  { ...inFrame(DECK, -2.6, -3.6), ry: 0.2, floor: true, does: 'cheer', wears: 'hiker', shirt: '#2f7fd0' },
  { x: POST.x + 1.2, z: POST.z + 0.9, ry: -2.2, wears: 'hiker', shirt: '#f08a3c' },
];
