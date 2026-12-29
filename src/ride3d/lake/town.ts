/**
 * The harbor town: paved streets level with the road, rows of houses on their inland side with more up the hill
 * behind, a church, lamps and trees, and people out walking. The square is in square.ts.
 *
 * It's laid out square to the map: the harbor street runs along x into the square, the promenade along z out of it.
 */
import * as THREE from 'three/webgpu';
import { SQUARE, TOWN } from '../../game/lakeLoop';
import { routeAt } from '../../game/routes';
import { STREET_Z } from '../../game/world/roads';
import { treetop } from '../foliage';
import { house as building } from '../houses';
import { BLOB, BOX, CYL8, Kit, pick, rng, shade, SLAB } from '../kit';
import { belfry, clock, pane, portal, rose } from '../openings';
import { spire } from '../roofs';
import { Sweep, type Place } from '../sweep';
import { CROSSING_M, teeOn, type Tee } from '../tee';
import { block, face, fitted } from '../walls';
import type { Person } from '../folk';
import { CROSSWALK_M, crosswalksOf } from '../crosswalks';
import { hillHouse, house, Houses, TOWN_WALLS, type Standing } from './houses';
import { HARBOR, PROMENADE } from './land';
import { LAMP_EVERY_M, LAMP_OUT_M, STREET_LAMPS } from './streetLamps';
import { streetLamp } from '../camp';
import type { Stage } from '../stage';

const PAVING = '#b3a998';
const QUAY = '#b3ab9c';
const CURB = '#c3baa8';
const CURB_TOP = '#d6cdbb';
/** the curbs beside the road stand this far above it (m) */
const CURB_UP_M = 0.13;
/** they're level with the road for so much of it at a crosswalk (m) */
const DIP_M = CROSSWALK_M + 0.4;
const SOIL = '#5b4231';
const BLOOMS = ['#e0584f', '#f0c04a', '#e98bb0', '#f4f0e4'];
/** the stone round the top of a planter is this wide (m) */
const RIM_M = 0.26;
const LEAVES = ['#4f8f45', '#5f9f4c', '#458648'];
/** the paving lies this far under the road, and goes this deep, so no ground shows below the quay (m) */
const PAVING_M = 0.06;
const PAVING_DEEP_M = 7;
/** the curb along the quay stands this far out from the paving: with their faces in the same place, the wall flickered. It's low, so it hides little of the water behind it (m) */
const CURB_OUT_M = 0.08;
const QUAY_CURB_UP_M = 0.16;
/** along the water there are trees so far from the middle of the road, and people out for a walk between those and the road, from here to here (m) */
const TREES_OUT_M = 14;
const WALK_M = [8.9, 12.2];
/** a row of houses is drawn in lengths of about this (m), so the graphics card can skip those out of view */
const ROW_M = 150;
/** a town house is this deep, and those up the hill stand this far behind its front (m) */
const HOUSE_DEEP_M = 9;
const UPHILL_M = [17, 33, 50];
/** and none of them this near another road, which may have houses of its own (m) */
const OFF_ROAD_M = 27;
/** in the world a street leads off the promenade to the hills: its houses stand this far from the middle of it, from here to here (m) */
const STREET = { house: 10.5, x0: SQUARE.x0 + 22, x1: PROMENADE.x1 };
/** within this of the end of a row, the end walls of those can be seen from outside the town (m) */
const OPEN_END_M = 130;

type Span = [number, number];

/** A level piece of paving from corner to corner, `y` high. */
export function pave(k: Kit, of: 'setts' | 'flags', color: string, y: number, [x0, x1]: Span, [z0, z1]: Span) {
  face(k, { of, color }, fitted(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2)), { y });
}

/** The ground under it, a stone wall where its side shows. Its top is `up` above the road. */
export function slab(k: Kit, y: number, [x0, x1]: Span, [z0, z1]: Span, color: string, up = -PAVING_M) {
  block(k, color, x1 - x0, PAVING_DEEP_M, z1 - z0, { x: (x0 + x1) / 2, y: y + up - PAVING_DEEP_M, z: (z0 + z1) / 2 });
}

/** a line of curbstones from corner to corner */
export function curb(k: Kit, y: number, [x0, x1]: Span, [z0, z1]: Span, up: number) {
  k.add(BOX, CURB, { x: (x0 + x1) / 2, y: y - 0.5, z: (z0 + z1) / 2, sx: x1 - x0, sy: 0.5 + up, sz: z1 - z0 });
}

