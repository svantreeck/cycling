/** The gorge on the way up: a stone bridge high over a stream, with a waterfall at the head of it. */
import * as THREE from 'three/webgpu';
import { Kit, pick, rng } from '../kit';
import { boulder } from '../rocks';
import type { RoadBridges } from '../roadBridges';
import { waterMaterial, waterSurface } from '../water';
import { waterfall } from '../waterfall';
import { FALL_HIGH_M, FALL_UP_M, STREAM_HALF_M, STREAM_SLOPE } from './land';
import type { EmberStage } from './stage';

/** the stream is drawn this far down from the road and up from it (m) */
const FROM_M = -190;
const TO_M = 215;
/** the water is this deep (m) */
const DEEP_M = 0.7;
/** the fall's front, from the lip: how far out, and how far down of the whole drop */
const FRONT = [[-0.8, 0], [0.5, 0.012], [1.1, 0.05], [1.7, 0.2], [2.3, 0.55], [2.8, 1.01]] as const;
const ROCKS = ['#8b857b', '#79736a', '#989186', '#6b665e'];

export function buildGorge(stage: EmberStage, bridges: RoadBridges) {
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

  const top = ember.streamBed(FALL_UP_M + 0.6) + DEEP_M;
  const foot = ember.streamBed(FALL_UP_M - 2) + DEEP_M;
  const fall = waterfall({
    at: (along, out, y) => at(FALL_UP_M - out, -along, y),
    half: STREAM_HALF_M + 1.4,
    top,
    foot,
    front: FRONT,
    foam: [12, 0.8],
    slope: STREAM_SLOPE,
    mist: { size: 2.6, n: low ? 12 : 26 },
    clock: stage.clock,
    dusk,
    low,
  });
  stage.group.add(...fall);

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
  stage.put(k.build(stage.closed));
}
