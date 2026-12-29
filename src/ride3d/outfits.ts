/** What people wear and carry for their work, so you can tell a priest from a lumberjack. Drawn over the egg (egg.ts), one unit tall and facing +z. */
import * as THREE from 'three/webgpu';
import { NECK, reach, slice } from './egg';
import { costumes } from './faire/costumes';
import type { Ends } from './farParts';
import { beachClothes, snowClothes } from './holidayClothes';
import { BLOB, CONE4, cyl, CYL12, CYL8, Kit, ROCK, shade, SLAB, type Col } from './kit';
import { rougher } from './rougher';
import { at, band, basket, brim, cap, coat, front, hood, onBody, onHead, ownColors, peak, POLE, scarf, sleeves, staff, straw, sunHat } from './tailor';

/** a samurai's armor: rows of plates laced together, shoulder guards, and a helmet with golden horns; a sword at the belt */
function armor(k: Kit, plates: Col, lace: Col) {
  for (let i = 0; i < 3; i++) k.add(slice(0.03 + i * 0.075, 0.1 + i * 0.075, 1, 1.16 - i * 0.03), i % 2 ? shade(plates, 0.8) : plates);
  for (let i = 0; i < 4; i++) {
    k.add(slice(0.27 + i * 0.07, 0.33 + i * 0.07, 1, 1.09), plates);
    k.add(slice(0.325 + i * 0.07, 0.342 + i * 0.07, 1, 1.1), lace);
  }
  k.add(slice(0.25, 0.29, 1, 1.13), '#f1ead8');
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) k.add(SLAB, i % 2 ? lace : plates, { x: s * (0.245 + i * 0.022), y: 0.52 - i * 0.068, rz: s * 0.3, sx: 0.04, sy: 0.075, sz: 0.24 });
  k.add(slice(0.6, 0.8, 3, 1.42, [0.95, Math.PI * 2 - 1.9]), plates);
  k.add(slice(0.8, 1, 4, 1.42).translate(0, -0.8, 0), '#2b2d35', { y: 0.845, z: -0.008, rx: -0.14, sy: 1.25 });
  k.add(slice(0.8, 0.83, 1, 1.52), GOLDEN, { y: 0.03, rx: -0.1 });
  for (const s of [-1, 1]) {
    k.tube(POLE, GOLDEN, at(s * 0.03, 0.9, 0.2), at(s * 0.13, 1.01, 0.22), 0.035);
    k.tube(POLE, GOLDEN, at(s * 0.13, 1.01, 0.22), at(s * 0.17, 1.17, 0.19), 0.026);
  }
  k.add(BLOB, GOLDEN, { y: 0.91, z: 0.215, sx: 0.09, sy: 0.09, sz: 0.04 });
  k.tube(POLE, '#23222a', at(0.27, 0.36, 0.2), at(0.3, 0.27, -0.3), 0.034);
  k.tube(POLE, '#8a2f28', at(0.262, 0.385, 0.32), at(0.27, 0.36, 0.2), 0.036);
}
const GOLDEN = '#e0b34c';

