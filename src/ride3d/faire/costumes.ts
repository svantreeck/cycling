/** What people wear at the faire: those who ride, shoot, work and play there, and whose castle it is. Drawn like all other clothes (outfits.ts). */
import * as THREE from 'three/webgpu';
import { NECK, reach, slice } from '../egg';
import { BLOB, BOX, CONE4, cyl, CYL12, CYL8, ROCK, SLAB, type Col, type Kit } from '../kit';
import { at, band, brim, cap, coat, crown, front, HAT, hood, onBody, onHead, POLE, SHIRT, sleeves, staff } from '../tailor';

const GOLD = '#e0b34c';
const STEEL = '#b4bdc5';
const DARK_STEEL = '#7f8992';
const LEATHER = '#6b4a30';
const LINEN = '#f3ecdc';
const TURN = Math.PI * 2;

/** a robe in one color with an edge of another all round its foot, and a collar of that */
function robe(k: Kit, color: Col, edge: Col) {
  coat(k, color, 0, NECK, 1.07);
  band(k, edge, 0.02, 0.085, 1.13);
  k.add(slice(0.5, 0.6, 2, 1.13), edge);
}
/** a feather, from `x`, `y`, `z` back and up */
const feather = (k: Kit, color: Col, x: number, y: number, z: number, s = 1, tilt = -0.9) => {
  k.push(x, y, z, 0, tilt);
  k.add(BLOB, color, { y: 0.13 * s, z: -0.02, sx: 0.06 * s, sy: 0.32 * s, sz: 0.035 * s });
  k.pop();
};
/** a floppy cap with a brim turned up, a little darker, and a feather in it */
function bonnet(k: Kit, color: Col, dark: Col, plume: Col) {
  onHead(k, () => {
    k.add(new THREE.TorusGeometry(0.235, 0.032, 5, 14).rotateX(Math.PI / 2), dark, { y: 0.018, sy: 1.3 });
    k.add(crown(0, 0.2, 4, 1.42), color, { sy: 0.92 });
    feather(k, plume, 0.2, 0.06, 0.02, 1.15, -0.8);
  });
}
/** gold, with points all round it */
function crowned(k: Kit, points: number, h: number) {
  onHead(k, () => {
    k.add(cyl(14, 0.56), GOLD, { y: 0.0, sx: 0.46, sy: 0.08, sz: 0.46 });
    for (let i = 0; i < points; i++) {
      const a = (i / points) * TURN;
      k.add(CONE4, GOLD, { x: Math.sin(a) * 0.235, y: 0.06, z: Math.cos(a) * 0.235, ry: a, sx: 0.085, sy: h, sz: 0.03 });
      k.add(ROCK, i % 2 ? '#c5392d' : '#2b5a9e', { x: Math.sin(a) * 0.252, y: 0.045, z: Math.cos(a) * 0.252, sx: 0.042, sy: 0.042, sz: 0.042 });
    }
  });
}

