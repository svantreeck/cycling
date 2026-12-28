/** What stands by the crosswalks (crosswalks.ts): a striped post with an amber globe on either side, ground to step onto, and people waiting to cross or on their way over. */
import { routeAt } from '../../game/routes';
import type { Person } from '../folk';
import { BLOB, CYL8, Kit, pick, rng } from '../kit';
import { LANTERN } from '../lights';
import type { Stage } from '../stage';
import { block } from '../walls';
import { CROSSWALK_M, crosswalksOf, type Crosswalk } from './crosswalks';
import { BOARDWALK } from './land';

/** the post stands this far from the middle of the road, just past the stripes (m) */
const POST = { out: 4.75, past: CROSSWALK_M / 2 + 0.5, high: 2.7 };
/** where they wait (m) */
const WAIT_M = 4.6;
/** they set out with the rider between these distances away, and are over 50 m later, well before you get there (m) */
export const SET_OUT_M = [105, 130];
export const CROSSED_M = 50;

export function buildCrossings(stage: Stage) {
  const { route, dusk } = stage.o;
  for (const at of ['town', 'beach'] as const) {
    const list = crosswalksOf(route).filter((c) => c.at === at);
    const [solid, lit] = [new Kit(), new Kit()];
    const people: Person[] = [];
    list.forEach((c, i) => {
      const p = routeAt(route, c.d);
      // x along the road, z to the right of it
      for (const k of [solid, lit]) k.push(p.x, p.y, p.z, Math.atan2(-p.dz, p.dx));
      posts(solid, dusk ? lit : solid, dusk);
      landing(solid, at);
      for (const k of [solid, lit]) k.pop();
      people.push(...crossers(stage, c, rng(811 + i * 7 + (at === 'beach' ? 100 : 0))));
    });
    stage.put(solid.build(stage.closed));
    stage.putLights(lit.build(stage.glow));
    stage.people(people, at === 'town' ? 75 : 76);
  }
}

/** black and white, with an amber globe on top */
function posts(k: Kit, glow: Kit, dusk: boolean) {
  const bands = 6;
  for (const side of [-1, 1]) {
    const at = { x: side * POST.past, z: side * POST.out };
    k.add(CYL8, '#23262c', { ...at, y: -0.6, sx: 0.24, sy: 0.75, sz: 0.24 });
    for (let i = 0; i < bands; i++) k.add(CYL8, i % 2 ? '#23262c' : '#f4f1e8', { ...at, y: 0.15 + (i * (POST.high - 0.15)) / bands, sx: 0.11, sy: (POST.high - 0.15) / bands, sz: 0.11 });
    glow.add(BLOB, dusk ? '#ffb13d' : '#f0982a', { ...at, y: POST.high + 0.17, sx: 0.4, sy: 0.4, sz: 0.4 });
    if (dusk) glow.lamp(at.x, POST.high + 0.17, at.z, { ...LANTERN, color: '#ffa12e' });
  }
}

/** Ground to step onto: a strip of yellow stone in the town's paving, and flagstones over the grass at the beach. */
function landing(k: Kit, at: Crosswalk['at']) {
  if (at === 'town') {
    for (const side of [-1, 1]) block(k, '#d9b765', CROSSWALK_M, 0.2, 0.75, { y: -0.225, z: side * 4.35 }, 'setts');
    return;
  }
  // up to the curb of the hotels' paving, and to the boards
  for (const [from, to] of [[-5.42, -3.5], [3.5, BOARDWALK.from + 0.02]]) block(k, '#d3c8b2', CROSSWALK_M + 0.3, 1, to - from, { y: -0.98, z: (from + to) / 2 }, 'flags');
}

function crossers(stage: Stage, { d, at }: Crosswalk, rand: () => number): Person[] {
  const up = at === 'town' ? 0 : 0.05;
  const spot = (along: number, l: number) => {
    const { x, y, z } = stage.side(d + along, l, up);
    return { x, y, z };
  };
  const p = routeAt(stage.o.route, d);
  const right = Math.atan2(-p.dz, p.dx);
  const people: Person[] = [];
  const lanes = [-1.1, 0, 1.1];
  // some still have to cross: a lane each, so nobody walks through anyone
  const over = 1 + Math.floor(rand() * 2.5);
  lanes.forEach((along, i) => {
    const side = i % 2 ? 1 : -1;
    const person = { ry: right + (side > 0 ? Math.PI : 0) + (rand() - 0.5) * 0.4, size: rand() < 0.25 ? 0.68 : 1, wears: rand() < 0.2 ? ('shopper' as const) : undefined };
    const from = spot(along, side * WAIT_M);
    if (i < over) people.push({ ...from, ...person, over: { ...spot(along, -side * WAIT_M), from: SET_OUT_M[0] + rand() * (SET_OUT_M[1] - SET_OUT_M[0]), long: CROSSED_M } });
    else people.push({ ...from, ...person, does: 'cheer' });
  });
  // and somebody waves you through from behind them
  people.push({ ...spot(pick(rand, [-0.6, 0.6]), 5.6), ry: right + Math.PI, does: 'cheer' });
  return people;
}
