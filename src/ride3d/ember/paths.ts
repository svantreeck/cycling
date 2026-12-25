/** Ways dug through the snow, from the road to the doors of the buildings beside it: flagstones, a low heap along each side, and a lamp or two. */
import { BOX, CONE4, CYL8, Kit, pick, rng } from '../kit';
import { SNOW } from '../snowline';
import { Sweep, type Place } from '../sweep';
import { DIP_FULL_M } from '../terrain';
import { nearestAlong } from './pathPlan';
import type { EmberStage } from './stage';

const STONES = ['#a39c92', '#948d84', '#b1aaa0', '#8b857c'];
const ROW_M = 0.78;
const JOINT_M = 0.07;
const PAVED_M = 0.88;
/** across it from the middle: trodden snow, and what was dug out on either side */
const TRODDEN: [number, number][] = [[-1.15, 0.03], [1.15, 0.03]];
const HEAP: [number, number][] = [[1.05, -0.12], [1.3, 0.34], [1.6, 0.4], [2.25, -0.35]];
/** the heaps begin behind the banks the plows left (m from the middle of the road) */
const HEAPS_FROM_M = 9;
const HEAP_TONES = ['#dfe8f7', SNOW, '#e6edfa'];
const LAMP_EVERY_M = 11;

export function buildPaths(stage: EmberStage) {
  const { route, terrain, ground, paths, dusk } = stage.o;
  const rand = rng(601);
  const k = new Kit();
  const glow = new Kit();
  for (const path of paths) {
    /** the drawn ground, or the verge that lies over it beside the road */
    const over = (x: number, z: number) => {
      const { d, l } = nearestAlong(route, x, z, path.d);
      const y = ground(x, z);
      return Math.abs(l) < DIP_FULL_M ? Math.max(y, terrain.vergeAt(d, l)) : y;
    };
    const { line, stepM } = path;
    // level across, on the highest of what's under it
    const high = line.map(({ x, z, dx, dz }) => Math.max(...[-1, 0, 1].map((l) => over(x - dz * l, z + dx * l))));
    const at = (s: number) => {
      const f = Math.min(line.length - 1.001, Math.max(0, s / stepM));
      const i = Math.floor(f);
      const [a, b, t] = [line[i], line[i + 1], f - i];
      return { x: a.x + (b.x - a.x) * t, y: high[i] + (high[i + 1] - high[i]) * t, z: a.z + (b.z - a.z) * t, dx: a.dx, dz: a.dz };
    };
    const long = (line.length - 1) * stepM;
    const sweep = new Sweep({ at });
    sweep.carry(0, long, TRODDEN, [{ of: 'snow', color: '#cbd8ec' }], stepM);
    // the heaps come up out of the snow at one end and go back into it at the other
    const [from, to] = [HEAPS_FROM_M - path.fromM, long - 0.8];
    const steps = Math.ceil(to - from);
    for (const side of [-1, 1]) {
      let last: Place[] | null = null;
      for (let i = 0; i <= steps; i++) {
        const s = from + ((to - from) * i) / steps;
        const up = Math.min(1, i / 2, (steps - i) / 2);
        const row = HEAP.map(([l, h]) => sweep.point(s, l * side, at(s).y + (h + 0.35) * up - 0.35));
        if (last) for (let j = 0; j + 1 < row.length; j++) sweep.face(last[j], row[j], last[j + 1], row[j + 1], { of: 'snow', color: HEAP_TONES[j] });
        last = row;
      }
    }
    stage.put(sweep.build(stage.solid));
    // two or three flagstones across, split somewhere else in each row: a single one across looks like a railway's sleepers
    for (let s = 0.4; s < long; s += ROW_M) {
      const p = at(s);
      const half = PAVED_M + rand() * 0.14;
      // lying with the slope
      const [p0, p1] = [at(s - ROW_M / 2), at(s + ROW_M / 2)];
      k.push(p.x, p.y, p.z, Math.atan2(p.dx, p.dz), -Math.atan2(p1.y - p0.y, ROW_M));
      const splits = rand() < 0.4 ? [-0.38 + rand() * 0.2, 0.2 + rand() * 0.2] : [(rand() - 0.5) * 0.7];
      const ends = [-half, ...splits, half];
      for (let i = 1; i < ends.length; i++) {
        const [l, wide] = [(ends[i - 1] + ends[i]) / 2, ends[i] - ends[i - 1]];
        k.add(BOX, pick(rand, STONES), { x: l, y: -0.36, ry: (rand() - 0.5) * 0.06, sx: wide - JOINT_M, sy: 0.4 + rand() * 0.025, sz: ROW_M - JOINT_M });
      }
      k.pop();
    }
    // lamps, first one side and then the other, the last of them near the door
    for (let s = long - 1.6, side = 1; s > HEAPS_FROM_M - path.fromM; s -= LAMP_EVERY_M, side = -side) {
      const p = at(s);
      const [x, z] = [p.x - p.dz * 1.55 * side, p.z + p.dx * 1.55 * side];
      k.add(CYL8, '#2b2e36', { x, y: p.y - 0.4, z, sx: 0.11, sy: 2.6, sz: 0.11 });
      (dusk ? glow : k).add(BOX, dusk ? '#ffdc94' : '#e9e4d2', { x, y: p.y + 2.2, z, sx: 0.3, sy: 0.38, sz: 0.3 });
      k.add(CONE4, '#2b2e36', { x, y: p.y + 2.56, z, ry: Math.PI / 4, sx: 0.56, sy: 0.26, sz: 0.56 });
    }
  }
  stage.put(k.build(stage.closed));
  stage.putLights(glow.build(stage.glow));
}
