/** Where the rice and the tea grow: flooded paddies with their farmers and a water buffalo, and a tea house among clipped rows. */
import * as THREE from 'three/webgpu';
import { cow } from '../animals';
import { drape } from '../cloth';
import type { Person } from '../folk';
import { BLOB, BOX, CONE4, CYL12, cyl, Kit, pick, rng, skip, SLAB } from '../kit';
import { gable } from '../roofs';
import { banner, cherry, DARK_WOOD, gardenPine, hall, paperLantern, stoneLantern } from './parts';
import { kits, yard, type JadeStage } from './stage';

const UMBRELLA = cyl(14, 0.03);

export function buildPaddies(stage: JadeStage) {
  const { dusk, low } = stage.o;
  const at = yard(stage, 'paddies');
  const rand = rng(1901);
  const people: Person[] = [];
  const set = kits(stage);
  const tufts: THREE.Matrix4[] = [];
  const [cols, rows] = [5, 3];
  const [w, d] = [(at.along * 2) / cols, (at.deep * 2) / rows];
  const spin = new THREE.Quaternion();
  set.in(at, at.ry, () => {
    const { k } = set;
    for (let c = 0; c < cols; c++)
      for (let r = 0; r < rows; r++) {
        const [x, z] = [-at.along + w * (c + 0.5), -at.deep + d * (r + 0.5)];
        // the farm has the corner at the back
        if (c === 0 && r === 0) continue;
        const grown = (c * 2 + r) % 3 === 0;
        k.add(BOX, grown ? '#5f8f5a' : dusk ? '#8a7f9c' : '#8fc0c6', { x, y: -0.4, z, sx: w - 1.1, sy: 0.52, sz: d - 1.1 });
        // the banks between
        for (const s of [-1, 1]) {
          k.add(BOX, '#7f9a4c', { x, y: -0.4, z: z + (s * (d - 0.5)) / 2, sx: w + 0.2, sy: 0.78, sz: 0.8 });
          k.add(BOX, '#7f9a4c', { x: x + (s * (w - 0.5)) / 2, y: -0.4, z, sx: 0.8, sy: 0.779, sz: d + 0.2 });
        }
        const step = grown ? 1.05 : 1.5;
        for (let a = -w / 2 + 1.4; a < w / 2 - 1.2; a += step * (low ? 2 : 1))
          for (let b = -d / 2 + 1.4; b < d / 2 - 1.2; b += step) {
            const p = at.at(x + a + (rand() - 0.5) * 0.25, z + b + (rand() - 0.5) * 0.2, 0.1);
            const s = (grown ? 1.35 : 0.75) * (0.85 + rand() * 0.3);
            tufts.push(new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), spin.setFromAxisAngle(UP, rand() * 6), new THREE.Vector3(s, s, s)));
          }
        if (!grown) for (let i = 0; i < 2; i++) people.push({ ...at.at(x + (rand() - 0.5) * w * 0.6, z + (rand() - 0.5) * d * 0.5, -0.08), ry: at.turn(rand() * 6.3), wears: 'ricer', shirt: pick(rand, ['#c9543f', '#4f7fae', '#e0a84a', '#7fa65a']) });
      }
    // the farm under its thatch
    k.push(-at.along + w * 0.5, 0, -at.deep + d * 0.5, 0.1);
    k.add(BOX, '#e6d3ae', { y: -0.3, sx: 13, sy: 3.4, sz: 7.4 });
    for (let i = 0; i <= 5; i++) for (const s of [-1, 1]) k.add(BOX, DARK_WOOD, { x: -6.5 + i * 2.6, y: -0.3, z: s * 3.72, sx: 0.24, sy: 3.5, sz: 0.2 });
    k.add(BOX, DARK_WOOD, { x: -1.3, y: 0, z: 3.72, sx: 1.9, sy: 2.3, sz: 0.1 });
    gable(k, { of: 'thatch', color: '#b99a62' }, { w: 13, d: 7.4, h: 5, y: 3, over: 0.9, eaves: 1.5, wall: '#e6d3ae' });
    k.pop();
    // ploughing with the buffalo
    k.push(at.along - w * 1.5, -0.12, 0, -1.1);
    cow(k, { s: 1.05, coat: '#4c4744', dark: '#3a3533', horns: true }, rand);
    for (const s of [-1, 1]) k.tube(cyl(5), '#8a6a4a', new THREE.Vector3(s * 0.42, 1.1, 0.5), new THREE.Vector3(s * 0.12, 0.5, -2.7), 0.08);
    k.tube(cyl(5), '#8a6a4a', new THREE.Vector3(0, 0.1, -2.6), new THREE.Vector3(0, 1, -3.4), 0.1);
    k.pop();
    const [cos, sin] = [Math.cos(-1.1), Math.sin(-1.1)];
    people.push({ ...at.at(at.along - w * 1.5 - 4 * sin, -4 * cos, -0.08), ry: at.turn(-1.1), wears: 'ricer', shirt: '#8a5f42' });
    // something to keep the birds away
    k.push(w * 0.2, 0, at.deep - d * 0.55, 0.2);
    k.add(cyl(5), DARK_WOOD, { y: -0.4, sx: 0.12, sy: 2.6, sz: 0.12 });
    k.add(SLAB, DARK_WOOD, { y: 1.5, sx: 2, sy: 0.1, sz: 0.1 });
    k.add(BOX, '#c9543f', { y: 0.75, sx: 0.75, sy: 0.95, sz: 0.3 });
    for (const s of [-1, 1]) k.add(SLAB, '#c9543f', { x: s * 0.65, y: 1.48, sx: 0.7, sy: 0.32, sz: 0.24 });
    k.add(BLOB, '#e6c876', { y: 1.98, sx: 0.46, sy: 0.5, sz: 0.46 });
    k.add(new THREE.ConeGeometry(0.5, 1, 12), '#dcbf78', { y: 2.3, sx: 1.1, sy: 0.34, sz: 1.1 });
    k.pop();
  });
  set.done();
  // a length at a time, so that those out of view can be left out
  const PIECE = 800;
  for (let i = 0; i < tufts.length; i += PIECE) {
    const k = new Kit();
    for (let j = 0; j < 3; j++) k.add(CONE4, ['#86bd4c', '#74ad44', '#98cb5c'][j], { x: Math.cos(j * 2.1) * 0.1, z: Math.sin(j * 2.1) * 0.1, rx: Math.sin(j * 2.1) * 0.28, rz: -Math.cos(j * 2.1) * 0.28, ry: j, sx: 0.09, sy: 0.62, sz: 0.09 });
    stage.many(k, tufts.slice(i, i + PIECE), { casts: false });
  }
  stage.people(people, 1902);
}
const UP = new THREE.Vector3(0, 1, 0);

