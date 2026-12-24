/**
 * The harbor town: paved streets level with the road, rows of houses on their inland side with more up the hill
 * behind, a church, lamps and trees, and people out walking. The square is in square.ts.
 *
 * It's laid out square to the map: the harbor street runs along x into the square, the promenade along z out of it.
 */
import { SQUARE } from '../../game/lakeLoop';
import { BOX, CONE8, CYL12, CYL8, Kit, LEAFY, pick, rng } from '../kit';
import { gable, spire } from '../roofs';
import type { Person } from '../folk';
import { hillHouse, house, Houses, TOWN_WALLS } from './houses';
import { HARBOR, PROMENADE } from './land';
import type { Stage } from '../stage';

const PAVING = '#b3ab9c';
const CURB = '#d6cdbb';
const LEAVES = ['#4f8f45', '#5f9f4c', '#458648'];
/** the paving lies this far under the road, and goes this deep, so no ground shows below the quay (m) */
const PAVING_M = 0.06;
const PAVING_DEEP_M = 7;
/** the curb along the quay stands this far out from the paving: with their faces in the same place, the wall flickered (m) */
const CURB_OUT_M = 0.08;
/** a row of houses is drawn in lengths of about this (m), so the graphics card can skip those out of view */
const ROW_M = 110;
/** a town house is this deep, and those up the hill stand this far behind its front (m) */
const HOUSE_DEEP_M = 9;
const UPHILL_M = [17, 33, 50];

/** Paving from corner to corner, its top `up` above the road. */
export function slab(k: Kit, y: number, [x0, x1]: [number, number], [z0, z1]: [number, number], color: string, up = -PAVING_M) {
  k.add(BOX, color, { x: (x0 + x1) / 2, y: y + up - PAVING_DEEP_M, z: (z0 + z1) / 2, sx: x1 - x0, sy: PAVING_DEEP_M, sz: z1 - z0 });
}

/** a tree on the pavement, or in a planter */
export function streetTree(k: Kit, rand: () => number, x: number, y: number, z: number, size = 4.4) {
  k.add(CYL8, '#6b4f3a', { x, y, z, sx: 0.4, sy: 2.6, sz: 0.4 });
  k.add(LEAFY, pick(rand, LEAVES), { x, y: y + 4.1, z, sx: size, sy: size * 0.87, sz: size });
}

export function buildTown(stage: Stage) {
  const { lake, dusk } = stage.o;
  const rand = rng(331);
  const y = lake.townY;

  const paving = new Kit();
  const square = PROMENADE.x1;
  slab(paving, y, [HARBOR.x0, PROMENADE.x0], [-640, HARBOR.z1], PAVING);
  slab(paving, y, [PROMENADE.x0, square], [-640, -480], '#b8b0a0');
  slab(paving, y, [PROMENADE.x0, SQUARE.x0 + 22], [-480, PROMENADE.z1], PAVING);
  // the edge of the quay
  slab(paving, y, [HARBOR.x0 - CURB_OUT_M, PROMENADE.x0 + 0.4], [HARBOR.z1 - 0.8, HARBOR.z1 + CURB_OUT_M], CURB, 0.45);
  slab(paving, y, [PROMENADE.x0 - CURB_OUT_M, PROMENADE.x0 + 0.8], [HARBOR.z1 - 0.8, PROMENADE.z1 + CURB_OUT_M], CURB, 0.45);
  stage.put(paving.build(stage.closed), { casts: false });

  // facing the harbor street, round the outside of the square, and facing the promenade
  const row = (from: [number, number], to: [number, number], tall?: number) => buildRow(stage, rand, from, to, { tall });
  row([1560, -570], [2188, -570]);
  row([2188, -621], [2262, -621], 0.6);
  row([2288, -621], [2311, -621], 0.6);
  row([2311, -615], [2311, -505], 0.6);
  row([2300, -499], [2214, -499], 0.6);
  row([2211, -484], [2211, -95]);
  // and a few on the water's side, where you come into town
  buildRow(stage, rand, [1700, -549.8], [1560, -549.8], { tall: 0.1, uphill: false });

  const [solid, lit] = [new Kit(), new Kit()];
  const lamp = (x: number, z: number) => {
    solid.add(CYL8, '#2e3a40', { x, y: y - 0.1, z, sx: 0.14, sy: 4, sz: 0.14 });
    (dusk ? lit : solid).add(CONE8, dusk ? '#ffd98a' : '#f4ecd2', { x, y: y + 3.9, z, sx: 0.55, sy: 0.6, sz: 0.55 });
  };
  for (let x = 1580; x < 2180; x += 26) {
    for (const z of [-564.6, -555.4]) lamp(x, z);
    if (x > 1720) streetTree(solid, rand, x + 13, y - 0.1, -541);
  }
  for (let z = -480; z < -90; z += 26) {
    for (const x of [2195.4, 2204.6]) lamp(x, z);
    streetTree(solid, rand, 2181, y - 0.1, z + 13);
  }
  church(solid, y);
  stage.put(solid.build(stage.closed));
  stage.putLights(lit.build(stage.glow));

  // along the shop fronts and the water, and up and down the promenade
  const stroll = (x: number, z: number, dx: number, dz: number): Person => ({ x, y: y - PAVING_M, z, ry: 0, to: { x: x + dx, y: y - PAVING_M, z: z + dz }, speed: 1 + rand() * 0.5 });
  stage.people(Array.from({ length: 26 }, () => stroll(1620 + rand() * 520, rand() < 0.6 ? -567.5 : -546 + rand() * 6, 40 + rand() * 50, 0)), 72);
  stage.people(Array.from({ length: 22 }, () => stroll(rand() < 0.5 ? 2208 : 2178 + rand() * 12, -470 + rand() * 300, 0, 40 + rand() * 50)), 73);
}

