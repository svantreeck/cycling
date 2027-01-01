/** Jadewater's river from where it gets to the valley (before that, see torrent.ts), its ponds and moat, the red bridge that takes the road over, and the lotus on it. */
import * as THREE from 'three/webgpu';
import { Kit, rng } from '../kit';
import type { RoadBridges } from '../roadBridges';
import type { Steps } from '../steps';
import { deepBy, waterMaterial, waterSurface } from '../water';
import type { JadeStage } from './stage';

/** the surface is drawn in squares this wide, and this far past its edge, into the bank (m) */
const CELL_M = 6;
const UNDER_BANK_M = 5;

export function* buildWater(stage: JadeStage, bridges: RoadBridges): Steps {
  const { jade, terrain, dusk, low, reflections } = stage.o;
  const [pos, idx]: number[][] = [[], []];
  const corners = new Map<string, number>();
  const corner = (i: number, j: number) => {
    const key = `${i},${j}`;
    let n = corners.get(key);
    if (n === undefined) {
      const [x, z] = [i * CELL_M, j * CELL_M];
      n = pos.length / 3;
      corners.set(key, n);
      pos.push(x, jade.level, z);
    }
    return n;
  };
  const wet = (i: number, j: number) => (jade.inValley((i + 0.5) * CELL_M, (j + 0.5) * CELL_M)?.edge ?? Infinity) < UNDER_BANK_M;
  const reach = Math.max(...jade.pools.map((p) => p.r)) + 40;
  const [xs, zs] = [jade.course.map((p) => p.x), jade.course.map((p) => p.z)];
  for (let i = Math.floor((Math.min(...xs) - reach) / CELL_M); i * CELL_M < Math.max(...xs) + reach; i++) {
    yield;
    for (let j = Math.floor((Math.min(...zs) - reach) / CELL_M); j * CELL_M < Math.max(...zs) + reach; j++) {
      if (!wet(i, j)) continue;
      const [a, b, c, d] = [corner(i, j), corner(i + 1, j), corner(i, j + 1), corner(i + 1, j + 1)];
      idx.push(a, c, b, b, c, d);
    }
  }
  yield;
  const mat = waterMaterial({ dusk, clock: stage.clock, color: dusk ? '#4f7480' : '#4a9d9c', reflections });
  stage.group.add(waterSurface({ pos, idx, deep: (x, z) => deepBy(jade.inValley(x, z)?.edge ?? 0) }, mat, !low));

  const p = jade.beside(jade.bridgeD, 0);
  const span = terrain.bridges.find(([a, b]) => a < jade.bridgeD && b > jade.bridgeD) ?? [jade.bridgeD - 20, jade.bridgeD + 20];
  stage.put(bridges.build({ span: [span[0], span[1]], over: jade.bridgeD, kind: 'red', waterY: jade.level, flow: jade.bridgeFlow }), { within: { ...p, m: 1600 } });

  // lotus in the shallows, in beds, a few of them in flower
  const rand = rng(911);
  const [pads, flowers]: THREE.Matrix4[][] = [[], []];
  const [q, up] = [new THREE.Quaternion(), new THREE.Vector3(0, 1, 0)];
  const beds = jade.pools.flatMap((pond) => Array.from({ length: Math.round(pond.r * (low ? 0.19 : 0.4)) }, () => pond));
  for (const pond of beds) {
    const [a, r] = [rand() * Math.PI * 2, pond.r * (0.45 + rand() * 0.5)];
    for (let n = 0; n < 16; n++) {
      const [x, z] = [pond.x + Math.cos(a) * r + (rand() - 0.5) * 15, pond.z + Math.sin(a) * r + (rand() - 0.5) * 15];
      const edge = jade.water(x, z)?.edge ?? 0;
      // none in the way of the boats, which keep to the middle
      if (edge > -1.5 || edge < -30) continue;
      const s = 0.8 + rand() * 0.9;
      const at = new THREE.Vector3(x, jade.level + 0.05 + rand() * 0.03, z);
      pads.push(new THREE.Matrix4().compose(at, q.setFromAxisAngle(up, rand() * 6.3), new THREE.Vector3(s, 1, s)));
      if (rand() < 0.2) flowers.push(new THREE.Matrix4().compose(at.clone(), q.clone(), new THREE.Vector3(1, 1, 1)));
    }
  }
  const pad = new Kit();
  pad.add(new THREE.CylinderGeometry(0.5, 0.46, 0.04, 9, 1, false, 0.3, Math.PI * 2 - 0.35), '#4f9a55');
  stage.many(pad, pads, { casts: false, mat: stage.solid });
  const flower = new Kit();
  for (const [n, out, tilt, color] of [[7, 0.2, 0.9, '#f3a5c4'], [5, 0.1, 0.4, '#fbd3e1']] as const)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + out;
      flower.push(Math.sin(a) * out, 0.12, Math.cos(a) * out, a, tilt);
      flower.add(PETAL, color);
      flower.pop();
    }
  flower.add(PETAL, '#f0cc55', { y: 0.12, sx: 0.8, sy: 0.4, sz: 0.8 });
  stage.many(flower, flowers, { casts: false, mat: stage.solid });
}
const PETAL = new THREE.OctahedronGeometry(0.5, 0).scale(0.28, 0.5, 0.12).translate(0, 0.22, 0);
