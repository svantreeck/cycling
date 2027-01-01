/** Above the trees: stone huts, cairns, ibex on the rocks, and fences that hold the snow on the slope above the road. */
import * as THREE from 'three/webgpu';
import { fromSwitchbacks, UPPER } from '../../game/emberLoop';
import { ibex, type Beast } from '../animals';
import { drape } from '../cloth';
import { BOX, CYL8, Kit, pick, rng } from '../kit';
import { boulder } from '../rocks';
import { Houses } from '../lake/houses';
import { HUTS } from './land';
import type { EmberStage } from './stage';
import { chalet, doorX, type Chalet } from './village';
import type { Door } from '../pathPlan';
import { routeAt, type Route } from '../../game/routes';

const STONES = ['#8d877c', '#9c958a', '#7d776d', '#a8a195'];

const hut = (i: number): Chalet => ({ wide: 8 + (i % 2) * 1.5, deep: 8, floors: 1 + (i % 2) });
/** they're turned this much from facing the road */
const TURN = 0.2;

/** just outside each hut's door, for the paths */
export const hutDoors = (route: Route): (Door & { d: number })[] =>
  HUTS.map(([d, l], i) => {
    const p = routeAt(route, d);
    const ry = Math.atan2(p.dz * l, -p.dx * l) + TURN;
    const [c, s] = [Math.cos(ry), Math.sin(ry)];
    const [x, z] = [doorX(hut(i).wide), 1.1];
    return { d, x: p.x - p.dz * l + x * c + z * s, z: p.z + p.dx * l - x * s + z * c, dx: s, dz: c, paving: 'flags' };
  });

/** A trough of planks on two stones, and the post its water comes out of. */
function trough(k: Kit) {
  const [WOOD, DARK] = ['#7d5a3e', '#5d4331'];
  for (const x of [-0.75, 0.75]) k.add(BOX, STONES[2], { x, y: -0.5, sx: 0.36, sy: 0.76, sz: 0.66 });
  k.add(BOX, DARK, { y: 0.24, sx: 2.3, sy: 0.12, sz: 0.7 });
  k.add(BOX, '#6fb0c8', { y: 0.36, sx: 2.2, sy: 0.26, sz: 0.6 });
  for (const s of [-1, 1]) {
    k.add(BOX, WOOD, { y: 0.24, z: s * 0.35, sx: 2.5, sy: 0.5, sz: 0.1 });
    k.add(BOX, WOOD, { x: s * 1.12, y: 0.24, sx: 0.1, sy: 0.5, sz: 0.6 });
  }
  k.add(BOX, DARK, { x: -1.4, y: -0.5, sx: 0.2, sy: 1.8, sz: 0.2 });
  k.add(BOX, '#8f98a1', { x: -1.08, y: 1, sx: 0.5, sy: 0.07, sz: 0.07 });
}

export function buildHeights(stage: EmberStage) {
  const { ground, dusk, terrain, low, snowy } = stage.o;
  const rand = rng(593);
  const by = (d: number, l: number) => {
    const p = stage.side(d, l);
    const q = stage.side(d, 0);
    return { x: p.x, y: ground(p.x, p.z), z: p.z, ry: Math.atan2(q.x - p.x, q.z - p.z) };
  };
  const k = new Kit();
  k.snowy = (_x, y) => snowy(y);
  HUTS.forEach(([d, l], i) => {
    const p = by(d, l);
    // far apart, so each is put there on its own: its door and windows are only drawn from near by
    const h = new Houses();
    h.push(p.x, p.y, p.z, p.ry + TURN);
    chalet(h, rand, dusk, hut(i));
    h.pop();
    stage.putHouses(h, p.x, p.z);
    // a bench by the door, a trough, and a flag: the huts are on slopes, so each stands on its own bit of ground
    const [c, sin] = [Math.cos(p.ry + TURN), Math.sin(p.ry + TURN)];
    const stand = (x: number, z: number) => {
      const [gx, gz] = [p.x + x * c + z * sin, p.z - x * sin + z * c];
      k.push(gx, ground(gx, gz), gz, p.ry + TURN);
    };
    stand(2, 0.6);
    k.add(BOX, '#7a5236', { y: 0.42, sx: 2, sy: 0.1, sz: 0.5 });
    for (const x of [-0.8, 0.8]) k.add(BOX, '#7a5236', { x, y: -0.4, sx: 0.12, sy: 0.85, sz: 0.4 });
    k.pop();
    stand(-6.6, 2);
    trough(k);
    k.pop();
    stand(6.2, 2.5);
    k.add(CYL8, '#e9e2d2', { y: -0.5, sx: 0.11, sy: 6, sz: 0.11 });
    drape(k, '#c8452e', 1.3, 0.8, 0.04, { x: 0.7, y: 4.9 });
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
  stage.put(k.build(stage.closed));

  // ibex, about the upper switchbacks and by the snow
  const spots: { x: number; z: number }[] = [];
  for (let i = 0; i < (low ? 9 : 20); i++) {
    const [x, z] = stage.o.ember.place(...fromSwitchbacks(UPPER, 20 + rand() * (UPPER.legM - 40), 24 + rand() * 170));
    spots.push({ x, z });
  }
  for (const [d, l] of [[6470, -15], [6476, -19], [6484, -16], [7990, -14], [7998, -18], [8006, -13], [8150, 15], [8158, 18]]) spots.push(by(d, l));
  // billies, nannies and their kids, looking about or grazing; every third is up on a rock
  const rocks = new Kit();
  rocks.snowy = (_x, y) => snowy(y);
  const herd = HERD.map(() => [] as THREE.Matrix4[]);
  spots.filter(({ x, z }) => terrain.nearest(x, z).dist > 9).forEach(({ x, z }, i) => {
    const s = 1.1 + rand() * 0.3;
    let y = ground(x, z);
    // the kids and the grazing stay down on the grass
    const up = i % 3 === 0;
    const kind = up ? (i % 2 ? 2 : 0) : i % HERD.length;
    if (up) {
      const high = 1.3 + rand() * 0.9;
      boulder(rocks, pick(rand, STONES), { x, y: y + high * 0.2, z, ry: rand() * 6, sx: 2.9 + rand(), sy: high, sz: 2.5 + rand() }, 0.15);
      y += high * 0.62;
    }
    herd[kind].push(new THREE.Matrix4().makeRotationY(rand() * 6.3).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z));
  });
  stage.put(rocks.build(stage.closed));
  HERD.forEach((beast, i) => {
    const one = new Kit();
    ibex(one, beast, rng(40 + i));
    stage.many(one, herd[i]);
  });
}

const HERD: Beast[] = [
  { s: 1, coat: '#8f745a', horns: true },
  { s: 1, coat: '#7f664e', horns: true, graze: true },
  { s: 0.86, coat: '#a48768' },
  { s: 0.86, coat: '#a48768', graze: true },
  { s: 0.55, coat: '#b0936f' },
];
