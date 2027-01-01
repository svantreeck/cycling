/** The lake's water, the river above it, and the falls between the two with the road's bridge over the top. */
import * as THREE from 'three/webgpu';
import { routeAt } from '../../game/routes';
import { Kit, pick, rng } from '../kit';
import { boulder } from '../rocks';
import type { RoadBridges } from '../roadBridges';
import type { Steps } from '../steps';
import { deepBy, lakeSurface, waterMaterial, waterSurface } from '../water';
import { waterfall } from '../waterfall';
import { FALLS_HALF_M } from './land';
import type { Stage } from '../stage';

/** the lake's water is drawn in rings, so far out from its edge: the first under the bank, then in over its shallows (m) */
const RINGS_M = [6, 0, -2.5, -6, -11, -18];
/** the falls' front, from the lip: how far right of the road, and how far down of the whole drop */
export const FRONT = [
  [10.5, 0],
  [12.2, 0.012],
  [13.1, 0.06],
  [13.8, 0.18],
  [14.9, 0.5],
  [15.8, 0.8],
  [16.4, 1.01],
] as const;
/** cliffs go on down under the water, this much deeper than other shores (m) */
const SHEER_M = 2.5;
const ROCKS = ['#8b8377', '#7b746a', '#9a9184', '#6d675f'];

export function* buildWater(stage: Stage, bridges: RoadBridges): Steps {
  const { lake, route, terrain, ground, dusk, low, reflections } = stage.o;
  const { clock } = stage;
  const still = waterMaterial({ dusk, clock, color: dusk ? undefined : '#2c93b4', reflections });
  const shore = lake.shoreline;
  const n = shore.length;
  const flat = (points: number[][]) => points.map(([x, z]) => new THREE.Vector2(x, z));
  const round = THREE.ShapeUtils.isClockWise(flat(shore)) ? -1 : 1;
  const rings = RINGS_M.map((out) =>
    shore.map(([x, z], i) => {
      const [[ax, az], [bx, bz]] = [shore[(i + n - 1) % n], shore[(i + 1) % n]];
      const long = round * (Math.hypot(bx - ax, bz - az) || 1);
      const [nx, nz] = [(bz - az) / long, (ax - bx) / long];
      // not so far in where the lake is narrow
      let m = out;
      while (m < -0.4 && lake.edge(x + nx * m, z + nz * m) > m * 0.7) m *= 0.75;
      return [x + nx * m, z + nz * m];
    }),
  );
  const pos = rings.flat().flatMap(([x, z]) => [x, lake.level, z]);
  const last = (rings.length - 1) * n;
  const faces = THREE.ShapeUtils.triangulateShape(flat(rings.at(-1)!), []).map((f) => f.map((i) => last + i));
  for (let k = 0; k < last; k += n)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      faces.push([k + i, k + j, k + n + i], [k + j, k + n + j, k + n + i]);
    }
  // face up, whichever way round each came out
  const up = faces.flatMap(([a, b, c]) => {
    const at = (k: number) => [pos[k * 3], pos[k * 3 + 2]];
    const [[ax, az], [bx, bz], [cx, cz]] = [at(a), at(b), at(c)];
    return (bz - az) * (cx - ax) - (bx - ax) * (cz - az) > 0 ? [a, b, c] : [a, c, b];
  });
  const outline = THREE.ShapeUtils.triangulateShape(flat(rings[0]), []).flat();
  stage.group.add(waterSurface({ pos, idx: up, outline, deep: (x, z) => lake.level - ground(x, z) + (lake.isCliff(x, z) ? SHEER_M : 0) }, still, !low));
  yield;

  // the river, from under the bridge upstream
  const p = routeAt(route, lake.fallsD);
  const at = (along: number, t: number) => [p.x + p.dx * along + p.dz * t, p.z + p.dz * along - p.dx * t];
  const [rp, rf, ri]: number[][] = [[], [], []];
  const ROWS = Math.round((90 * lake.riverM) / 850);
  const ACROSS = [-1.3, -0.5, 0.5, 1.3];
  for (let i = 0; i <= ROWS; i++) {
    const t = -FRONT[0][0] - 0.5 + (i / ROWS) * lake.riverM;
    const [[ax, az], [bx, bz]] = [t + 1, t - 1].map((up) => at(lake.riverBend(up), up));
    const long = Math.hypot(bx - ax, bz - az);
    for (const u of ACROSS) {
      // narrowing to the width of the falls at the lip
      const wide = i === 0 ? 1 : i === 1 ? 1.1 : ACROSS[3];
      const off = Math.max(-wide, Math.min(wide, u)) * FALLS_HALF_M;
      const [x, z] = at(lake.riverBend(t) + off, t);
      // a touch above the water of the lake it comes from
      rp.push(x, lake.riverHeight(t) + 0.03, z);
      // it comes toward the road, so along that is to its left
      rf.push(-t, -off, (bx - ax) / long, (bz - az) / long);
    }
    if (!i) continue;
    for (let j = 0; j < ACROSS.length - 1; j++) {
      const a = i * ACROSS.length + j;
      ri.push(a - 4, a - 3, a, a - 3, a + 1, a);
    }
  }
  const deep = (x: number, z: number) => {
    const { up, along } = lake.atFalls(x, z);
    // at the lip it's the lake that's nearer
    return deepBy(up < 0 ? Math.abs(along) - FALLS_HALF_M : (lake.water(x, z)?.edge ?? 0));
  };
  stage.group.add(waterSurface({ pos: rp, flow: rf, idx: ri, deep }, waterMaterial({ speed: 1.5, dusk, clock, reflections }), !low));
  // of the same color as its river
  if (lake.tarn) stage.group.add(lakeSurface(lake.tarn, deep, waterMaterial({ dusk, clock, reflections }), !low));
  stage.group.add(bridges.build({ span: terrain.bridges[0], over: lake.fallsD, kind: 'stone', waterY: lake.riverY }));
}

