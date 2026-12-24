/** Above the trees: stone huts, cairns, ibex on the rocks, and fences that hold the snow on the slope above the road. */
import * as THREE from 'three';
import { fromSwitchbacks, UPPER } from '../../game/emberLoop';
import { BOX, CYL8, Kit, pick, rng } from '../kit';
import { boulder } from '../rocks';
import { Houses } from '../lake/houses';
import { HUTS } from './land';
import type { EmberStage } from './stage';
import { chalet } from './village';

const STONES = ['#8d877c', '#9c958a', '#7d776d', '#a8a195'];

export function buildHeights(stage: EmberStage) {
  const { ground, dusk, terrain, low } = stage.o;
  const rand = rng(593);
  const by = (d: number, l: number) => {
    const p = stage.side(d, l);
    const q = stage.side(d, 0);
    return { x: p.x, y: ground(p.x, p.z), z: p.z, ry: Math.atan2(q.x - p.x, q.z - p.z) };
  };
  const h = new Houses();
  const k = new Kit();
  HUTS.forEach(([d, l], i) => {
    const p = by(d, l);
    h.push(p.x, p.y, p.z, p.ry + 0.2);
    chalet(h, rand, dusk, { wide: 8 + (i % 2) * 1.5, deep: 8, floors: 1 + (i % 2) });
    h.pop();
    // a bench by the door, a trough, and a flag
    k.push(p.x, p.y, p.z, p.ry + 0.2);
    k.add(BOX, '#7a5236', { x: 2, y: 0.42, z: 0.6, sx: 2, sy: 0.1, sz: 0.5 });
    for (const x of [1.2, 2.8]) k.add(BOX, '#7a5236', { x, y: -0.4, z: 0.6, sx: 0.12, sy: 0.85, sz: 0.4 });
    k.add(BOX, '#6b4a33', { x: -6.6, y: -0.3, z: 2, sx: 2.4, sy: 0.9, sz: 0.8 });
    k.add(BOX, '#6fb0c8', { x: -6.6, y: 0.55, z: 2, sx: 2.1, sy: 0.08, sz: 0.55 });
    k.add(CYL8, '#e9e2d2', { x: 6.2, y: -0.5, z: 2.5, sx: 0.11, sy: 6, sz: 0.11 });
    k.add(BOX, '#c8452e', { x: 6.9, y: 4.5, z: 2.5, sx: 1.3, sy: 0.8, sz: 0.04 });
    k.pop();
  });

  // cairns that mark the old path
  for (let d = 6500; d < 8500; d += 95 + rand() * 60) {
    const p = by(d, (rand() < 0.5 ? -1 : 1) * (8.5 + rand() * 5));
    if (terrain.nearest(p.x, p.z).dist < 7.5) continue;
    let y = p.y - 0.1;
    for (let s = 1.25; s > 0.3; s *= 0.78) {
      boulder(k, pick(rand, STONES), { x: p.x + (rand() - 0.5) * 0.12, y: y + s * 0.26, z: p.z + (rand() - 0.5) * 0.12, ry: rand() * 3, sx: s, sy: s * 0.62, sz: s * 0.9 });
      y += s * 0.45;
    }
  }

  // rows of snow fences up the slope to the left of the road
  const { ember } = stage.o;
  for (const [row, l] of [-52, -78, -104].entries())
    for (let d = 8180 + row * 26; d < 8860; d += 7.5) {
      if ((Math.floor((d - 8180) / 60) + row) % 3 === 2) continue;
      const [a, b] = [by(d, l), by(d + 6.5, l)];
      if (ember.isKept(a.x, a.z, 14)) continue;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 };
      k.push(mid.x, mid.y, mid.z, a.ry);
      for (const x of [-2.6, 0, 2.6]) k.add(BOX, '#6b5a4a', { x, y: -0.6, z: 0, rx: -0.25, sx: 0.2, sy: 3.5, sz: 0.2 });
      for (const y of [0.4, 1, 1.6, 2.2]) k.add(BOX, '#8a7660', { y, z: -0.25 * y, sx: 6.4, sy: 0.28, sz: 0.1 });
      k.pop();
    }
  const at = stage.side(HUTS[2][0], 0);
  stage.putHouses(h, at.x, at.z);
  stage.put(k.build(stage.closed));

  // ibex, about the upper switchbacks and by the snow
  const spots: { x: number; z: number }[] = [];
  for (let i = 0; i < (low ? 9 : 20); i++) {
    const [x, z] = fromSwitchbacks(UPPER, 20 + rand() * (UPPER.legM - 40), 24 + rand() * 170);
    spots.push({ x, z });
  }
  for (const [d, l] of [[6470, -15], [6476, -19], [6484, -16], [7990, -14], [7998, -18], [8006, -13], [8150, 15], [8158, 18]]) spots.push(by(d, l));
  const beast = ibex();
  const stands = spots.filter(({ x, z }) => terrain.nearest(x, z).dist > 9).map(({ x, z }) => {
    const s = 0.95 + rand() * 0.5;
    return new THREE.Matrix4().makeRotationY(rand() * 6.3).scale(new THREE.Vector3(s, s, s)).setPosition(x, ground(x, z), z);
  });
  stage.many(beast, stands);
}

/** facing +z, with horns that sweep back */
function ibex() {
  const k = new Kit();
  const [coat, dark, horn] = ['#8f745a', '#4f4036', '#5d5348'];
  k.add(BOX, coat, { y: 0.72, sx: 0.5, sy: 0.55, sz: 1.2 });
  k.add(BOX, '#d8cbb8', { y: 0.68, sx: 0.44, sy: 0.12, sz: 1 });
  for (const x of [-0.17, 0.17]) for (const z of [-0.45, 0.45]) k.add(BOX, dark, { x, y: -0.15, z, sx: 0.13, sy: 0.95, sz: 0.14 });
  k.add(BOX, coat, { y: 1.05, z: 0.6, rx: 0.5, sx: 0.28, sy: 0.6, sz: 0.32 });
  k.add(BOX, coat, { y: 1.5, z: 0.98, rx: 0.2, sx: 0.25, sy: 0.27, sz: 0.5 });
  k.add(BOX, dark, { y: 1.3, z: 1.12, sx: 0.08, sy: 0.22, sz: 0.1 });
  for (const x of [-0.09, 0.09]) {
    let [y, z, a] = [1.74, 0.86, -0.25];
    for (let i = 0; i < 5; i++) {
      const w = 0.12 - i * 0.017;
      k.add(BOX, horn, { x: x * (1 + i * 0.35), y, z, rx: a, sx: w, sy: 0.24, sz: w });
      [y, z, a] = [y + Math.cos(a) * 0.22, z + Math.sin(a) * 0.22, a - 0.4];
    }
  }
  k.add(BOX, dark, { y: 1.15, z: -0.66, sx: 0.12, sy: 0.18, sz: 0.1 });
  return k;
}
