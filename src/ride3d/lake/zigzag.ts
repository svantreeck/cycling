/** The climb's hairpins: a pale stone wall along the outer side of the road, so the zigzag reads from across the lake. */
import { FOOT, lakeD, TOP } from '../../game/lakeLoop';
import { routeAt } from '../../game/routes';
import { BOX, Kit, pick, rng, ROCK } from '../kit';
import type { Stage } from './stage';

const WALL = ['#fff4de', '#f3e6cc', '#fffaf0'];
const ROCKS = ['#8b8377', '#9a9184', '#a59b8c'];
/** the wall stands this far from the middle of the road, in pieces this long (m) */
const WALL_L = 5.7;
const PIECE_M = 2.5;

export function buildZigzag(stage: Stage) {
  const { route, terrain, ground } = stage.o;
  const rand = rng(317);
  const k = new Kit();
  const at = (d: number) => routeAt(route, d);
  /** the side the ground falls away on; in a hairpin that's the outside */
  const outer = (d: number) => {
    const [a, b] = [at(d - 8), at(d + 8)];
    const turn = a.dx * b.dz - a.dz * b.dx;
    if (Math.abs(turn) > 0.35) return -Math.sign(turn);
    const [l, r] = [stage.side(d, -13), stage.side(d, 13)];
    return ground(l.x, l.z) < ground(r.x, r.z) ? -1 : 1;
  };
  for (let d = lakeD(FOOT[0] - 30, FOOT[1] + 21); d < lakeD(TOP[0] + 10, TOP[1] - 1); d += PIECE_M) {
    const side = outer(d);
    const [p, q] = [stage.side(d, side * WALL_L), stage.side(d + PIECE_M, side * WALL_L)];
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    k.add(BOX, pick(rand, WALL), {
      x: (p.x + q.x) / 2,
      y: at(d + PIECE_M / 2).y - 4.6,
      z: (p.z + q.z) / 2,
      ry: Math.atan2(p.z - q.z, q.x - p.x),
      // sloping with the road
      rz: Math.atan2(q.y - p.y, len),
      sx: len + 0.3,
      sy: 5.5,
      sz: 0.6,
    });
  }
  // rocks on the banks between the legs
  for (let i = 0; i < 700; i++) {
    const [x, z] = [TOP[0] - 15 + rand() * 230, FOOT[1] + 86 + rand() * 115];
    if (terrain.nearest(x, z).dist < 7.6) continue;
    const y = ground(x, z);
    if (ground(x, z + 3) - y < 0.9) continue;
    const s = 1 + rand() * 2.2;
    k.add(ROCK, pick(rand, ROCKS), { x, y: y - s * 0.3, z, rx: rand() * 3, ry: rand() * 3, sx: s * 1.6, sy: s, sz: s });
  }
  stage.put(k.build(stage.closed));
}
