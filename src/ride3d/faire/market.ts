/** The stalls of the faire: each has a striped awning, a counter, a sign, and what's made and sold there. All face +z, in the kits' current frame. */
import * as THREE from 'three/webgpu';
import { BLOB, BOX, CONE4, CONE8, cyl, CYL12, CYL8, pick, ROCK, shade, SLAB, type Col, type Kit } from '../kit';
import { FIRE, LANTERN } from '../lights';
import type { Pumpkins } from '../pumpkin';
import { turned, type Side } from '../rounded';
import { PAINTS, showing, type Paint, type Sign } from './heraldry';
import { GOLD, IRON, OAK, PALE_OAK, POLE } from './props';
import { canopy, sheets, type Stripes, type Tenting } from './tents';

export interface MarketKits extends Tenting {
  /** too small to see from far off */
  fine: Kit;
  /** pumpkins, each put where it lies in the frame of one of the kits */
  crop: Pumpkins;
  /** what's lit after dark, or `fine` by day */
  lit: Kit;
  signs: Kit;
}

const STEEL = '#b9c2c9';

/** how wide and deep a stall is, and how high its counter (m) */
export const STALL = { w: 4.2, d: 2.8, counter: 0.98 };
/** what's behind the counter leaves this much room in front of it for whoever minds it (m) */
const BACK_Z = -STALL.d / 2 + 0.25;
const FRONT_Z = STALL.d / 2 - 0.35;

interface Stall {
  sign: Sign;
  stripes: [Paint, Paint];
  /** the cloth that hangs down in front of its counter */
  skirt: Paint;
  goods: (o: MarketKits, dusk: boolean, rand: () => number) => void;
}

/** a small vessel turned on a wheel */
const pot = (k: Kit, color: Col, side: Side, x: number, y: number, z: number, s = 1) => k.add(turned(side, 10, true), color, { x, y, z, sx: s, sy: s, sz: s });
const JUG: Side = [[0.02, 0], [0.11, 0.01], [0.17, 0.13], [0.15, 0.25], [0.07, 0.35], [0.1, 0.42]];
const BOWL: Side = [[0.02, 0], [0.09, 0.01], [0.17, 0.09], [0.2, 0.17]];
const VASE: Side = [[0.02, 0], [0.09, 0.01], [0.1, 0.1], [0.19, 0.3], [0.16, 0.44], [0.07, 0.52], [0.11, 0.6]];