/** A stone planter with flowers round the edge of its earth, for something to grow in. It stands on the paving at y. */
export function planter(k: Kit, dice: () => number, x: number, y: number, z: number, { wide = 2.3, high = 0.5 } = {}) {
  const inside = wide - 2 * RIM_M;
  block(k, '#b9ae99', wide - 0.1, high, wide - 0.1, { x, y, z });
  k.add(BOX, SOIL, { x, y, z, sx: inside + 0.04, sy: high + 0.06, sz: inside + 0.04 });
  for (const s of [-1, 1]) {
    k.add(BOX, CURB_TOP, { x, y: y + high - 0.02, z: z + (s * (wide - RIM_M)) / 2, sx: wide, sy: 0.15, sz: RIM_M });
    k.add(BOX, CURB_TOP, { x: x + (s * (wide - RIM_M)) / 2, y: y + high - 0.02, z, sx: RIM_M, sy: 0.15, sz: inside });
  }
  const bloom = pick(dice, BLOOMS);
  for (let i = 0; i < 7; i++) {
    const [turn, out] = [((i + dice() * 0.6) / 7) * Math.PI * 2, inside * (0.32 + dice() * 0.1)];
    const [px, pz] = [x + Math.cos(turn) * out, z + Math.sin(turn) * out];
    const s = 0.22 + dice() * 0.14;
    k.add(BLOB, pick(dice, LEAVES), { x: px, y: y + high + 0.1, z: pz, sx: s, sy: s * 0.7, sz: s });
    if (i % 2) k.add(BLOB, bloom, { x: px, y: y + high + 0.1 + s * 0.62, z: pz, sx: s * 0.5, sy: s * 0.4, sz: s * 0.5 });
  }
}

/** A tree in a planter on the paving at y. */
export function streetTree(k: Kit, rand: () => number, x: number, y: number, z: number, { size = 4.4, wide = 2.3, high = 0.5 } = {}) {
  // its own dice, so that what's planted here changes nothing further on
  planter(k, rng(Math.round(Math.abs(x * 7 + z * 13)) + 5), x, y, z, { wide, high });
  const up = y + high;
  k.add(CYL8, '#6b4f3a', { x, y: up, z, sx: 0.4, sy: 2.6, sz: 0.4 });
  treetop(k, pick(rand, LEAVES), [size, size * 0.87, size], { x, y: up + 4.1, z });
}

