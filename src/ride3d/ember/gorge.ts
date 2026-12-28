/** The gorge on the way up: a stone bridge high over a stream, with a waterfall at the head of it. */
import * as THREE from 'three/webgpu';
import { BLOB, Kit, pick, rng } from '../kit';
import { boulder } from '../rocks';
import type { RoadBridges } from '../roadBridges';
import { sliding } from '../shaders';
import { Sweep } from '../sweep';
import { shared } from '../tsl';
import { waterMaterial, waterSurface } from '../water';
import { FALL_HIGH_M, FALL_UP_M, STREAM_HALF_M } from './land';
import type { EmberStage } from './stage';

/** the stream is drawn this far down from the road and up from it (m) */
const FROM_M = -190;
const TO_M = 215;
/** the water is this deep (m) */
const DEEP_M = 0.7;
const FALLING = 0.55;
const ROCKS = ['#8b857b', '#79736a', '#989186', '#6b665e'];

/** Returns what keeps the waterfall moving. */
export function buildGorge(stage: EmberStage, bridges: RoadBridges): (time: number) => void {
  const { ember, terrain, ground, dusk, low } = stage.o;
  const rand = rng(541);
  stage.group.add(bridges.build({ span: terrain.bridges[0], over: ember.gorgeD, kind: 'stone', waterY: ember.streamBed(0) + 3 }));

  /** a spot on the stream: `up` from the road, and `across` from the middle of it */
  const at = (up: number, across: number, y: number) => {
    const { x, z } = ember.fromGorge(ember.streamBend(up) + across, up);
    return new THREE.Vector3(x, y, z);
  };
  const water = waterMaterial({ speed: 2.6, dusk, clock: stage.clock, open: false });
  for (const [a, b] of [[FROM_M, FALL_UP_M - 1.5], [FALL_UP_M + 0.6, TO_M]]) {
    const [pos, flow, idx]: number[][] = [[], [], []];
    const n = Math.round((b - a) / 4);
    for (let i = 0; i <= n; i++) {
      const up = a + ((b - a) * i) / n;
      const down = at(up - 1, 0, 0).sub(at(up + 1, 0, 0)).normalize();
      for (const u of [-1.25, -0.45, 0.45, 1.25]) {
        const p = at(up, u * STREAM_HALF_M, ember.streamBed(up) + DEEP_M);
        pos.push(p.x, p.y, p.z);
        // `at` counts across to its left
        flow.push(-up, -u * STREAM_HALF_M, down.x, down.z);
      }
      if (!i) continue;
      for (let j = 0; j < 3; j++) {
        const q = i * 4 + j;
        idx.push(q - 4, q - 3, q, q - 3, q + 1, q);
      }
    }
    stage.group.add(waterSurface({ pos, flow, idx, deep: (x, z) => ember.streamBed(ember.atGorge(x, z).up) + DEEP_M - ground(x, z) }, water, !low));
  }

  // the fall, in strips that stand out by turns, and its rock face
  const top = ember.streamBed(FALL_UP_M + 0.6) + DEEP_M;
  const foot = top - FALL_HIGH_M - 0.6;
  const colors = dusk ? ['#e8cfe0', '#c9a9cf', '#f3dfe6'] : ['#ffffff', '#d8eef6', '#eef9fc'];
  const fall = new Sweep({ at: () => ({ x: 0, y: 0, z: 0, dx: 1, dz: 0 }) });
  const STRIPS = 11;
  const front = (i: number) => {
    const out = 0.3 + ((i * 7) % 5) * 0.16;
    return [[0.8, top], [-0.5 - out * 0.4, top - 0.9], [-1.1 - out, top - FALL_HIGH_M * 0.45], [-1.6 - out, foot]];
  };
  for (let i = 0; i < STRIPS; i++) {
    const [l0, l1] = [i, i + 1].map((k) => (k / STRIPS - 0.5) * 2 * (STREAM_HALF_M + 0.5));
    const f = front(i);
    for (let j = 0; j + 1 < f.length; j++) {
      const [[a, ya], [b, yb]] = [f[j], f[j + 1]];
      fall.face(at(FALL_UP_M + a, l0, ya), at(FALL_UP_M + a, l1, ya), at(FALL_UP_M + b, l0, yb), at(FALL_UP_M + b, l1, yb), pick(rand, colors));
    }
  }
  const streaks = stage.picture(32, 128, (g) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 32, 128);
    for (let i = 0; i < 60; i++) {
      g.fillStyle = pick(rand, ['#9cc9de', '#c3e0ec', '#ffffff', '#7fb4cf']);
      const [x, y, h] = [Math.floor(rand() * 16) * 2, Math.floor(rand() * 128), 10 + Math.floor(rand() * 40)];
      for (const wrap of [0, 128]) g.fillRect(x, y - wrap, 2, h);
    }
  });
  streaks.wrapS = streaks.wrapT = THREE.RepeatWrapping;
  const fallen = shared(new THREE.Vector2());
  const curtain = fall.build(sliding(new THREE.MeshLambertMaterial({ vertexColors: true, map: streaks, flatShading: true, side: THREE.DoubleSide, emissive: dusk ? '#40304a' : '#3a5460' }), fallen))!;
  const v = curtain.geometry.getAttribute('position');
  const uv = Array.from({ length: v.count }, (_, i) => [ember.atGorge(v.getX(i), v.getZ(i)).along / 6, (v.getY(i) - top) / 16]);
  curtain.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2));
  stage.put(curtain, { casts: false });

  const k = new Kit();
  const rock = (p: THREE.Vector3, s: number, tall = 1) => boulder(k, pick(rand, ROCKS), { x: p.x, y: p.y, z: p.z, rx: rand() * 3, ry: rand() * 3, sx: s, sy: s * tall, sz: s });
  // the cliff the water comes over
  for (let i = 0; i < 90; i++) {
    const side = rand() < 0.5 ? -1 : 1;
    const down = rand();
    const p = at(FALL_UP_M + 1.5 - down * 2 + rand() * 2, side * (STREAM_HALF_M + 1.2 + rand() * (4 + (1 - down) * 14)), foot + FALL_HIGH_M * (1 - down));
    rock(p, 2.4 + rand() * 2.6, 1.3);
  }
  for (let i = 0; i < 26; i++) rock(at(FALL_UP_M + 2.5 + rand() * 2, (rand() - 0.5) * 8, foot + rand() * (FALL_HIGH_M - 3)), 3 + rand() * 1.5, 1.2);
  // along the stream, and on the gorge's sides
  for (let i = 0; i < 230; i++) {
    const up = -150 + rand() * 330;
    const out = STREAM_HALF_M + rand() ** 1.6 * 22;
    const p = at(up, (rand() < 0.5 ? -1 : 1) * out, 0);
    if (terrain.nearest(p.x, p.z).dist < 9) continue;
    const s = 0.7 + rand() ** 2 * 2.6;
    p.y = ground(p.x, p.z) + s * 0.1;
    rock(p, s);
  }
  // foam where it lands
  for (let i = 0; i < 26; i++) {
    const p = at(FALL_UP_M - 2.5 - rand() * 5, (rand() - 0.5) * 7, ember.streamBed(FALL_UP_M - 4) + DEEP_M - 0.1);
    const s = 0.8 + rand() * 1.6;
    k.add(BLOB, pick(rand, colors), { x: p.x, y: p.y, z: p.z, sx: s, sy: s * 0.7, sz: s });
  }
  stage.put(k.build(stage.closed));

  return (time) => {
    fallen.value.y = (time * FALLING) % 1;
  };
}