/** The falling water, with foam and mist at its foot. */
export function buildFalls(stage: Stage) {
  const { lake, route, dusk, low } = stage.o;
  const p = routeAt(route, lake.fallsD);
  const fall = waterfall({
    // out is right of the road, over the lake
    at: (along, out, y) => new THREE.Vector3(p.x + p.dx * along - p.dz * out, y, p.z + p.dz * along + p.dx * out),
    // both ends are behind the rock
    half: FALLS_HALF_M + 2,
    top: lake.riverY,
    foot: lake.level,
    front: FRONT,
    foam: [30, 13],
    mist: { size: 7, n: low ? 20 : 44 },
    clock: stage.clock,
    dusk,
    low,
  });
  stage.group.add(...fall);
}

/** Boulders at the foot of the cliffs and along their rim. */
export function* buildCliffs(stage: Stage): Steps {
  const { lake, terrain, ground } = stage.o;
  const rand = rng(313);
  const k = new Kit();
  const shore = lake.shoreline.filter(([x, z]) => lake.isCliff(x, z));
  for (let i = 0, n = 0; i < 4000 && n < 420; i++) {
    if (i % 200 === 199) yield;
    const [sx, sz] = pick(rand, shore);
    const [x, z] = [sx + (rand() - 0.5) * 46, sz + (rand() - 0.5) * 46];
    const { up, along } = lake.atFalls(x, z);
    const edge = lake.edge(x, z);
    if (edge < -5 || (Math.abs(along) < FALLS_HALF_M + 3 && up > -40)) continue;
    const s = 2.5 + rand() * 6;
    const { dist, roadY } = terrain.nearest(x, z);
    if (dist < 9 + s) continue;
    const y = ground(x, z);
    // none on the level ground at the top, nor halfway up, where nothing would hold them
    const rim = y > roadY - 9 && Math.abs(ground(x + 4, z) - y) + Math.abs(ground(x, z + 4) - y) > 4;
    if (y > lake.level + 5 && !rim) continue;
    n++;
    boulder(k, pick(rand, ROCKS), { x, y: Math.max(y, lake.level) - s * 0.1, z, rx: rand() * 3, ry: rand() * 3, sx: s, sy: s * (0.9 + rand() * 0.7), sz: s });
  }
  stage.put(k.build(stage.closed));
}