export function buildTown(stage: Stage) {
  const { lake, dusk, route } = stage.o;
  const tee = teeOn(route);
  const rand = rng(331);
  const y = lake.townY;

  const paving = new Kit();
  const square = PROMENADE.x1;
  for (const [xs, zs] of [
    [[HARBOR.x0, PROMENADE.x0], [-640, HARBOR.z1]],
    [[PROMENADE.x0, square], [-640, -480]],
    [[PROMENADE.x0, SQUARE.x0 + 22], [-480, PROMENADE.z1]],
  ] as [Span, Span][]) {
    slab(paving, y, xs, zs, QUAY, -PAVING_M - 0.03);
    pave(paving, 'setts', PAVING, y - PAVING_M, xs, zs);
  }
  // the edge of the quay
  curb(paving, y, [HARBOR.x0 - CURB_OUT_M, PROMENADE.x0 + 0.4], [HARBOR.z1 - 0.8, HARBOR.z1 + CURB_OUT_M], QUAY_CURB_UP_M);
  curb(paving, y, [PROMENADE.x0 - CURB_OUT_M, PROMENADE.x0 + 0.8], [HARBOR.z1 - 0.8, PROMENADE.z1 + CURB_OUT_M], QUAY_CURB_UP_M);
  stage.put(paving.build(stage.closed), { casts: false });
  curbs(stage, tee);

  // facing the harbor street, round the outside of the square, and facing the promenade
  const row = (from: [number, number], to: [number, number], tall?: number) => buildRow(stage, rand, from, to, { tall });
  row([1560, -570], [2188, -570]);
  row([2188, -621], [2262, -621], 0.6);
  row([2288, -621], [2311, -621], 0.6);
  row([2311, -615], [2311, -505], 0.6);
  row([2300, -499], [2214, -499], 0.6);
  if (tee) {
    row([2211, -484], [2211, STREET_Z - STREET.house]);
    row([2211, STREET_Z + STREET.house], [2211, -95]);
  } else row([2211, -484], [2211, -95]);
  // and a few on the water's side, where you come into town
  buildRow(stage, rand, [1700, -549.8], [1560, -549.8], { tall: 0.1, uphill: false });

  const [solid, lit] = [new Kit(), new Kit()];
  const lamp = (x: number, z: number) => streetLamp(solid, dusk ? lit : solid, x, y - PAVING_M, z, dusk);
  for (const { x, z } of STREET_LAMPS) lamp(x, z);
  // and trees by the water, halfway between them: fewer by the harbor, so as not to hide its boats
  for (let x = 1749; x < 2200; x += LAMP_EVERY_M * 2) streetTree(solid, rand, x, y - PAVING_M, TOWN.from[1] + TREES_OUT_M);
  for (let z = -467; z < -90; z += LAMP_EVERY_M) streetTree(solid, rand, SQUARE.x0 - TREES_OUT_M, y - PAVING_M, z);
  if (tee) hillStreet(stage, tee, lamp, (x, z) => streetTree(solid, rand, x, y - PAVING_M, z));
  const hall = new Houses();
  church(hall, y, dusk);
  stage.putHouses(hall, 2275, -634);
  stage.put(solid.build(stage.closed));
  stage.putLights(lit.build(stage.glow));

  // along the shop fronts and the water, and up and down the promenade, clear of the trees
  const byWater = () => WALK_M[0] + rand() * (WALK_M[1] - WALK_M[0]);
  const stroll = (x: number, z: number, dx: number, dz: number): Person => ({ x, y: y - PAVING_M, z, ry: 0, to: { x: x + dx, y: y - PAVING_M, z: z + dz }, speed: 1 + rand() * 0.5 });
  // no further than where the road turns off round the square
  stage.people(Array.from({ length: 26 }, () => stroll(1620 + rand() * 470, rand() < 0.6 ? -567.5 : TOWN.from[1] + byWater(), 40 + rand() * 50, 0)), 72);
  const upAndDown = Array.from({ length: 22 }, () => stroll(rand() < 0.5 ? 2208 : SQUARE.x0 - byWater(), -470 + rand() * 300, 0, 40 + rand() * 50));
  // whoever would walk across the street to the hills goes along the water instead: those who use its crosswalk are in streetLife.ts
  if (tee) for (const p of upAndDown) if (p.x > SQUARE.x0 && p.z < STREET_Z + 7 && p.to!.z > STREET_Z - 7) p.x = p.to!.x = SQUARE.x0 - 10.5;
  stage.people(upAndDown, 73);
}

type Corners = [Place, Place, Place, Place];

/** Curbstones on one side of the road (1 right, -1 left), from `from` to `to` along it. Where that `dips` for a crosswalk they're level with the road. */
function curbstones(sweep: Sweep, g: number, from: number, to: number, { dips = false, step = 3 } = {}) {
  const up = dips ? 0.03 : CURB_UP_M;
  sweep.carry(from, to, [[g * 3.5, 0.03], [g * 3.53, up], [g * 3.86, up], [g * 3.88, -0.1]], [CURB, CURB_TOP, CURB], step);
}
/** and the end of those beside such a dip */
function curbEnd(sweep: Sweep, g: number, at: number, y: number) {
  sweep.face(...([[3.53, 0.02], [3.86, 0.02], [3.53, CURB_UP_M], [3.86, CURB_UP_M]].map(([l, up]) => sweep.point(at, g * l, y + up)) as Corners), CURB);
}