export function buildTeaHouse(stage: JadeStage) {
  const { dusk } = stage.o;
  const at = yard(stage, 'tea');
  const rand = rng(1911);
  const people: Person[] = [];
  const set = kits(stage);
  set.in(at.at(-12, -4), at.ry, () => hall(set.k, set.g, { w: 17, d: 8, h: 3.3, base: 0.6, bays: 5, screens: 'all', wood: DARK_WOOD, dusk }));
  set.in(at, at.ry, () => {
    const { k, g } = set;
    // benches in red cloth under paper umbrellas
    for (const [x, z, color] of [[-21, 9, '#c8382c'], [-13, 11, '#3f6b8a'], [-5, 9, '#c8382c']] as const) {
      k.add(BOX, DARK_WOOD, { x, y: -0.2, z, sx: 2.6, sy: 0.62, sz: 1 });
      drape(k, '#c8382c', 2.8, 0.26, 1.15, { x, y: 0.35, z });
      k.add(cyl(6), DARK_WOOD, { x: x + 1.7, y: -0.3, z: z - 0.5, sx: 0.1, sy: 3.2, sz: 0.1 });
      k.add(UMBRELLA, color, { x: x + 1.7, y: 2.6, z: z - 0.5, sx: 3.7, sy: 0.75, sz: 3.7 });
      k.add(CYL12, '#f3ecdc', { x: x + 1.7, y: 2.72, z: z - 0.5, sx: 3.02, sy: 0.05, sz: 3.02 });
      k.add(BLOB, '#3f7f6d', { x: x + 0.1, y: 0.62, z, sx: 0.3, sy: 0.26, sz: 0.26 });
      // and who serves the tea, under each of them
      people.push({ ...at.at(x + 0.95, z - 1.15), ry: at.turn(0.1), does: 'cheer', wears: 'kimono', shirt: '#8a2f5a' });
      for (const e of [-0.85, 0.85]) people.push({ ...at.at(x + e, z, 0.5), ry: at.turn(e * 0.3), pose: 'sit', wears: rand() < 0.6 ? 'kimono' : undefined });
    }
    for (const x of [-26, 0]) stoneLantern(k, g, dusk, { x, z: 14, size: 1.3 });
    for (let i = 0; i < 4; i++) paperLantern(k, g, dusk, -18 + i * 4, 3.6, 1.7, 0.9, dusk ? '#ffc35e' : '#f1e3c2');
    k.push(3, 0, 15);
    banner(k, 4.6, '#3f7f4c');
    k.pop();
    // tea clipped into long round rows, and those who pick it
    for (let r = 0; r < 7; r++) {
      const z = -at.deep + 3 + r * 5.6;
      for (let i = 0; i < 10; i++) k.grow('tea', 9.3 + i * 2.5, -0.1, z, 1.1, { color: r % 2 ? '#4f8f40' : '#579a45', second: '#7cc052', ry: (i % 2 ? 1 : -1) * (Math.PI / 2) });
      skip(rand, 56);
      if (r < 6 && r % 2 === 0) people.push({ ...at.at(12 + rand() * 18, z + 2.8), ry: at.turn(rand() < 0.5 ? 0 : Math.PI), wears: 'ricer', shirt: pick(rand, ['#c9543f', '#4f7fae', '#d98ab0']) });
    }
    cherry(k, rand, -29, 0, 6, 6.6);
    gardenPine(k, rand, 5, 0, 2, 5.4);
    cherry(k, rand, -30, 0, -14, 7);
  });
  set.done();
  people.push({ ...at.at(-9.5, 8.6), ry: at.turn(Math.PI), wears: 'waiter' });
  people.push({ ...at.at(-1.5, 12.5), ry: at.turn(0), does: 'cheer', wears: 'kimono' });
  stage.people(people, 1912);
}
