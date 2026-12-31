/** The climb's hairpins: a pale stone wall along the outer side of the road, so the zigzag reads from across the lake. */
import { FOOT, TOP } from '../../game/lakeLoop';
import { routeAt } from '../../game/routes';
import { BOX, Kit, pick, rng } from '../kit';
import { boulder } from '../rocks';
import type { Stage } from '../stage';
import type { Steps } from '../steps';
import { course } from '../walls';
import { WALL_FROM, WALL_L, WALL_THICK_M, WALL_TO, wallSide } from './wall';

const WALL = '#fff4de';
const CAP = '#fffaf0';
const ROCKS = ['#8b8377', '#9a9184', '#a59b8c'];
/** the wall is in pieces this long (m) */
const PIECE_M = 2.5;

export function* buildZigzag(stage: Stage): Steps {
  const { route, terrain, ground } = stage.o;
  const rand = rng(317);
  const k = new Kit();
  const at = (d: number) => routeAt(route, d);
  for (let d = WALL_FROM; d < WALL_TO; d += PIECE_M) {
    const side = wallSide(terrain, d);
    const [p, q] = [stage.side(d, side * WALL_L), stage.side(d + PIECE_M, side * WALL_L)];
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    // sloping with the road
    const mid = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, ry: Math.atan2(p.z - q.z, q.x - p.x), rz: Math.atan2(q.y - p.y, len) };
    const { y } = at(d + PIECE_M / 2);
    course(k, WALL, [len + 0.3, 5.4, WALL_THICK_M], d, { ...mid, y: y - 1.9 });
    k.add(BOX, CAP, { ...mid, y: y + 0.76, sx: len + 0.3, sy: 0.14, sz: WALL_THICK_M + 0.16 });
  }
  yield;
  // rocks on the banks between the legs
  for (let i = 0; i < 700; i++) {
    const [x, z] = [TOP[0] - 15 + rand() * 230, FOOT[1] + 86 + rand() * 115];
    if (terrain.nearest(x, z).dist < 7.6) continue;
    const y = ground(x, z);
    if (ground(x, z + 3) - y < 0.9) continue;
    const s = 1 + rand() * 2.2;
    boulder(k, pick(rand, ROCKS), { x, y: y - s * 0.3, z, rx: rand() * 3, ry: rand() * 3, sx: s * 1.6, sy: s, sz: s });
  }
  stage.put(k.build(stage.closed));
}
