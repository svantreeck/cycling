/** Jadewater's river on its way down the mountain (stream.ts): clear in its pools, white where it falls from one to the next, over boulders. */
import { deepBy, waterMaterial, waterSurface } from '../water';
import { FoamMap } from '../foam';
import { Kit, pick, rng } from '../kit';
import { boulder } from '../rocks';
import type { Steps } from '../steps';
import type { JadeStage } from './stage';

/** the surface goes this far past its edge, into the bank (m) */
const UNDER_BANK_M = 2.5;
/** how fast it runs (m/s) */
const SPEED = 3.2;
/** it's white wherever it's steeper than this, and from there on for so far into the pool (m) */
const WHITE_FROM = 0.1;
const CHURNS_M = 13;
/** its stones are in one shape for so many of its points, some 100 m: those out of sight aren't drawn, and those far off are simpler (farParts.ts) */
const STONES_PER = 16;
const STONES = ['#8f8a80', '#a39d90', '#7d786f'];

export function* buildTorrent(stage: JadeStage): Steps {
  const { jade, ground, dusk, low, reflections } = stage.o;
  const { points, lengthM } = jade.stream;
  const widest = Math.max(...points.map((p) => p.half)) + UNDER_BANK_M;
  const foam = new FoamMap(lengthM, widest);
  stage.keep(foam.map);

  const [pos, flow, idx]: number[][] = [[], [], []];
  points.forEach((p, i) => {
    const out = 1 + UNDER_BANK_M / p.half;
    const across = [-out, -0.8, 0, 0.8, out];
    for (const u of across) {
      // a touch above the water it runs into
      pos.push(p.x - p.dz * u * p.half, p.y + 0.04, p.z + p.dx * u * p.half);
      flow.push(p.s, u * p.half, p.dx, p.dz);
    }
    if (!i) return;
    for (let j = 0; j < across.length - 1; j++) {
      const a = i * across.length + j;
      idx.push(a - across.length, a - across.length + 1, a, a - across.length + 1, a + 1, a);
    }
  });
  const mat = waterMaterial({ speed: SPEED, dusk, clock: stage.clock, color: dusk ? '#4f7480' : '#4a9d9c', reflections, open: false, foam });
  stage.group.add(waterSurface({ pos, flow, idx, deep: (x, z) => deepBy(jade.stream.water(x, z)?.edge ?? 0) }, mat, !low));

  const rand = rng(1733);
  let k = new Kit();
  const stone = (i: number, l: number, size: number) => {
    const p = points[i];
    const [x, z] = [p.x - p.dz * l, p.z + p.dx * l];
    const inWater = Math.abs(l) < p.half;
    boulder(k, pick(rand, STONES), { x, y: (inWater ? p.y - size * 0.1 : ground(x, z)) + size * 0.1, z, ry: rand() * 6, rx: (rand() - 0.5) * 0.5, sx: size * 1.2, sy: size * 0.85, sz: size }, inWater ? 0 : 0.3);
    if (inWater) foam.stone(p.s, l, size * 0.6, size * 4);
  };
  for (const [i, p] of points.entries()) {
    yield;
    if (i && i % STONES_PER === 0) {
      stage.put(k.build(stage.closed));
      k = new Kit();
    }
    const white = Math.min(1, Math.max(0, (p.steep - WHITE_FROM) / 0.16));
    if (white > 0) {
      for (let n = 0; n < 14; n++) foam.streak(p.s - 4 + rand() * 4, (rand() - 0.5) * 2 * (p.half + 0.6), 9 + rand() * 7, 0.7 + rand() * 1.1, (0.8 + rand() * 0.2) * white);
      // and where it goes level again it churns
      if ((points[i + 1]?.steep ?? 0) < WHITE_FROM) for (let n = 0; n < 24; n++) foam.streak(p.s - 3 + rand() * 4, (rand() - 0.5) * 2 * p.half, CHURNS_M * (0.5 + rand()), 0.6 + rand(), 0.55 + rand() * 0.35);
      if (rand() < (low ? 0.25 : 0.5)) stone(i, (rand() - 0.5) * 1.6 * p.half, 1 + rand() * 1.6);
    }
    for (const side of [-1, 1]) if (rand() < (white ? 0.8 : 0.3) * (low ? 0.25 : 1)) stone(i, side * (p.half + (rand() - 0.25) * 2.6), 0.8 + rand() ** 2 * 2.6);
  }
  stage.put(k.build(stage.closed));
}