/** boards to put things on, along the back: so many, the first of them at y */
function shelves(k: Kit, y: number, n: number, every: number, w = STALL.w - 0.5) {
  for (let i = 0; i < n; i++) k.add(SLAB, PALE_OAK, { y: y + i * every, z: BACK_Z, sx: w, sy: 0.06, sz: 0.36 });
  for (const e of [-1, 1]) k.add(BOX, OAK, { x: (e * w) / 2, z: BACK_Z, sx: 0.08, sy: y + (n - 1) * every + 0.3, sz: 0.36 });
}
/** a slatted box, `of` things in it */
function crate(k: Kit, x: number, y: number, z: number, of: Col, rand: () => number, tilt = 0.32) {
  k.push(x, y, z, 0, tilt);
  for (const e of [-1, 1]) {
    k.add(SLAB, PALE_OAK, { x: e * 0.36, y: 0.11, sx: 0.05, sy: 0.22, sz: 0.56 });
    k.add(SLAB, PALE_OAK, { y: 0.11, z: e * 0.27, sx: 0.74, sy: 0.2, sz: 0.05 });
  }
  for (let i = 0; i < 12; i++) k.add(ROCK, shade(of, 0.88 + rand() * 0.24), { x: -0.26 + (i % 4) * 0.172, y: 0.17 + rand() * 0.04, z: -0.17 + Math.floor(i / 4) * 0.17, ry: i, sx: 0.185, sy: 0.18, sz: 0.185 });
  k.pop();
}
/** a barrel, `r` out in its middle, on its end */
export function barrel(k: Kit, x: number, y: number, z: number, r = 0.36, h = 0.95) {
  k.add(turned([[r * 0.8, 0], [r * 0.97, h * 0.28], [r, h * 0.5], [r * 0.97, h * 0.72], [r * 0.8, h]], 12), '#8a5f3c', { x, y, z });
  for (const f of [0.16, 0.84]) k.add(CYL12, IRON, { x, y: y + h * f - 0.035, z, sx: r * 1.86, sy: 0.07, sz: r * 1.86 });
  k.add(CYL12, '#6f4a2e', { x, y: y + h - 0.04, z, sx: r * 1.58, sy: 0.03, sz: r * 1.58 });
}
/** the same lying down, its end to +z */
export function cask(k: Kit, x: number, y: number, z: number, r = 0.36, long = 0.95) {
  k.push(x, y + r, z - long / 2, 0, Math.PI / 2);
  barrel(k, 0, 0, 0, r, long);
  k.pop();
}
/** a sword, its point down from the origin */
export function sword(k: Kit, x: number, y: number, z: number, hilt: Col, blade: Col = STEEL, tilt = 0) {
  k.push(x, y, z);
  k.frame.multiply(new THREE.Matrix4().makeRotationZ(tilt));
  k.add(SLAB, blade, { y: -0.42, sx: 0.075, sy: 0.84, sz: 0.022 });
  k.add(SLAB, hilt, { y: 0.02, sx: 0.32, sy: 0.05, sz: 0.06 });
  k.add(SLAB, '#4a3024', { y: 0.13, sx: 0.05, sy: 0.2, sz: 0.05 });
  k.add(BLOB, hilt, { y: 0.25, sx: 0.09, sy: 0.09, sz: 0.09 });
  k.pop();
}
/** a round shield that faces +z */
export function buckler(k: Kit, x: number, y: number, z: number, of: Col, rim: Col, s = 0.62) {
  k.add(CYL12, rim, { x, y, z, rx: Math.PI / 2, sx: s, sy: 0.05, sz: s });
  k.add(CYL12, of, { x, y, z: z + 0.02, rx: Math.PI / 2, sx: s * 0.82, sy: 0.05, sz: s * 0.82 });
  k.add(BLOB, rim, { x, y, z: z + 0.07, sx: s * 0.26, sy: s * 0.26, sz: 0.1 });
}
/** loaves in a row */
const LOAF = new THREE.IcosahedronGeometry(0.5, 1);