export const costumes = {
  /** for the joust: a great helm with a plume, and a tabard over the armor in the colors of their arms */
  jouster(k: Kit) {
    coat(k, DARK_STEEL, 0, 0.5, 1.05);
    coat(k, SHIRT(), 0.1, 0.55, 1.1, 0.5);
    front(k, SHIRT(), 0.1, 0.55, 0.42, 1.11);
    band(k, GOLD, 0.31, 0.35, 1.14);
    for (const s of [-1, 1]) {
      k.add(BLOB, STEEL, { x: s * 0.25, y: 0.5, z: 0.02, sx: 0.17, sy: 0.17, sz: 0.2 });
      k.add(BLOB, DARK_STEEL, { x: s * 0.29, y: 0.4, z: 0.1, rz: s * 0.2, sx: 0.12, sy: 0.24, sz: 0.15 });
    }
    // the helm: the face shows between its rim and what's pushed up of its visor
    k.add(slice(0.56, 0.9, 5, 1.24, [0.85, TURN - 1.7]), STEEL);
    k.add(slice(0.55, 0.625, 1, 1.26), STEEL);
    onHead(k, () => {
      k.add(crown(-0.02, 0.2, 5, 1.36), STEEL, { sy: 1.22 });
      k.add(crown(0.015, 0.105, 2, 1.55, [-1, 2]), DARK_STEEL, { sy: 1.2 });
      k.add(SLAB, GOLD, { y: 0.15, z: 0.0, sx: 0.035, sy: 0.2, sz: 0.42 });
      for (const [y, z, tilt, s] of [[0.24, -0.02, -0.35, 1.25], [0.22, -0.1, -0.95, 1.35], [0.17, -0.17, -1.45, 1.2]]) feather(k, SHIRT(1.1), 0, y, z, s, tilt);
    });
  },
  archer(k: Kit) {
    const green = '#3f6b3a';
    coat(k, LEATHER, 0.12, 0.5, 1.06, 0.12);
    band(k, '#3f2c1c', 0.31, 0.35, 1.1);
    // a hood whose point hangs down behind
    k.add(slice(0.47, 0.6, 2, 1.17), green);
    hood(k, green);
    k.tube(cyl(6, 0.2), green, at(0, 0.98, -0.12), at(0, 0.86, -0.36), 0.16);
    // the quiver on their back
    k.tube(CYL8, '#7a4a2e', at(0.1, 0.24, -0.27), at(-0.12, 0.68, -0.29), 0.1);
    for (const [x, c] of [[-0.03, '#c5392d'], [0.02, LINEN], [0.05, '#c5392d']] as const) k.add(SLAB, c, { x: -0.15 + x, y: 0.8, z: -0.29, rz: 0.46, sx: 0.035, sy: 0.12, sz: 0.012 });
    // the bow, in the left hand
    k.add(new THREE.TorusGeometry(0.52, 0.017, 4, 12, 2.1).rotateZ(-1.05).rotateY(-Math.PI / 2), '#7a4f2e', { x: 0.32, y: 0.44, z: -0.26 });
    k.add(SLAB, LINEN, { x: 0.32, y: 0.44, z: 0.0, sx: 0.008, sy: 0.88, sz: 0.008 });
  },
  king(k: Kit) {
    robe(k, '#a82a34', LINEN);
    front(k, LINEN, 0.06, 0.54, 0.1, 1.11);
    for (const [y, a] of [[0.54, 0.6], [0.53, -0.7], [0.55, 1.7], [0.55, -1.8]]) onBody(k, y, a, 1.13, () => k.add(ROCK, '#2a2830', { sx: 0.022, sy: 0.05, sz: 0.015 }));
    // a gold chain, and the scepter
    front(k, GOLD, 0.44, 0.465, 0.62, 1.13);
    k.add(CYL12, GOLD, { y: 0.32, z: 0.268, rx: Math.PI / 2, sx: 0.075, sy: 0.02, sz: 0.075 });
    staff(k, GOLD, 0.78, 0.03);
    k.add(BLOB, '#c5392d', { x: -0.33, y: 0.82, z: 0.12, sx: 0.09, sy: 0.09, sz: 0.09 });
    // and a beard
    k.add(slice(0.53, 0.65, 2, 1.12, [-0.72, 1.44]), '#b9b2a6');
    crowned(k, 8, 0.15);
  },
  queen(k: Kit) {
    robe(k, '#6b3f8f', GOLD);
    band(k, GOLD, 0.35, 0.385, 1.11);
    front(k, '#8f62b5', 0.08, 0.35, 0.3, 1.1);
    // a veil down her back
    k.add(slice(0.3, 0.86, 6, 1.24, [1.75, TURN - 3.5]), '#efe6f5');
    crowned(k, 6, 0.12);
  },
  /** in a tall pointed hat with a veil at its tip, and a gown in her own color */
  lady(k: Kit) {
    coat(k, SHIRT(), 0, NECK, 1.08);
    band(k, LINEN, 0.02, 0.06, 1.12);
    front(k, LINEN, 0.05, 0.36, 0.26, 1.11);
    band(k, GOLD, 0.355, 0.39, 1.12);
    onHead(k, () => {
      k.push(0, 0.03, -0.05, 0, -0.42);
      k.add(new THREE.ConeGeometry(0.2, 0.62, 14).translate(0, 0.31, 0), SHIRT(0.85));
      k.add(cyl(14, 0.46), GOLD, { sx: 0.42, sy: 0.07, sz: 0.42 });
      k.add(BLOB, LINEN, { y: 0.55, z: -0.1, rx: 0.5, sx: 0.07, sy: 0.36, sz: 0.025 });
      k.pop();
    });
  },
  jester(k: Kit) {
    const [a, b] = ['#c5392d', '#e9b73a'];
    // in halves, the other way round below the belt
    for (const s of [0, 1]) {
      k.add(slice(0, 0.32, 4, 1.06, [s * Math.PI, Math.PI]), s ? a : b);
      k.add(slice(0.32, NECK, 3, 1.06, [s * Math.PI, Math.PI]), s ? b : a);
    }
    band(k, '#2a2830', 0.31, 0.34, 1.1);
    // a collar of points, each with a bell
    for (let i = 0; i < 8; i++) {
      const t = ((i + 0.5) / 8) * TURN;
      onBody(k, 0.53, t, 1.1, () => {
        k.add(CONE4, i % 2 ? a : b, { y: 0.03, rx: Math.PI, sx: 0.17, sy: 0.17, sz: 0.02 });
        k.add(ROCK, GOLD, { y: -0.14, z: 0.015, sx: 0.05, sy: 0.05, sz: 0.05 });
      });
    }
    // a cap with three horns
    onHead(k, () => {
      k.add(crown(-0.01, 0.2, 4, 1.34, [0, Math.PI]), a, { sy: 1.15 });
      k.add(crown(-0.01, 0.2, 4, 1.34, [Math.PI, Math.PI]), b, { sy: 1.15 });
      for (const [x, y, z, c] of [[-0.31, 0.16, 0, a], [0.31, 0.16, 0, b], [0, 0.3, -0.24, a]] as const) {
        const [root, mid, tip] = [at(x * 0.3, 0.15, z * 0.3), at(x * 0.8, y + 0.13, z * 0.8), at(x * 1.15, y - 0.03, z * 1.15)];
        k.tube(cyl(7, 0.36), c, root, mid, 0.17);
        k.tube(cyl(7, 0.2), c, mid, tip, 0.12);
        k.add(ROCK, GOLD, { x: tip.x, y: tip.y, z: tip.z, sx: 0.08, sy: 0.08, sz: 0.08 });
      }
    });
  },
  smith(k: Kit) {
    front(k, LEATHER, 0.04, 0.5, 1.05, 1.08);
    band(k, '#3f2c1c', 0.32, 0.35, 1.1);
    // a scarf tied over the hair, and the hammer
    onHead(k, () => k.add(crown(-0.005, 0.2, 4, 1.32), '#8a2f26', { sy: 1.12 }));
    for (const s of [-1, 1]) k.add(SLAB, '#8a2f26', { x: s * 0.03, y: 0.83, z: -0.27, rx: 0.5, rz: s * 0.4, sx: 0.05, sy: 0.14, sz: 0.012 });
    k.add(BLOB, SHIRT(0.95), { x: -0.27, y: 0.44, z: 0.1, sx: 0.13, sy: 0.24, sz: 0.16 });
    k.tube(POLE, '#8a5f3c', at(-0.33, 0.36, 0.2), at(-0.33, 0.72, 0.24), 0.035);
    k.add(BOX, DARK_STEEL, { x: -0.33, y: 0.68, z: 0.24, sx: 0.1, sy: 0.1, sz: 0.24 });
  },
  minstrel(k: Kit) {
    coat(k, SHIRT(), 0.14, 0.56, 1.07);
    for (const s of [-1, 1]) front(k, LINEN, 0.16, 0.54, 0.07, 1.09, s * 0.42);
    band(k, LEATHER, 0.31, 0.345, 1.1);
    bonnet(k, SHIRT(0.7), SHIRT(0.56), LINEN);
    // a lute, held across
    k.push(0.03, 0.38, reach(0.38) + 0.1, 0, -0.12);
    k.add(BLOB, '#b9793f', { x: -0.06, sx: 0.32, sy: 0.27, sz: 0.13 });
    k.add(CYL12, '#e0b27a', { x: -0.06, z: 0.045, rx: Math.PI / 2, sx: 0.26, sy: 0.03, sz: 0.23 });
    k.add(CYL12, '#4a3024', { x: -0.05, z: 0.065, rx: Math.PI / 2, sx: 0.08, sy: 0.02, sz: 0.08 });
    k.tube(BOX, '#4a3024', at(0.06, 0.03, 0.03), at(0.32, 0.15, 0.0), 0.045);
    k.tube(BOX, '#4a3024', at(0.32, 0.15, 0), at(0.35, 0.18, -0.09), 0.045);
    k.pop();
  },
  /** with a trumpet, from which hangs a small banner */
  herald(k: Kit) {
    // a tabard in quarters
    for (const [y0, y1, s, c] of [[0.1, 0.33, -1, '#e9b73a'], [0.1, 0.33, 1, '#2b5a9e'], [0.33, 0.55, -1, '#2b5a9e'], [0.33, 0.55, 1, '#e9b73a']] as const) k.add(slice(y0, y1, 3, 1.08, [s > 0 ? 0 : Math.PI, Math.PI]), c);
    bonnet(k, '#2b5a9e', '#22487e', '#e9b73a');
    // held up to the sky
    k.push(-0.1, 0.62, 0.19, 0, -1.2);
    k.tube(POLE, GOLD, at(0, 0, 0), at(0, 0, 0.44), 0.034);
    k.add(new THREE.CylinderGeometry(0.075, 0.018, 0.13, 10).rotateX(Math.PI / 2), GOLD, { z: 0.44 });
    k.add(SLAB, '#c5392d', { y: -0.12, z: 0.27, sx: 0.012, sy: 0.2, sz: 0.24 });
    k.add(SLAB, '#e9b73a', { y: -0.21, z: 0.27, sx: 0.014, sy: 0.03, sz: 0.24 });
    k.pop();
  },
  /** for the dance round the maypole: flowers in the hair, and a sash */
  maypoler(k: Kit) {
    coat(k, LINEN, 0, NECK, 1.06);
    band(k, SHIRT(), 0.02, 0.055, 1.1);
    band(k, SHIRT(), 0.33, 0.39, 1.1);
    for (const s of [-1, 1]) k.add(SLAB, SHIRT(), { x: s * 0.06, y: 0.27, z: -0.27, rx: 0.25, rz: s * 0.25, sx: 0.07, sy: 0.22, sz: 0.012 });
    onHead(k, () => {
      const blooms: Col[] = ['#d9718f', '#f6efe0', '#e9b73a', '#8f62b5'];
      for (let i = 0; i < 12; i++) k.add(BLOB, i % 3 === 2 ? '#4f8a3f' : blooms[i % 4], { x: Math.sin((i / 12) * TURN) * 0.225, y: 0.035, z: Math.cos((i / 12) * TURN) * 0.225, sx: 0.1, sy: 0.085, sz: 0.1 });
    });
  },
  /** who looks after a knight's horse and lances */
  squire(k: Kit) {
    coat(k, SHIRT(), 0.1, 0.55, 1.07);
    front(k, LINEN, 0.12, 0.54, 0.16, 1.09);
    band(k, LEATHER, 0.31, 0.35, 1.1);
    sleeves(k, SHIRT(0.85), LEATHER);
    onHead(k, () => k.add(crown(-0.005, 0.2, 4, 1.34), SHIRT(0.7), { sy: 1.0 }));
  },
  /** a merchant or a craftsman: an apron over a shirt, and a flat cap */
  trader(k: Kit) {
    front(k, LINEN, 0.05, 0.4, 0.85, 1.07);
    band(k, LEATHER, 0.37, 0.405, 1.09);
    brim(k, HAT(0.7), 0.5);
    cap(k, HAT(0.7));
  },
};