/** The street the world's road to the hills leaves the town by, between two rows of houses. */
function hillStreet(stage: Stage, { side, corners, own, street }: Tee, lamp: (x: number, z: number) => void, tree: (x: number, z: number) => void) {
  const y = stage.o.lake.townY;
  const rand = rng(977);
  const { x0, x1, house: out } = STREET;
  const [z0, z1] = [STREET_Z - out, STREET_Z + out];
  const paving = new Kit();
  slab(paving, y, [x0, x1], [z0 - 1, z1 + 1], QUAY, -PAVING_M - 0.03);
  pave(paving, 'setts', PAVING, y - PAVING_M, [x0, x1], [z0 - 1, z1 + 1]);
  stage.put(paving.build(stage.closed), { casts: false });
  // clear of the backs of those on the promenade; their own are seen across the lawn from the square, and from over the promenade
  buildRow(stage, rand, [x0 + 1, z0], [x1 - 2, z0], { uphill: false, backs: true });
  buildRow(stage, rand, [x1 - 2, z1], [x0 + 1, z1], { uphill: false, backs: true });
  // round its two corners, level with the road at the crosswalk, and on to the end of the paving
  const sweep = new Sweep(corners[0]);
  for (const { at, g, long, sAt } of corners) {
    sweep.follow({ at });
    const dip = [-1, 1].map((e) => sAt(CROSSING_M + (e * DIP_M) / 2));
    [0, ...dip].forEach((from, i, all) => curbstones(sweep, g, from, all[i + 1] ?? long, { dips: i === 1, step: 0.7 }));
    for (const s of dip) curbEnd(sweep, g, s, y);
  }
  sweep.follow({ at: (d) => routeAt(side, d) });
  for (const g of [-1, 1]) for (let d = own; routeAt(side, d + 2).x < x1; d += 2) curbstones(sweep, g, d, d + 2);
  stage.put(sweep.build(stage.solid), { casts: false });
  // the lamps take turns here too
  for (let x = x0 + 8, g = 1; x < x1 - 4; x += LAMP_EVERY_M, g = -g) {
    const [{ z }, { z: far }] = [x, x + 13].map((at) => street(at - SQUARE.x0));
    lamp(x, z + g * LAMP_OUT_M);
    tree(x + 13, far + (Math.round(x / 26) % 2 ? 7 : -7));
  }
  const at = (x: number, z: number, dx: number): Person => ({ x, y: y - PAVING_M, z, ry: 0, to: { x: x + dx, y: y - PAVING_M, z }, speed: 1 + rand() * 0.5 });
  stage.people(Array.from({ length: 10 }, () => at(x0 + 4 + rand() * 50, STREET_Z + (rand() < 0.5 ? -9 : 9) + (rand() - 0.5), 25 + rand() * 20)), 74);
}

/** Low curbstones along both sides of the road, wherever it's a street, level with it at the crosswalks, and none across the mouth of another. */
function curbs(stage: Stage, tee?: Tee) {
  const { route, lake } = stage.o;
  const sweep = new Sweep({ at: (d) => routeAt(route, d) });
  const STEP = 3;
  const dips = crosswalksOf(route).filter((c) => c.at === 'town').map(({ d }) => [d - DIP_M / 2, d + DIP_M / 2]);
  const mouth = tee ? [tee.from, tee.to] : [];
  const stops = [...Array.from({ length: Math.ceil(route.lengthM / STEP) }, (_, i) => i * STEP), ...dips.flat(), ...mouth, route.lengthM].sort((a, b) => a - b);
  stops.slice(1).forEach((to, i) => {
    const d = stops[i];
    if ([d, to].some((at) => lake.town(stage.side(at, 0).x, stage.side(at, 0).z) > 0)) return;
    const open = d >= mouth[0] && to <= mouth[1];
    for (const g of [-1, 1]) if (!(open && g === tee!.sgn)) curbstones(sweep, g, d, to, { dips: dips.some(([a, b]) => d >= a && to <= b) });
  });
  for (const d of dips.flat()) for (const g of [-1, 1]) curbEnd(sweep, g, d, lake.townY);
  stage.put(sweep.build(stage.solid), { casts: false });
}

/** A row of houses from one corner to another, facing right as you go: `tall` is the share with four floors. There are others up the hill behind it, or their `backs` can be seen. */
function buildRow(stage: Stage, rand: () => number, [ax, az]: [number, number], [bx, bz]: [number, number], { tall = 0.35, uphill = true, backs = false }) {
  const { lake, dusk, ground } = stage.o;
  const len = Math.hypot(bx - ax, bz - az);
  const [ux, uz] = [(bx - ax) / len, (bz - az) / len];
  const ry = Math.atan2(-uz, ux);
  let houses = new Houses();
  let from = 0;
  // the last house, unless there's an alley after it: what the next one doesn't hide of its far side can be seen, and the other way round
  let last: Standing | undefined;
  const finish = (d: number) => {
    const mid = (from + d) / 2;
    stage.putHouses(houses, ax + ux * mid, az + uz * mid);
    from = d;
  };
  for (let d = 0; d < len - 5; ) {
    const into = d - from > ROW_M ? new Houses() : houses;
    const wide = Math.min(6.5 + rand() * 3.5, len - d);
    const [x, z] = [ax + ux * (d + wide / 2), az + uz * (d + wide / 2)];
    into.push(x, lake.townY, z, ry);
    const it = house(into, rand, dusk, { wide, deep: HOUSE_DEEP_M, floors: rand() < tall ? 4 : rand() < 0.6 ? 3 : 2, shop: rand() < 0.55, walls: TOWN_WALLS });
    into.pop();
    last?.side(1, it);
    it.side(-1, last);
    if (backs) it.back();
    if (into !== houses) finish(d);
    houses = into;
    if (uphill)
      for (const out of UPHILL_M) {
        if (rand() > 0.6) continue;
        const back = out + rand() * 6;
        const [hx, hz] = [x + uz * back, z - ux * back];
        if (stage.o.terrain.offOthers(hx, hz) < OFF_ROAD_M) continue;
        houses.push(hx, ground(hx, hz), hz, ry + (rand() - 0.5) * 0.3);
        hillHouse(houses, rand, { dusk, open: d < OPEN_END_M ? -1 : len - d < OPEN_END_M ? 1 : 0 });
        houses.pop();
      }
    // an alley now and then
    const alley = rand() < 0.1;
    if (alley || d + wide >= len - 5) it.side(1);
    last = alley ? undefined : it;
    d += wide + (alley ? 3.5 : 0.12);
  }
  finish(len);
}