export const STALLS: Record<string, Stall> = {
  baker: {
    sign: 'baker',
    stripes: ['gold', 'white'],
    skirt: 'white',
    goods({ fine: k, lit }, dusk, rand) {
      shelves(k, 1.15, 2, 0.5);
      const crust = ['#c98a45', '#b87434', '#d9a25a'];
      for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) k.add(LOAF, pick(rand, crust), { x: -1.5 + i * 0.6, y: 1.27 + r * 0.5, z: BACK_Z + 0.02, ry: rand() * 0.6, sx: 0.46, sy: 0.24, sz: 0.28 });
      // rolls in a basket, pies, and pretzels on a pole
      k.add(cyl(12, 0.6), '#a87a4c', { x: -1.35, y: STALL.counter, z: FRONT_Z, sx: 0.62, sy: 0.24, sz: 0.5 });
      for (let i = 0; i < 9; i++) k.add(ROCK, pick(rand, crust), { x: -1.35 + Math.cos(i * 2.4) * 0.18 * (i % 3) * 0.6, y: STALL.counter + 0.28 + (i > 6 ? 0.1 : 0), z: FRONT_Z + Math.sin(i * 2.4) * 0.14 * (i % 3) * 0.6, sx: 0.2, sy: 0.15, sz: 0.16 });
      for (const [i, c] of ['#b8382c', '#6b3f8f', '#d98a2b'].entries()) {
        const x = -0.45 + i * 0.5;
        k.add(cyl(12, 0.6), '#c98a45', { x, y: STALL.counter, z: FRONT_Z, sx: 0.4, sy: 0.1, sz: 0.4 });
        k.add(CYL12, c, { x, y: STALL.counter + 0.09, z: FRONT_Z, sx: 0.38, sy: 0.03, sz: 0.38 });
      }
      k.add(POLE, OAK, { x: 1.35, y: STALL.counter, z: FRONT_Z, sx: 0.05, sy: 0.85, sz: 0.05 });
      for (let i = 0; i < 4; i++) k.add(new THREE.TorusGeometry(0.12, 0.04, 5, 10), '#a8652c', { x: 1.35, y: STALL.counter + 0.22 + i * 0.16, z: FRONT_Z + (i % 2 ? 0.05 : -0.05), rx: 0.3 });
      // the oven beside it
      k.add(turned([[0.95, 0], [0.95, 0.5], [0.8, 0.95], [0.45, 1.3], [0.05, 1.42]], 16, true), '#c9a88a', { x: -3.05, z: -0.4 });
      k.add(CYL8, '#a5846a', { x: -3.05, y: 1.3, z: -0.55, sx: 0.36, sy: 0.7, sz: 0.36 });
      lit.add(CYL12, dusk ? '#ffa040' : '#3a241a', { x: -3.05, y: 0.62, z: 0.42, rx: Math.PI / 2, sx: 0.62, sy: 0.12, sz: 0.5 });
    },
  },
  potter: {
    sign: 'potter',
    stripes: ['blue', 'white'],
    skirt: 'blue',
    goods({ fine: k }, _dusk, rand) {
      shelves(k, 1.1, 3, 0.5);
      const glaze = ['#b5583a', '#3f7f9a', '#d9b36a', '#5f8a5a', '#e6dac2', '#8a4f38'];
      for (let r = 0; r < 3; r++) for (let i = 0; i < 8; i++) pot(k, pick(rand, glaze), [JUG, BOWL, VASE][(i + r) % 3], -1.62 + i * 0.46, 1.13 + r * 0.5, BACK_Z, 0.72);
      for (let i = 0; i < 7; i++) pot(k, pick(rand, glaze), [VASE, JUG, BOWL][i % 3], -1.7 + i * 0.55, STALL.counter + 0.02, FRONT_Z, 0.95);
      for (const [x, s] of [[2.65, 1.9], [3.25, 1.5], [2.9, 1.2]] as const) pot(k, pick(rand, glaze), VASE, x, 0, 1.2 - s * 0.3, s);
    },
  },
  smith: {
    sign: 'smith',
    stripes: ['black', 'red'],
    skirt: 'red',
    goods({ fine: k, lit }, dusk) {
      shelves(k, 2.0, 1, 0);
      for (let i = 0; i < 5; i++) sword(k, -1.5 + i * 0.42, 1.95, BACK_Z + 0.16, i % 2 ? GOLD : STEEL);
      buckler(k, 0.9, 1.62, BACK_Z + 0.12, PAINTS.red, GOLD);
      buckler(k, 1.55, 1.62, BACK_Z + 0.12, PAINTS.blue, STEEL);
      for (let i = 0; i < 4; i++) k.add(cyl(10), STEEL, { x: -1.4 + i * 0.5, y: STALL.counter, z: FRONT_Z, sx: 0.28, sy: 0.24, sz: 0.28 });
      for (let i = 0; i < 4; i++) k.add(BLOB, STEEL, { x: -1.4 + i * 0.5, y: STALL.counter + 0.26, z: FRONT_Z, sx: 0.29, sy: 0.22, sz: 0.29 });
      // horseshoes
      for (const x of [0.9, 1.3]) k.add(new THREE.TorusGeometry(0.11, 0.026, 4, 9, Math.PI * 1.3).rotateX(Math.PI / 2), IRON, { x, y: STALL.counter + 0.03, z: FRONT_Z });
      // the forge beside it, and the anvil on its block
      k.push(3.2, 0, -0.3);
      k.add(BOX, '#8d8579', { sx: 1.5, sy: 0.85, sz: 1.1 });
      k.add(BOX, '#6f685e', { y: 0.85, z: -0.35, sx: 1.5, sy: 1, sz: 0.4 });
      k.add(CONE4, '#5b554c', { y: 1.85, z: -0.35, sx: 1.5, sy: 0.9, sz: 0.5 });
      lit.add(ROCK, dusk ? '#ff7a2a' : '#e0602a', { y: 0.9, z: 0.15, sx: 0.9, sy: 0.24, sz: 0.55 });
      if (dusk) lit.lamp(0, 1.2, 0.3, FIRE);
      k.add(CYL8, OAK, { x: -0.55, z: 1.35, sx: 0.55, sy: 0.55, sz: 0.55 });
      k.add(SLAB, IRON, { x: -0.55, y: 0.62, z: 1.35, sx: 0.3, sy: 0.16, sz: 0.24 });
      k.add(SLAB, IRON, { x: -0.5, y: 0.77, z: 1.35, sx: 0.66, sy: 0.16, sz: 0.26 });
      k.add(CONE8, IRON, { x: -0.83, y: 0.77, z: 1.35, rz: Math.PI / 2, sx: 0.2, sy: 0.32, sz: 0.24 });
      barrel(k, 0.75, 0, 1.2, 0.3, 0.7);
      k.pop();
    },
  },
  weaver: {
    sign: 'weaver',
    stripes: ['purple', 'gold'],
    skirt: 'purple',
    goods({ fine: k, c }, _dusk, rand) {
      // rolls of cloth, standing and lying
      const dyes = Object.values(PAINTS).filter((x) => x !== PAINTS.black);
      for (let i = 0; i < 8; i++) k.add(CYL12, dyes[(i * 3) % dyes.length], { x: -1.75 + i * 0.5, y: 0.7, z: BACK_Z, sx: 0.3, sy: 1.15 + rand() * 0.3, sz: 0.3 });
      k.add(BOX, PALE_OAK, { z: BACK_Z, sx: STALL.w - 0.3, sy: 0.7, sz: 0.5 });
      for (let i = 0; i < 6; i++) k.add(CYL12, dyes[(i * 2 + 1) % dyes.length], { x: -1.3 + (i % 3) * 0.95, y: STALL.counter + 0.12 + (i > 2 ? 0.2 : 0), z: FRONT_Z + (i > 2 ? 0.02 : 0), rz: -Math.PI / 2, sx: 0.22, sy: 0.84, sz: 0.22 });
      // a tapestry on each side
      for (const e of [-1, 1]) c.add(sheets([[e * 2.13, 2.1, -1.1], [e * 2.13, 2.1, 0.5], [e * 2.13, 0.6, 0.5], [e * 2.13, 0.6, -1.1]]), PAINTS[e < 0 ? 'teal' : 'pink']);
    },
  },
  fruit: {
    sign: 'fruit',
    stripes: ['green', 'white'],
    skirt: 'green',
    goods({ fine: k, crop }, _dusk, rand) {
      const crops = ['#c8402f', '#d9a83a', '#7fae3f', '#e07b2e', '#8a3f6a'];
      for (let i = 0; i < 5; i++) crate(k, -1.66 + i * 0.83, STALL.counter, FRONT_Z - 0.06, crops[i], rand);
      for (let i = 0; i < 4; i++) crate(k, -1.2 + i * 0.82, 0.42, FRONT_Z + 0.85, crops[(i + 2) % 5], rand, 0.42);
      for (let i = 0; i < 4; i++) k.add(BOX, OAK, { x: -1.2 + i * 0.82, z: FRONT_Z + 0.85, sx: 0.7, sy: 0.42, sz: 0.5 });
      // pumpkins, on the grass and on the shelf
      for (const [x, z, s] of [[2.6, 1, 0.76], [3.2, 0.7, 0.58], [2.9, 1.7, 0.5]]) crop.add(k, x, 0, z, s);
      shelves(k, 1.3, 1, 0);
      for (let i = 0; i < 5; i++) crop.add(k, -1.4 + i * 0.7, 1.33, BACK_Z, 0.4);
    },
  },
  mead: {
    sign: 'mead',
    stripes: ['orange', 'white'],
    skirt: 'gold',
    goods({ fine: k }) {
      // casks on a rack, two over three
      for (let i = 0; i < 3; i++) cask(k, -0.95 + i * 0.95, 0.35, BACK_Z + 0.35, 0.42, 1);
      for (let i = 0; i < 2; i++) cask(k, -0.48 + i * 0.95, 1.08, BACK_Z + 0.35, 0.42, 1);
      for (const z of [-0.2, 0.55]) k.add(BOX, OAK, { y: 0.05, z: BACK_Z + z, sx: 3.1, sy: 0.3, sz: 0.16 });
      for (let i = 0; i < 3; i++) k.add(CYL8, GOLD, { x: -0.95 + i * 0.95, y: 0.55, z: BACK_Z + 0.9, rx: Math.PI / 2, sx: 0.09, sy: 0.18, sz: 0.09 });
      for (let i = 0; i < 6; i++) {
        const x = -1.5 + i * 0.52;
        k.add(CYL12, '#9a6a42', { x, y: STALL.counter, z: FRONT_Z, sx: 0.2, sy: 0.24, sz: 0.2 });
        k.add(BLOB, '#fff6df', { x, y: STALL.counter + 0.25, z: FRONT_Z, sx: 0.21, sy: 0.12, sz: 0.21 });
        k.add(new THREE.TorusGeometry(0.07, 0.02, 4, 8), '#7a5236', { x: x + 0.12, y: STALL.counter + 0.12, z: FRONT_Z });
      }
      barrel(k, 2.75, 0, 0.8);
      barrel(k, 3.4, 0, 0.35);
      barrel(k, 3.05, 0.95, 0.55);
    },
  },
  bowyer: {
    sign: 'bowyer',
    stripes: ['green', 'gold'],
    skirt: 'green',
    goods({ fine: k }) {
      const bow = (x: number, y: number, z: number, c: Col) => {
        k.add(new THREE.TorusGeometry(0.75, 0.032, 4, 12, 1.9).rotateZ(-0.95), c, { x: x - 0.55, y, z });
        k.add(SLAB, '#e9e2cf', { x: x - 0.12, y, z, sx: 0.012, sy: 1.2, sz: 0.012 });
      };
      k.add(SLAB, PALE_OAK, { y: 1.55, z: BACK_Z, sx: STALL.w - 0.3, sy: 1.5, sz: 0.06 });
      for (let i = 0; i < 6; i++) bow(-1.15 + i * 0.55, 1.55, BACK_Z + 0.08, ['#7a4f2e', '#a8743e', '#5a3524'][i % 3]);
      // quivers full of arrows
      for (let i = 0; i < 3; i++) {
        const x = -1.3 + i * 1.2;
        k.add(cyl(8, 0.6), '#7a4a2e', { x, y: STALL.counter, z: FRONT_Z, sx: 0.24, sy: 0.42, sz: 0.24 });
        for (let j = 0; j < 5; j++) {
          const [dx, dz] = [Math.cos(j * 1.257) * 0.06, Math.sin(j * 1.257) * 0.06];
          k.add(POLE, '#d9b98a', { x: x + dx, y: STALL.counter + 0.3, z: FRONT_Z + dz, sx: 0.02, sy: 0.44, sz: 0.02 });
          k.add(SLAB, j % 2 ? PAINTS.red : PAINTS.white, { x: x + dx, y: STALL.counter + 0.7, z: FRONT_Z + dz, ry: j, sx: 0.07, sy: 0.12, sz: 0.012 });
        }
      }
    },
  },
};