const drawn = {
  ...snowClothes,
  ...beachClothes,
  ...costumes,

  // ------------------------------ Jadewater
  samurai(k: Kit) {
    armor(k, '#9c2b26', '#e0b34c');
    staff(k, '#3a2a24', 1.42, 0.034);
    k.add(CONE4, '#dfe6ea', { x: -0.33, y: 1.4, z: 0.12, sx: 0.055, sy: 0.18, sz: 0.025 });
    k.add(CYL8, '#d8402f', { x: -0.33, y: 1.34, z: 0.12, sx: 0.09, sy: 0.07, sz: 0.09 });
  },
  retainer(k: Kit) {
    // a banner on the back
    armor(k, '#2b3f66', '#e8e2d2');
    k.tube(POLE, '#3a2a24', at(0.05, 0.4, -0.28), at(0.05, 1.54, -0.32), 0.026);
    k.add(SLAB, '#f4eede', { x: 0.19, y: 1.23, z: -0.31, sx: 0.27, sy: 0.6, sz: 0.012 });
    k.add(CYL12, '#b8382c', { x: 0.19, y: 1.36, z: -0.32, rx: Math.PI / 2, sx: 0.17, sy: 0.03, sz: 0.17 });
  },
  ninja(k: Kit) {
    const black = '#262a35';
    coat(k, black, 0.01, NECK, 1.05);
    // only the eyes show
    front(k, '#1e212a', 0.55, 0.695, 1.3, 1.09);
    hood(k, black);
    k.add(slice(0.29, 0.345, 1, 1.09), '#a8322a');
    for (const s of [-1, 1]) k.add(SLAB, '#a8322a', { x: s * 0.035 + 0.05, y: 0.6, z: -0.3, rx: 0.9, rz: s * 0.25, sx: 0.06, sy: 0.24, sz: 0.012 });
    k.tube(POLE, '#1a1a20', at(0.2, 0.22, -0.26), at(-0.17, 0.74, -0.25), 0.036);
    k.tube(POLE, '#a8322a', at(-0.17, 0.74, -0.25), at(-0.27, 0.88, -0.25), 0.032);
    k.add(CYL8, GOLDEN, { x: -0.17, y: 0.735, z: -0.25, rz: 0.62, sx: 0.085, sy: 0.02, sz: 0.085 });
  },
  bonze(k: Kit) {
    // a Buddhist monk: a robe over one shoulder, and beads
    coat(k, '#d98a2b', 0.01, 0.55, 1.06);
    k.add(slice(0.02, 0.05, 1, 1.1), '#b86c1e');
    const fold = new THREE.TorusGeometry(0.245, 0.042, 5, 16).rotateX(Math.PI / 2);
    k.add(fold, '#a8501f', { y: 0.42, rz: 0.62, sx: 1, sy: 1.5, sz: 1 });
    for (let i = 0; i < 9; i++) {
      const a = (i / 8 - 0.5) * 1.5;
      const y = 0.49 - Math.cos(a) * 0.13;
      k.add(ROCK, '#5b3220', { x: Math.sin(a) * 0.14, y, z: reach(y) * 1.1 + 0.02 - Math.abs(a) * 0.05, sx: 0.036, sy: 0.036, sz: 0.036 });
    }
  },
  ferryman(k: Kit) {
    coat(k, '#3a5878', 0.04, 0.56, 1.06, 0.12);
    k.add(slice(0.3, 0.35, 1, 1.1), '#efe6d2');
    straw(k, 1.06);
  },
  ricer(k: Kit) {
    front(k, '#4f6f8a', 0.08, 0.45, 1.1);
    straw(k, 0.9);
    // a bundle of seedlings
    for (let i = 0; i < 6; i++) k.tube(POLE, i % 2 ? '#6fae45' : '#8cc558', at(-0.27, 0.4, 0.15), at(-0.27 + Math.cos(i) * 0.1, 0.66, 0.17 + Math.sin(i) * 0.09), 0.02);
  },
  kimono(k: Kit) {
    for (const s of [-1, 1]) k.add(SLAB, '#fbf6ea', { x: s * 0.055, y: 0.5, z: reach(0.5) + 0.012, rx: -0.32, rz: s * 0.55, sx: 0.035, sy: 0.17, sz: 0.012 });
    k.add(slice(0.31, 0.45, 2, 1.07), '#f0cf86');
    k.add(slice(0.365, 0.395, 1, 1.1), '#a8322a');
    for (const s of [-1, 1]) k.add(SLAB, '#f0cf86', { x: s * 0.085, y: 0.41, z: -0.285, rz: s * 0.3, sx: 0.17, sy: 0.14, sz: 0.05 });
    // the hair up, with a pin in it
    cap(k, '#1f1b20');
    k.add(BLOB, '#1f1b20', { y: 1.02, z: -0.08, sx: 0.22, sy: 0.19, sz: 0.2 });
    k.tube(POLE, GOLDEN, at(-0.16, 1.0, -0.06), at(0.16, 1.07, -0.06), 0.016);
    k.add(BLOB, '#d8402f', { x: 0.16, y: 1.07, z: -0.06, sx: 0.06, sy: 0.06, sz: 0.06 });
  },
  drummer(k: Kit) {
    coat(k, '#2f5f9a', 0.14, 0.56, 1.07, 0.3);
    for (const s of [-1, 1]) front(k, '#f6f1e4', 0.14, 0.56, 0.07, 1.09, s * 0.36);
    k.add(slice(0.3, 0.34, 1, 1.09), '#f6f1e4');
    k.add(slice(0.8, 0.845, 1, 1.24), '#f6f1e4');
    for (const s of [-1, 1]) k.add(SLAB, '#f6f1e4', { x: s * 0.05, y: 0.85, z: -0.23, rz: s * 0.6, sx: 0.11, sy: 0.04, sz: 0.02 });
  },
  dancer(k: Kit) {
    // the legs of a dragon
    coat(k, '#cf3a2a', 0.01, 0.4, 1.07);
    for (const y of [0.06, 0.18, 0.3]) k.add(slice(y, y + 0.035, 1, 1.11), '#f2c63e');
    k.add(slice(0.8, 0.85, 1, 1.24), '#f2c63e');
  },

  // ------------------------------ everywhere else
  priest(k: Kit) {
    coat(k, '#24232b', 0.02, NECK);
    k.add(slice(0.545, 0.6, 1, 1.07), '#f7f4ec');
    for (const s of [-1, 1]) front(k, '#efe6cf', 0.14, 0.55, 0.13, 1.08, s * 0.42);
    for (const s of [-1, 1]) front(k, '#c9a13a', 0.17, 0.2, 0.14, 1.1, s * 0.42);
    // a little cross on a chain
    k.add(SLAB, '#d4a73a', { y: 0.43, z: reach(0.43) + 0.02, sx: 0.018, sy: 0.09, sz: 0.012 });
    k.add(SLAB, '#d4a73a', { y: 0.445, z: reach(0.43) + 0.02, sx: 0.055, sy: 0.018, sz: 0.012 });
    brim(k, '#24232b', 0.66);
    cap(k, '#24232b');
  },
  monk(k: Kit) {
    coat(k, '#6b4a33', 0.01, 0.6, 1.06);
    k.add(slice(0.32, 0.36, 1, 1.12), '#d9c39a');
    k.tube(POLE, '#d9c39a', at(0.09, 0.33, 0.27), at(0.1, 0.13, 0.26), 0.022);
    hood(k, '#5d4029');
  },
  /** at the stone circle: a white robe with its hood up, a wreath of oak leaves, a long beard and a staff */
  druid(k: Kit) {
    const [wool, dark, oak] = ['#f2eee2', '#dcd5c3', '#8a6a4a'];
    coat(k, wool, 0, NECK, 1.08);
    band(k, GOLDEN, 0.02, 0.05, 1.12);
    band(k, GOLDEN, 0.325, 0.36, 1.12);
    front(k, GOLDEN, 0.06, 0.33, 0.07, 1.12, -0.12);
    sleeves(k, dark, '#d9b48a');
    k.add(slice(0.47, 0.58, 2, 1.17), dark);
    hood(k, wool);
    onHead(k, () => {
      for (let i = 0; i < 11; i++) k.add(ROCK, i % 2 ? '#5f8a3c' : '#7da04a', { x: Math.sin((i / 11) * Math.PI * 2) * 0.262, y: 0.02 + (i % 3) * 0.012, z: Math.cos((i / 11) * Math.PI * 2) * 0.262, ry: i, sx: 0.12, sy: 0.075, sz: 0.09 });
    });
    front(k, '#eae6dd', 0.36, 0.645, 0.34, 1.15);
    front(k, '#eae6dd', 0.53, 0.65, 0.7, 1.13);
    staff(k, oak, 1.0);
    k.add(new THREE.TorusGeometry(0.075, 0.016, 5, 12, Math.PI * 1.6), oak, { x: -0.33, y: 1.07, z: 0.12, ry: 0.5 });
  },
  lumberjack(k: Kit) {
    // a checked shirt, braces, a beard, and an axe over the shoulder
    for (const y of [0.25, 0.35, 0.45]) k.add(slice(y, y + 0.03, 1, 1.02), '#4a1a19');
    for (let i = 0; i < 6; i++) front(k, '#4a1a19', 0.2, 0.56, 0.05, 1.018, (i / 6) * Math.PI * 2);
    for (const s of [-1, 1]) front(k, '#2f3238', 0.2, 0.56, 0.06, 1.05, s * 0.45);
    front(k, '#6b3f22', 0.57, 0.65, 1.2, 1.1);
    k.add(BLOB, '#6b3f22', { y: 0.57, z: 0.19, sx: 0.24, sy: 0.2, sz: 0.12 });
    cap(k, '#3a5f3f');
    k.add(slice(0.8, 0.86, 1, 1.42), '#4d7a52');
    k.tube(POLE, '#b9854f', at(-0.3, 0.32, 0.2), at(-0.2, 1.02, -0.14), 0.034);
    k.add(SLAB, '#aab2b8', { x: -0.205, y: 0.98, z: -0.17, rx: 0.4, sx: 0.035, sy: 0.12, sz: 0.2 });
  },
  mechanic(k: Kit) {
    // overalls with a zip, a cap, and a wrench in hand
    coat(k, '#33537a', 0.01, NECK, 1.06);
    front(k, '#c9ced3', 0.12, 0.54, 0.025, 1.08);
    band(k, '#23262d', 0.27, 0.305, 1.08);
    for (const s of [-1, 1]) front(k, '#d9632a', 0.43, 0.49, 0.2, 1.08, s * 0.5);
    sleeves(k, '#2c4869', '#d9b48a');
    cap(k, '#d9632a');
    peak(k, '#d9632a');
    k.tube(POLE, '#aab2b8', at(-0.31, 0.28, 0.2), at(-0.33, 0.6, 0.24), 0.035);
    for (const s of [-1, 1]) k.add(SLAB, '#aab2b8', { x: -0.33 + s * 0.03, y: 0.64, z: 0.245, rz: s * -0.3, sx: 0.025, sy: 0.1, sz: 0.03 });
  },
  farmer(k: Kit) {
    coat(k, '#3f5f8f', 0.08, 0.4);
    front(k, '#3f5f8f', 0.38, 0.52, 0.7);
    for (const s of [-1, 1]) front(k, '#35507a', 0.5, 0.57, 0.09, 1.07, s * 0.55);
    sunHat(k, '#8a3b2f', 0.8, '#dcb95f');
    staff(k, '#9a7550', 0.92);
    k.add(SLAB, '#7d858c', { x: -0.33, y: 0.93, z: 0.12, sx: 0.16, sy: 0.022, sz: 0.022 });
    for (const x of [-0.07, 0, 0.07]) k.tube(POLE, '#7d858c', at(-0.33 + x, 0.93, 0.12), at(-0.33 + x, 1.13, 0.15), 0.018);
  },
  picker(k: Kit) {
    front(k, '#7f9a5a', 0.1, 0.5, 1);
    sunHat(k, '#c8553d', 0.8, '#e3c878');
    basket(k, 0, 0.33, ['#d63a2f', '#e8a33a', '#d63a2f']);
  },
  baker(k: Kit) {
    front(k, '#f4f0e6', 0.12, 0.5, 1.15, 1.07);
    k.add(slice(0.3, 0.33, 1, 1.09), '#e2dccd');
    k.add(cyl(12), '#f8f5ee', { y: 0.86, z: -0.02, rx: -0.12, sx: 0.4, sy: 0.16, sz: 0.4 });
    k.add(BLOB, '#ffffff', { y: 1.06, z: -0.05, sx: 0.5, sy: 0.2, sz: 0.5 });
  },
  waiter(k: Kit) {
    front(k, '#26262c', 0.05, 0.36, 1.2);
    k.add(slice(0.35, 0.38, 1, 1.06), '#26262c');
    for (const s of [-1, 1]) k.add(CONE4, '#c0392b', { x: s * 0.0, y: 0.55, z: reach(0.55) + 0.02, rz: s * (Math.PI / 2), sx: 0.07, sy: 0.06, sz: 0.03 });
    // a tray, with two cups
    k.add(CYL12, '#c9ced2', { x: -0.34, y: 0.58, z: 0.14, sx: 0.32, sy: 0.02, sz: 0.32 });
    for (const [x, z] of [[-0.4, 0.12], [-0.28, 0.18]]) k.add(cyl(8, 0.62), '#ffffff', { x, y: 0.6, z, sx: 0.09, sy: 0.08, sz: 0.09 });
    k.add(CYL8, '#e4e4e4', { x: -0.29, y: 0.42, z: 0.12, sx: 0.07, sy: 0.16, sz: 0.07 });
  },
  ranger(k: Kit) {
    k.add(slice(0.2, 0.24, 1, 1.05), '#4a3626');
    front(k, '#d9b34a', 0.44, 0.49, 0.12, 1.05, 0.5);
    sunHat(k, '#4a3626', 0.78, '#9a7748');
    // binoculars round the neck
    for (const s of [-1, 1]) k.add(CYL8, '#26262c', { x: s * 0.045, y: 0.41, z: reach(0.42) + 0.02, rx: 0.5, sx: 0.075, sy: 0.12, sz: 0.075 });
  },
  hiker(k: Kit) {
    k.add(ROCK, '#e07b2e', { y: 0.44, z: -0.29, sx: 0.36, sy: 0.4, sz: 0.24 });
    k.add(CYL8, '#3f7f8a', { x: 0.18, y: 0.66, z: -0.27, rz: Math.PI / 2, sx: 0.12, sy: 0.36, sz: 0.12 });
    for (const s of [-1, 1]) front(k, '#a8541c', 0.3, 0.56, 0.09, 1.05, s * 0.6);
    staff(k, '#8a6a4a', 0.72);
  },
  astronomer(k: Kit) {
    coat(k, '#f3f2ee', 0.1, 0.57, 1.07, 0.28);
    for (const s of [-1, 1]) k.add(new THREE.TorusGeometry(0.048, 0.01, 4, 10), '#2b2e36', { x: s * 0.075, y: 0.745, z: reach(0.745) + 0.012 });
    k.add(SLAB, '#2b2e36', { y: 0.75, z: reach(0.745) + 0.02, sx: 0.05, sy: 0.012, sz: 0.012 });
    // a chart of the stars under the arm
    k.add(CYL12, '#dfe7f2', { x: 0.29, y: 0.38, z: -0.16, rx: Math.PI / 2 - 0.2, sx: 0.09, sy: 0.4, sz: 0.09 });
    k.add(CYL12, '#34567f', { x: 0.29, y: 0.4, z: 0.0, rx: Math.PI / 2 - 0.2, sx: 0.1, sy: 0.05, sz: 0.1 });
  },
  knight(k: Kit) {
    hood(k, '#8b939b');
    k.add(slice(0.8, 1, 4, 1.36).translate(0, -0.8, 0), '#b7c0c7', { y: 0.86, rx: -0.14, sy: 1.2 });
    k.add(CONE4, '#d4a73a', { y: 1.08, z: -0.03, sx: 0.05, sy: 0.1, sz: 0.05 });
    coat(k, '#8b939b', 0.04, 0.2);
    k.add(slice(0.31, 0.35, 1, 1.06), '#4a3024');
    for (const [w, h] of [[0.05, 0.17], [0.15, 0.05]]) k.add(SLAB, '#f2d36b', { y: 0.45, z: reach(0.45) + 0.012, rx: -0.2, sx: w, sy: h, sz: 0.012 });
    staff(k, '#7a5236', 1.3, 0.034);
    k.add(CONE4, '#c9d1d7', { x: -0.33, y: 1.3, z: 0.12, sx: 0.09, sy: 0.2, sz: 0.03 });
  },
  shepherd(k: Kit) {
    coat(k, '#7d6a4f', 0.1, 0.56, 1.06, 0.16);
    cap(k, '#5f5140');
    peak(k, '#5f5140');
    staff(k, '#8a6a4a', 1.05);
    k.add(new THREE.TorusGeometry(0.07, 0.015, 5, 10, Math.PI * 1.25), '#8a6a4a', { x: -0.26, y: 1.05, z: 0.12 });
  },
  rider(k: Kit) {
    front(k, '#26262c', 0.2, 0.56, 1.9, 1.03, Math.PI);
    cap(k, '#26262c');
    peak(k, '#26262c');
  },
  cyclist(k: Kit) {
    k.add(slice(0.32, 0.4, 1, 1.03), '#ffffff');
    cap(k, '#f2f2f0');
    for (const x of [-0.09, 0, 0.09]) k.add(SLAB, '#2b2e36', { x, y: 1.03 - Math.abs(x) * 0.3, z: -0.03, rx: -0.12, sx: 0.03, sy: 0.03, sz: 0.26 });
  },
  shopper(k: Kit) {
    front(k, '#efe6d2', 0.08, 0.44, 0.9);
    hood(k, '#c2566a');
    basket(k, -0.33, 0.1, ['#d9a25a', '#c98a45', '#6fa04a']);
  },

  // ------------------------------ Hollowbrook's airfield
  traveler(k: Kit) {
    // a belted coat, and a suitcase in the hand
    coat(k, '#b0905f', 0.06, 0.57, 1.06, 0.16);
    k.add(slice(0.31, 0.345, 1, 1.09), '#6b5236');
    sunHat(k, '#2b2622', 0.62, '#6b5138');
    k.add(SLAB, '#8a4f34', { x: -0.36, y: 0.17, z: 0.05, sx: 0.11, sy: 0.27, sz: 0.38 });
    for (const z of [-0.06, 0.16]) k.add(SLAB, '#e0bf82', { x: -0.36, y: 0.17, z, sx: 0.12, sy: 0.28, sz: 0.03 });
    k.tube(POLE, '#4a3024', at(-0.36, 0.325, -0.01), at(-0.36, 0.325, 0.11), 0.025);
  },
  pilot(k: Kit) {
    // leather all over, a silk scarf, and goggles pushed up
    coat(k, '#75492f', 0.2, 0.56, 1.06, 0.1);
    hood(k, '#5c3a27');
    scarf(k, '#f6f1e6', '#ddd5c4');
    front(k, '#2b2622', 0.835, 0.86, 1.5, 1.3);
    for (const s of [-1, 1])
      onBody(k, 0.845, s * 0.36, 1.32, () => {
        k.add(CYL12, '#c9ced2', { rx: Math.PI / 2, sx: 0.13, sy: 0.045, sz: 0.13 });
        k.add(CYL12, '#3f5f78', { rx: Math.PI / 2, sx: 0.1, sy: 0.055, sz: 0.1 });
      });
  },
  marshaller(k: Kit) {
    coat(k, '#ef7f22', 0.2, 0.56, 1.06, 0.05);
    for (const y of [0.29, 0.42]) k.add(slice(y, y + 0.035, 1, 1.085), '#f7f2c8');
    cap(k, '#ef7f22');
    // held up for the pilot to see
    for (const s of [-1, 1]) {
      k.tube(POLE, '#f3efe4', at(s * 0.31, 0.44, 0.12), at(s * 0.39, 0.82, 0.16), 0.035);
      k.add(CYL12, '#e23b2e', { x: s * 0.42, y: 0.92, z: 0.15, rx: Math.PI / 2, sx: 0.23, sy: 0.02, sz: 0.23 });
    }
  },
} satisfies Record<string, (k: Kit) => void>;

export type Outfit = keyof typeof drawn;
export const OUTFITS = Object.keys(drawn) as Outfit[];
/** these leave the head bare, so a bobble hat goes with them */
const BARE: Outfit[] = ['hiker'];
/** and these have no hair either */
const BALD: Outfit[] = ['bonze'];
export const isBald = (o?: Outfit) => !!o && BALD.includes(o);
export const hasHat = (o: Outfit) => !BARE.includes(o);
/** who has no shirt on: what they do wear is in the color it would have */
export const isShirtless = (o?: Outfit) => !!o && o in beachClothes;

/** simpler clothes are this much wider: with fewer sides they come closer to what's under them */
const ROUGH_GROW = 1.05;
/** its shape, in a simpler cut for those further off if it's `rough`; where to stop drawing it to leave out the smallest parts (farParts.ts), and whether any of it is in the wearer's own colors */
export function outfit(o: Outfit, rough = false) {
  const k = new Kit(rough ? rougher : undefined);
  drawn[o](k);
  const { geometry, userData } = k.build(new THREE.Material())!;
  if (rough) geometry.scale(ROUGH_GROW, 1, ROUGH_GROW);
  return { geometry, ends: userData.ends as Ends, own: ownColors(geometry) };
}
