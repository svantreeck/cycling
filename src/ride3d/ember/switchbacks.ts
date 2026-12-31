/** Up the switchbacks: a stone wall round the outside of each bend, white posts along the edge between them, and rocks on the banks. */
import * as THREE from 'three/webgpu';
import { BENDS, fromSwitchbacks, LOWER, SWITCHBACKS_AT, switchbacksUp, UPPER } from '../../game/emberLoop';
import { routeAt } from '../../game/routes';
import { downhill } from '../downhill';
import { BOX, CYL8, Kit, pick, rng, skip } from '../kit';
import { posy } from '../openings';
import { boulder } from '../rocks';
import type { Steps } from '../steps';
import { course } from '../walls';
import type { EmberStage } from './stage';

const WALL = '#a39a8c';
const CAP = '#c4bbaa';
const ROCKS = ['#8d877c', '#7d776d', '#9c958a'];
/** each wall reaches this far either side of the middle of its bend, along the road (m) */
const WALL_HALF_M = 34;
const WALL_L = 6.1;
const PIECE_M = 2;
/** white posts stand this far apart (m) */
const POST_M = 7;
const POST_L = 4.7;

/** is there one of the walls beside the road here? */
export const byWall = (d: number) => BENDS.some((b) => Math.abs(d - b) < WALL_HALF_M + 1);

export function* buildSwitchbacks(stage: EmberStage): Steps {
  const { route, terrain, ground, low, snowy } = stage.o;
  const rand = rng(523);
  const k = new Kit();
  k.snowy = (_x, y) => snowy(y);
  for (const b of BENDS) {
    const side = downhill(terrain, b);
    for (let d = b - WALL_HALF_M; d < b + WALL_HALF_M; d += PIECE_M) {
      const [p, q] = [stage.side(d, side * WALL_L), stage.side(d + PIECE_M, side * WALL_L)];
      const len = Math.hypot(q.x - p.x, q.z - p.z);
      const at = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, ry: Math.atan2(p.z - q.z, q.x - p.x), rz: Math.atan2(q.y - p.y, len) };
      const y = routeAt(route, d + PIECE_M / 2).y;
      course(k, WALL, [len + 0.08, 5.08, 0.62], d, { ...at, y: y - 1.86 });
      k.add(BOX, CAP, { ...at, y: y + 0.66, sx: len + 0.1, sy: 0.16, sz: 0.8 });
    }
    // a tub of flowers at each end of the wall
    for (const e of [-1, 1]) {
      const d = b + e * (WALL_HALF_M + 1.5);
      const p = stage.side(d, side * WALL_L);
      const y = terrain.vergeAt(d, side * WALL_L);
      k.add(BOX, '#7a5236', { x: p.x, y: y - 0.3, z: p.z, sx: 1.1, sy: 0.95, sz: 1.1 });
      for (let i = 0; i < 4; i++) posy(k, p.x + Math.cos(i * 1.57 + 0.8) * 0.3, y + 0.55, p.z + Math.sin(i * 1.57 + 0.8) * 0.3, 0.72, pick(rand, ['#e8483f', '#ffb52e', '#f6f1e4']), '#4f8a3f');
      skip(rand, 14);
    }
    yield;
  }
  // rocks on the banks between the legs
  for (const s of [LOWER, UPPER]) {
    for (let i = 0; i < (low ? 120 : 340); i++) {
      const [x, z] = stage.o.ember.place(...fromSwitchbacks(s, -20 + rand() * (s.legM + 40), 10 + rand() * (switchbacksUp(s) - 10)));
      if (terrain.nearest(x, z).dist < 8.5) continue;
      const size = 0.5 + rand() ** 2 * 2.2;
      boulder(k, pick(rand, ROCKS), { x, y: ground(x, z) - size * 0.1, z, rx: rand() * 3, ry: rand() * 3, sx: size * 1.5, sy: size, sz: size });
    }
    yield;
  }
  stage.put(k.build(stage.closed));

  const posts: THREE.Matrix4[] = [];
  for (const [from, to] of SWITCHBACKS_AT)
    for (let d = from; d < to; d += POST_M) {
      if (byWall(d)) continue;
      const p = stage.side(d, downhill(terrain, d) * POST_L);
      posts.push(new THREE.Matrix4().makeTranslation(p.x, p.y - 0.5, p.z));
    }
  const post = new Kit();
  post.add(CYL8, '#f4f0e6', { sx: 0.3, sy: 1.25, sz: 0.3 });
  post.add(CYL8, '#c8452e', { y: 0.95, sx: 0.31, sy: 0.14, sz: 0.31 });
  stage.many(post, posts);
}