/** One of them. */
export function stall(o: MarketKits, { sign, stripes, skirt, goods }: Stall, dusk: boolean, rand: () => number) {
  const { c, k, fine, lit, signs } = o;
  const { w, d, counter } = STALL;
  const colors = stripes.map((s) => PAINTS[s]) as unknown as Stripes;
  canopy(o, { w, d, h: 2.45, rise: 1, stripes: colors });
  // the back wall, and the counter with its cloth, scalloped at the foot
  c.add(sheets([[-w / 2, 0, -d / 2], [w / 2, 0, -d / 2], [w / 2, 2.5, -d / 2], [-w / 2, 2.5, -d / 2]]), shade(colors[0], 0.8));
  k.add(SLAB, PALE_OAK, { y: counter - 0.04, z: FRONT_Z, sx: w - 0.1, sy: 0.08, sz: 0.74 });
  k.add(BOX, shade(PAINTS[skirt], 0.94), { z: FRONT_Z, sx: w - 0.3, sy: counter - 0.08, sz: 0.56 });
  c.add(sheets(...Array.from({ length: 7 }, (_, i): [number, number, number][] => {
    const [x0, x1] = [-w / 2 + 0.05 + (i * (w - 0.1)) / 7, -w / 2 + 0.05 + ((i + 1) * (w - 0.1)) / 7];
    return [[x0, counter - 0.06, FRONT_Z + 0.39], [x0, counter - 0.3, FRONT_Z + 0.39], [(x0 + x1) / 2, counter - 0.52, FRONT_Z + 0.4], [x1, counter - 0.3, FRONT_Z + 0.39], [x1, counter - 0.06, FRONT_Z + 0.39]];
  })), PAINTS[stripes[1] === skirt ? stripes[0] : stripes[1]]);
  goods(o, dusk, rand);
  // its name hangs from the awning, and a lantern beside that
  for (const x of [-0.7, 0.7]) fine.add(POLE, IRON, { x, y: 2.14, z: d / 2 + 0.24, sx: 0.03, sy: 0.36, sz: 0.03 });
  k.add(SLAB, OAK, { y: 1.86, z: d / 2 + 0.24, sx: 1.9, sy: 0.8, sz: 0.06 });
  signs.add(showing(new THREE.PlaneGeometry(1.78, 0.74), sign), '#ffffff', { y: 1.86, z: d / 2 + 0.28 });
  fine.add(SLAB, IRON, { x: 1.55, y: 2.2, z: d / 2 + 0.2, sx: 0.03, sy: 0.3, sz: 0.03 });
  lit.add(BOX, dusk ? '#ffcf6b' : '#f1e3b8', { x: 1.55, y: 1.78, z: d / 2 + 0.2, sx: 0.18, sy: 0.26, sz: 0.18 });
  fine.add(CONE4, IRON, { x: 1.55, y: 2.03, z: d / 2 + 0.2, sx: 0.28, sy: 0.14, sz: 0.28 });
  if (dusk) lit.lamp(1.55, 1.9, d / 2 + 0.3, LANTERN);
}