/** A row of houses from one corner to another, facing right as you go: `tall` is the share with four floors. */
function buildRow(stage: Stage, rand: () => number, [ax, az]: [number, number], [bx, bz]: [number, number], { tall = 0.35, uphill = true }) {
  const { lake, dusk, ground } = stage.o;
  const len = Math.hypot(bx - ax, bz - az);
  const [ux, uz] = [(bx - ax) / len, (bz - az) / len];
  const ry = Math.atan2(-uz, ux);
  let houses = new Houses();
  let from = 0;
  const finish = (d: number) => {
    const mid = (from + d) / 2;
    stage.putHouses(houses, ax + ux * mid, az + uz * mid);
    houses = new Houses();
    from = d;
  };
  for (let d = 0; d < len - 5; ) {
    const wide = Math.min(6.5 + rand() * 3.5, len - d);
    const [x, z] = [ax + ux * (d + wide / 2), az + uz * (d + wide / 2)];
    houses.push(x, lake.townY, z, ry);
    house(houses, rand, dusk, { wide, deep: HOUSE_DEEP_M, floors: rand() < tall ? 4 : rand() < 0.6 ? 3 : 2, shop: rand() < 0.55, walls: TOWN_WALLS });
    houses.pop();
    if (uphill)
      for (const out of UPHILL_M) {
        if (rand() > 0.6) continue;
        const back = out + rand() * 6;
        const [hx, hz] = [x + uz * back, z - ux * back];
        houses.push(hx, ground(hx, hz), hz, ry + (rand() - 0.5) * 0.3);
        hillHouse(houses, rand);
        houses.pop();
      }
    // an alley now and then
    d += wide + (rand() < 0.1 ? 3.5 : 0.12);
    if (d - from > ROW_M) finish(d);
  }
  finish(len);
}

/** on the far side of the square, its tower over all the roofs */
function church(k: Kit, y: number) {
  k.push(2275, y, -634);
  k.add(BOX, '#efe6d6', { y: -3, z: -6, sx: 11, sy: 12, sz: 24 });
  k.push(0, 0, -6, Math.PI / 2);
  gable(k, { of: 'clay', color: '#a14d38' }, { w: 24, d: 11, h: 6, y: 9, over: 0.4, eaves: 0.7, trim: '#cdbfa6', wall: '#efe6d6' });
  k.pop();
  k.add(BOX, '#6b4a33', { z: 6.05, sx: 2.4, sy: 3.6, sz: 0.2 });
  k.add(CYL12, '#5a7a9a', { y: 6.3, z: 6, rx: Math.PI / 2, sx: 2.6, sy: 0.2, sz: 2.6 });
  // the tower, with a clock, openings for the bells, and a green copper spire
  k.push(9, 0, 3);
  k.add(BOX, '#e6dac4', { y: -3, sx: 6, sy: 32, sz: 6 });
  k.add(BOX, '#cdbfa6', { y: 27, sx: 6.8, sy: 0.8, sz: 6.8 });
  for (const e of [-3, 3]) {
    k.add(BOX, '#4a4640', { x: e, y: 21, sx: 0.2, sy: 4, sz: 1.8 });
    k.add(BOX, '#4a4640', { z: e, y: 21, sx: 1.8, sy: 4, sz: 0.2 });
  }
  k.add(CYL12, '#f6f0df', { y: 16, z: 3.05, rx: Math.PI / 2, sx: 3, sy: 0.15, sz: 3 });
  spire(k, { of: 'metal', color: '#4f7f74' }, { wide: 6.4, h: 13, sides: 4, y: 27.8 });
  k.pop();
  k.pop();
}