/** on the far side of the square, its tower over all the roofs */
function church(h: Houses, y: number, dusk: boolean) {
  const { solid: k, fine } = h;
  const glass = { g: dusk ? h.lit : fine, window: dusk ? '#ffcf80' : '#5a7a9a' };
  const [stone, carved] = ['#d2c6ae', '#e9dfca'];
  h.push(2275, y, -634, 0);
  // the nave runs back from the square, like those of the village churches
  h.push(0, 0, -6, Math.PI / 2);
  building(k, glass.g, { w: 24, d: 11, h: 9, roofH: 6, kind: 'church', wall: '#efe6d6', roof: { of: 'clay', color: '#a14d38' }, stone, window: glass.window, door: false }, rng(3));
  h.pop();
  h.push(0, 0.4, 6.02, 0);
  portal(k, 2.4, 3.4, stone);
  h.pop();
  h.push(0, 8.2, 6.04, 0);
  rose(k, glass, 1.5, stone);
  h.pop();
  for (const s of [-1, 1]) {
    block(k, stone, 1.1, 11.5, 1.2, { x: s * 5.2, y: -3, z: 5.9 });
    k.add(SLAB, carved, { x: s * 5.2, y: 8.6, z: 6, rx: 0.5, sx: 1.3, sy: 0.18, sz: 1.5 });
  }

  // the tower: stone, with buttresses, a clock on each side, slats where the bells hang, and a green copper spire
  h.push(9, 0, 3, 0);
  block(k, stone, 6, 32, 6, { y: -3 });
  block(k, shade(stone, 0.88), 7, 5, 7, { y: -3 });
  for (const [at, wide] of [[2, 7.2], [11.6, 6.4], [19, 6.4]]) k.add(BOX, carved, { y: at, sx: wide, sy: 0.35, sz: wide });
  for (const a of [-1, 1]) for (const b of [-1, 1]) block(k, stone, 1.3, 21.4, 1.3, { x: a * 2.75, y: -3, z: b * 2.75 });
  for (let i = 0; i < 4; i++) {
    h.push(0, 0, 0, (i * Math.PI) / 2);
    h.push(0, 15.3, 3.02, 0);
    clock(k, dusk ? h.lit : k, 1.55, dusk ? '#ffe2a0' : '#f6f0df');
    h.pop();
    k.push(0, 20.6, 3);
    belfry(k, 2, 3.4, carved);
    k.pop();
    for (let x = -2.6; x <= 2.7; x += 1.04) k.add(SLAB, carved, { x, y: 28.2, z: 3.15, sx: 0.36, sy: 0.7, sz: 0.4 });
    if (i !== 2) {
      h.push(0, 7.6, 3.02, 0);
      pointed(k, glass, carved);
      h.pop();
    }
    h.pop();
  }
  k.add(BOX, carved, { y: 28.5, sx: 7.1, sy: 0.7, sz: 7.1 });
  spire(k, { of: 'metal', color: '#4f7f74' }, { wide: 6.8, h: 13, sides: 4, y: 29.2 });
  k.add(BOX, '#d4a73a', { y: 42, sx: 0.16, sy: 1.8, sz: 0.16 });
  k.add(BOX, '#d4a73a', { y: 42.9, sx: 0.95, sy: 0.16, sz: 0.16 });
  h.pop();
  h.pop();
}

/** a narrow window with a round top */
function pointed(k: Kit, { g, window }: { g: Kit; window: string }, trim: string) {
  pane(k, g, 0.9, 3, { window, trim, head: 'arch' });
}