/** The fortune teller's own small table, for before a tent. */
export function fortunes({ fine: k, lit, signs }: MarketKits, dusk: boolean) {
  k.add(CYL12, PAINTS.purple, { sx: 1.1, sy: 0.78, sz: 1.1 });
  k.add(CYL12, PAINTS.gold, { y: 0.76, sx: 1.16, sy: 0.05, sz: 1.16 });
  k.add(cyl(10, 0.35), GOLD, { y: 0.81, sx: 0.3, sy: 0.1, sz: 0.3 });
  lit.add(BLOB, dusk ? '#c9a8ff' : '#cfe0f2', { y: 1.05, sx: 0.36, sy: 0.36, sz: 0.36 });
  if (dusk) lit.lamp(0, 1.1, 0, { ...LANTERN, color: '#b48cff' });
  k.add(SLAB, PAINTS.white, { x: 0.28, y: 0.83, z: 0.24, ry: 0.4, sx: 0.16, sy: 0.02, sz: 0.24 });
  // what it says, on a post
  k.add(BOX, OAK, { x: -1.35, z: 0.2, sx: 0.12, sy: 1.9, sz: 0.12 });
  k.add(SLAB, OAK, { x: -1.35, y: 1.6, z: 0.28, sx: 1.4, sy: 0.62, sz: 0.06 });
  signs.add(showing(new THREE.PlaneGeometry(1.3, 0.55), 'fortunes'), '#ffffff', { x: -1.35, y: 1.6, z: 0.32 });
}
