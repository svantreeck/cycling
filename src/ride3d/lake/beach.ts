/**
 * The beach on the south shore, and the row of hotels and cafés across the road from it. Everything is placed by how
 * far `along` the road from the middle of the beach it is, and how far `out` right of it, toward the water.
 */
import * as THREE from 'three/webgpu';
import { routeAt } from '../../game/routes';
import { lit, SPAN_M, type Facing } from '../coverings';
import { BLOB, BOX, CONE8, CYL8, Kit, LEAFY, pick, rng, SLAB, type Col } from '../kit';
import { gable, skirt, spire } from '../roofs';
import { Sweep } from '../sweep';
import { boat, HULLS, sailingBoat } from './boats';
import type { Person } from '../folk';
import { forBeach } from '../holidayClothes';
import { awning, door, lantern, pane, quoins, rose, shopFront } from '../openings';
import { block, drum } from '../walls';
import { AWNINGS, house, Houses } from './houses';
import { BOARDWALK, HOTELS_HALF_M, PARK_GATE } from './land';
import { planter } from './town';
import type { Stage } from '../stage';

export const BRIGHT = ['#e8483f', '#2f7fd0', '#f2b632', '#2fb0a8', '#e87aa4', '#f08a3c'];
const PASTEL = ['#f6d9c0', '#f4e3b4', '#cfe3df', '#f2c9c4', '#dfe6c8', '#fbf3e2'];
const WHITE = '#f6f1e4';
const PLANK = '#c79f6d';
const PALM_LEAVES = ['#4f9a45', '#5fae4c', '#3f8a40'];
const TURN = Math.PI * 2;
const CHILD = 0.68;
const BEAM = '#8a6a4c';
const BOARDS: Facing = { of: 'planks', color: '#c8aa80', across: true };
const EDGE: Facing = { of: 'planks', color: BEAM };
const CURBSTONE: Facing = { of: 'stone', color: '#c9bfac' };
const FLAGS: Facing = { of: 'flags', color: '#d3c8b2' };
const SETTS: Facing = { of: 'setts', color: '#a59a86' };
/** An outline carried along the road, `[right of the road, up from it]` (m), and what covers each side of it. */
type Outline = { line: [number, number][]; faces: Facing[] };
/** the boardwalk, from the road's edge to the sand: boards laid across it between two beams */
const WALK: Outline = {
  line: [[BOARDWALK.from, -1.4], [BOARDWALK.from, -0.05], [5.9, -0.05], [5.9, -0.1], [10.3, -0.12], [10.3, -0.07], [BOARDWALK.to, -0.07], [BOARDWALK.to, -2.4]],
  faces: [EDGE, EDGE, EDGE, BOARDS, EDGE, EDGE, EDGE],
};
/** paving on the other side, as far as `out` from the road: a curb, a band of setts and broad flagstones */
export const sidewalk = (out: number): Outline => ({
  line: [[-5.4, -1.4], [-5.4, 0], [-5.75, 0], [-5.75, -0.1], [-7.6, -0.11], [-out, -0.14], [-out, -2.4]],
  faces: [CURBSTONE, CURBSTONE, CURBSTONE, SETTS, FLAGS, CURBSTONE],
});
/** the paved front of the hotels goes this far back (m) */
const FRONT_M = 30;
/** steps go down from the boardwalk to the sand here: midway between two posts of its railing */
const STEPS = [-165, -105, -45, 21, 75, 165, PARK_GATE];
/** the railing's posts are this far apart (m) */
const POSTS_M = 6;
/** where the pier leaves the beach, and the volleyball court */
const PIER = 95;
const COURT = { along: -100, out: 32 };

interface Spot {
  x: number;
  y: number;
  z: number;
}

/** What the parts of the beach share. */
interface Shore {
  stage: Stage;
  rand: () => number;
  /** the way the road faces there: toward the water, for a thing's front (local +z) */
  lakeward: number;
  /** a spot on the ground, on the road's level (or `up` from it), and on the water */
  sand: (along: number, out: number) => Spot;
  paved: (along: number, out: number, up?: number) => Spot;
  afloat: (along: number, out: number, up?: number) => Spot;
  /** everyone on the sand and in the water, and those on the boardwalk, the pier and the front */
  list: Person[];
  passing: Person[];
  /** one mesh for all but the sunshades */
  kit: Kit;
  /** what's lit at dusk */
  lights: Kit;
}

export function buildBeach(stage: Stage) {
  const { route, lake, ground } = stage.o;
  const mid = routeAt(route, lake.beachD);
  // the road is straight along here
  const at = (along: number, out: number) => ({ x: mid.x + mid.dx * along - mid.dz * out, z: mid.z + mid.dz * along + mid.dx * out });
  const shore: Shore = {
    stage,
    rand: rng(347),
    lakeward: Math.atan2(-mid.dz, mid.dx),
    sand: (along, out) => {
      const { x, z } = at(along, out);
      return { x, y: ground(x, z), z };
    },
    paved: (along, out, up = -0.12) => ({ ...at(along, out), y: routeAt(route, lake.beachD + along).y + up }),
    afloat: (along, out, up = 0) => ({ ...at(along, out), y: lake.level + up }),
    list: [],
    passing: [],
    kit: new Kit(),
    lights: new Kit(),
  };
  boardwalk(shore);
  sunbathers(shore);
  volleyball(shore);
  huts(shore);
  bathers(shore);
  pier(shore);
  boats(shore);
  hotels(shore);
  stage.put(shore.kit.build(stage.solid));
  stage.putLights(shore.lights.build(stage.glow));
  stage.people([...forBeach(shore.list, 79), ...forBeach(shore.passing, 83, true)], 74);
}

/** Paving or planks along the road, from here to there from the middle of the beach, closed at both ends. */
export function deck(stage: Stage, a0: number, a1: number, { line, faces }: Outline) {
  const { route, lake } = stage.o;
  const sweep = new Sweep({ at: (d) => routeAt(route, d) });
  const [from, to] = [lake.beachD + a0, lake.beachD + a1];
  sweep.carry(from, to, line, faces, 5);
  for (const d of [from, to]) {
    const { y } = routeAt(route, d);
    const [near, far] = [line[0][0], line[line.length - 1][0]];
    const [a, b, c, e] = [[near, -2.4], [near, -0.1], [far, -0.12], [far, -2.4]].map(([l, up]) => sweep.point(d, l, y + up));
    sweep.face(a, e, b, c, faces[0]);
  }
  stage.put(sweep.build(stage.solid), { casts: false });
}

function boardwalk(shore: Shore) {
  const { kit, paved, sand, rand, passing, lakeward } = shore;
  deck(shore.stage, -BOARDWALK.half, BOARDWALK.half, WALK);
  const rail = (along: number, up: number) => {
    const p = paved(along, 10.42, up);
    return new THREE.Vector3(p.x, p.y, p.z);
  };
  const white = '#f3ecdd';
  const end = BOARDWALK.half - 3;
  for (let along = -end; along <= end; along += POSTS_M) {
    kit.add(BOX, white, { ...paved(along, 10.42), ry: lakeward, sx: 0.16, sy: 1.02, sz: 0.16 });
    kit.add(BOX, white, { ...paved(along, 10.42, 0.88), ry: lakeward, sx: 0.24, sy: 0.06, sz: 0.24 });
    // what the boardwalk stands on
    const { x, y, z } = paved(along, BOARDWALK.to + 0.04, -2.4);
    block(kit, '#7d5e41', 0.3, 2.3, 0.2, { x, y, z, ry: lakeward }, 'timber');
    if (along >= end || STEPS.includes(along + POSTS_M / 2)) continue;
    for (const [up, thick] of [[0.8, 0.1], [0.42, 0.07]]) kit.tube(BOX, white, rail(along, up), rail(along + POSTS_M, up), thick);
  }
  for (const along of STEPS) steps(shore, along);
  for (let along = -210; along <= 210; along += 30) if (Math.abs(along) > 12) palm(kit, rand, sand(along, 12.2), 6.5 + rand() * 2.5);
  for (let i = 0; i < 14; i++) {
    const along = -210 + rand() * 360;
    passing.push({ ...paved(along, 9), ry: 0, to: paved(along + 40 + rand() * 40, 9), speed: 1 + rand() * 0.5 });
  }
}

/** Wooden steps down to the sand, with a rail on either side. */
function steps({ kit, paved, sand, lakeward }: Shore, along: number) {
  const [top, foot] = [paved(along, BOARDWALK.to), sand(along, BOARDWALK.to + 2)];
  const [wide, tread] = [3.4, 0.36];
  const n = Math.max(1, Math.ceil((top.y - foot.y) / 0.19));
  kit.push(top.x, top.y, top.z, lakeward);
  for (let i = 1; i <= n; i++) block(kit, i % 2 ? '#b89062' : '#c29a6b', wide, 0.1, tread + 0.05, { y: -i * 0.19 - 0.06, z: (i - 0.5) * tread }, 'planks');
  const long = n * tread;
  for (const x of [-wide / 2, wide / 2]) {
    kit.tube(BOX, BEAM, new THREE.Vector3(x, -0.2, 0), new THREE.Vector3(x, -n * 0.19 - 0.15, long), 0.14);
    kit.add(BOX, '#f3ecdd', { x, y: -n * 0.19 - 0.4, z: long, sx: 0.13, sy: 1.25, sz: 0.13 });
    kit.tube(BOX, '#f3ecdd', new THREE.Vector3(x, 0.8, -0.2), new THREE.Vector3(x, 0.8 - n * 0.19, long), 0.1);
  }
  kit.pop();
}

/** a parasol's panels: one color, or white by turns */
export const panels = (color: Col, striped: boolean) => (striped ? (x: number, _: number, z: number) => (Math.floor((Math.atan2(x, z) / TURN + 1) * 8) % 2 ? '#fff8ea' : color) : color);

/** Parasols in loose rows, with towels, loungers and people under them. */
function sunbathers({ stage, sand, rand, lakeward, list }: Shore) {
  const shades = new Kit();
  let n = 0;
  for (let row = 0; row < 4; row++)
    for (let along = -205; along < 205; along += 11 + rand() * 7) {
      const out = 22 + row * 8 + (rand() - 0.5) * 4;
      const onCourt = Math.abs(along - COURT.along) < 18 && out < COURT.out + 12;
      if (onCourt || Math.abs(along - PIER) < 5 || rand() < 0.14) continue;
      const { x, y, z } = sand(along, out);
      shades.add(CYL8, '#f3ecdd', { x, y, z, sx: 0.08, sy: 2.3, sz: 0.08, rz: 0.08 });
      const striped = n++ % 5 < 2;
      shades.add(CONE8, panels(pick(rand, BRIGHT), striped), { x: x - 0.15, y: y + 1.95, z, rz: 0.08, sx: 2.9, sy: 0.7, sz: 2.9 });
      if (!striped) shades.add(CONE8, '#fff8ea', { x: x - 0.16, y: y + 2.22, z, rz: 0.08, sx: 1.75, sy: 0.46, sz: 1.75 });
      for (const side of [-1.3, 1.3]) {
        if (rand() < 0.15) continue;
        const p = sand(along + side, out + 0.4);
        const bed = rand() < 0.4;
        // lying as the sand does
        const falls = Math.atan2(sand(along + side, out - 0.5).y - sand(along + side, out + 1.3).y, 1.8);
        shades.push(p.x, p.y, p.z, lakeward, falls);
        if (bed) lounger(shades, BRIGHT[n % 6]);
        else towel(shades, pick(rand, BRIGHT));
        shades.pop();
        const y = p.y + (bed ? 0.28 : 0.04);
        const luck = rand();
        if (luck < 0.5) list.push({ ...sand(along + side, out - 0.35), y: y + 0.06, ry: lakeward, pose: 'lie' });
        else if (luck < 0.8) list.push({ ...p, y, ry: lakeward + (rand() - 0.5) * 0.6, pose: 'sit' });
      }
    }
  // too small to see from across the lake
  const { x, z } = sand(0, 0);
  stage.put(shades.build(stage.solid), { within: { x, z, m: 1100 } });
}

/** a slatted wooden one, with a towel over the head of it */
export function lounger(k: Kit, color: Col) {
  for (const x of [-0.36, 0.36]) for (const z of [-0.8, 0.8]) k.add(BOX, BEAM, { x, y: -0.15, z, sx: 0.09, sy: 0.34, sz: 0.09 });
  block(k, '#d9b98a', 0.85, 0.12, 2, { y: 0.18 }, 'planks');
  k.add(BOX, color, { y: 0.2, z: -0.72, sx: 0.88, sy: 0.12, sz: 0.5 });
}

/** with a white stripe near either end */
function towel(k: Kit, color: Col) {
  k.add(BOX, color, { y: -0.03, sx: 0.85, sy: 0.08, sz: 2 });
  for (const z of [-0.78, -0.62, 0.62, 0.78]) k.add(BOX, '#fff8ea', { y: -0.03, z, sx: 0.86, sy: 0.088, sz: 0.08 });
}

function volleyball({ kit, sand, rand, lakeward, list }: Shore) {
  const { along, out } = COURT;
  const net = sand(along, out);
  for (const e of [-4.6, 4.6]) kit.add(CYL8, '#6b4a33', { ...sand(along, out + e), sx: 0.14, sy: 2.7, sz: 0.14 });
  kit.push(net.x, net.y + 1.6, net.z, lakeward);
  for (const [y, high] of [[0, 0.1], [0.8, 0.12]]) kit.add(BOX, WHITE, { y, sx: 0.05, sy: high, sz: 9.2 });
  for (let y = 0.2; y < 0.75; y += 0.15) kit.add(BOX, '#5b5f66', { y, sx: 0.025, sy: 0.025, sz: 9.2 });
  for (let z = -4.5; z < 4.6; z += 0.2) kit.add(BOX, '#5b5f66', { y: 0.05, z, sx: 0.025, sy: 0.78, sz: 0.025 });
  kit.pop();
  kit.add(BLOB, '#f2d14a', { x: net.x + 2.4, y: net.y + 4, z: net.z + 1, sx: 0.45, sy: 0.45, sz: 0.45 });
  for (const [da, dout] of [[-3, -2.4], [-6, 2], [-2.5, 2.2], [3, -2], [6.4, 0.6], [2.6, 2.6]]) list.push({ ...sand(along + da, out + dout), ry: lakeward - Math.sign(da) * (Math.PI / 2), does: 'jump' });
  for (let i = 0; i < 7; i++) list.push({ ...sand(along - 6 + i * 2, out - 6.6 + rand()), ry: lakeward + (rand() - 0.5) * 0.8, pose: rand() < 0.5 ? 'sit' : undefined });
}

/** The lifeguard's chair, a row of beach huts, an ice-cream kiosk with its queue, and boards for hire. */
function huts(shore: Shore) {
  const { kit, sand, rand, lakeward, list } = shore;
  const chair = sand(30, 50);
  kit.push(chair.x, chair.y, chair.z, lakeward);
  lifeguard(kit);
  kit.pop();
  list.push({ ...chair, y: chair.y + 3.7, ry: lakeward, pose: 'sit', wears: 'lifeguard' });

  for (let i = 0; i < 11; i++) {
    const p = sand(142 + i * 5.2, 18);
    kit.push(p.x, p.y - 0.1, p.z, lakeward);
    hut(kit, BRIGHT[i % 6], BRIGHT[(i + 2) % 6]);
    kit.pop();
  }

  const spot = sand(-30, 17.5);
  kiosk(shore, spot);
  for (let i = 0; i < 7; i++) list.push({ ...sand(-30 + (rand() - 0.5) * 0.7, 20.6 + i * 1.05), ry: lakeward + Math.PI, size: rand() < 0.35 ? CHILD : 1 });

  for (let i = 0; i < 9; i++) {
    const p = sand(62 + i * 1.5, 19);
    kit.push(p.x, p.y + 1.1, p.z, lakeward, -0.25);
    kit.add(BLOB, BRIGHT[i % 6], { sx: 0.75, sy: 2.7, sz: 0.14 });
    // a stripe down the middle, or a band round it
    if (i % 2) kit.add(BLOB, WHITE, { sx: 0.16, sy: 2.66, sz: 0.17 });
    else kit.add(BLOB, WHITE, { y: 0.35, sx: 0.72, sy: 0.5, sz: 0.17 });
    kit.pop();
  }
}

function lifeguard(k: Kit) {
  for (const x of [-0.9, 0.9]) for (const z of [-0.9, 0.9]) block(k, WHITE, 0.18, 3, 0.18, { x, y: -0.3, z }, 'timber');
  for (const e of [-0.9, 0.9]) {
    k.tube(BOX, WHITE, new THREE.Vector3(e, 0.2, -0.9), new THREE.Vector3(e, 2.5, 0.9), 0.09);
    k.tube(BOX, WHITE, new THREE.Vector3(-0.9, 0.2, e), new THREE.Vector3(0.9, 2.5, e), 0.09);
  }
  block(k, '#e6d6b8', 2.4, 0.14, 2.4, { y: 2.6 }, 'planks');
  block(k, BRIGHT[0], 2, 1.1, 1.2, { y: 2.7, z: -0.5 }, 'planks');
  for (const x of [-1.1, 1.1]) for (const z of [-1, 0.9]) k.add(BOX, WHITE, { x, y: 2.7, z, sx: 0.1, sy: 2, sz: 0.1 });
  k.push(0, 5, -1.45);
  awning(k, 2.7, 2.9, [BRIGHT[0], '#fff8ea'], 0.12);
  k.pop();
  // a ladder up the back, and a lifebelt
  for (let y = 0.3; y < 2.6; y += 0.38) k.add(BOX, WHITE, { y, z: -1.02, sx: 0.7, sy: 0.07, sz: 0.07 });
  for (const x of [-0.38, 0.38]) k.add(BOX, WHITE, { x, y: -0.2, z: -1.02, sx: 0.08, sy: 3.8, sz: 0.08 });
  k.add(BELT, (x, y) => (Math.floor((Math.atan2(y, x) / TURN + 1) * 8 + 0.5) % 2 ? BRIGHT[5] : WHITE), { x: 1.02, y: 1.9, z: 0, ry: Math.PI / 2 });
}
const BELT = new THREE.TorusGeometry(0.34, 0.1, 6, 16);

/** A beach hut on short stilts: painted boards with white corners, a shingle roof, and steps to its door (+z). */
function hut(k: Kit, color: Col, other: Col) {
  const wall: Facing = { of: 'planks', color };
  for (const x of [-1.3, 1.3]) for (const z of [-1.3, 1.3]) k.add(BOX, BEAM, { x, y: -0.8, z, sx: 0.24, sy: 1.1, sz: 0.24 });
  block(k, '#b89062', 3.4, 0.14, 4.1, { y: 0.22, z: 0.35 }, 'planks');
  block(k, color, 3, 2.3, 3, { y: 0.34 }, 'planks');
  for (const x of [-1.5, 1.5]) for (const z of [-1.5, 1.5]) k.add(BOX, WHITE, { x, y: 0.34, z, sx: 0.16, sy: 2.3, sz: 0.16 });
  k.push(0, 0, 0, Math.PI / 2);
  gable(k, { of: 'shake', color: '#c9bda6' }, { w: 3, d: 3, h: 1.15, y: 2.62, over: 0.28, eaves: 0.3, trim: WHITE, wall });
  k.pop();
  k.push(0, 0.36, 1.5);
  door(k, 1, 1.95, other, '#b89062', WHITE);
  k.pop();
  // a round window at the back, toward the road, and one over the door
  for (const e of [-1, 1]) {
    k.push(0, e > 0 ? 2.95 : 1.75, e * 1.51, e > 0 ? 0 : Math.PI);
    rose(k, { g: k, window: '#4a6478' }, e > 0 ? 0.24 : 0.4, WHITE);
    k.pop();
  }
  block(k, '#b89062', 1.5, 0.12, 0.4, { y: 0, z: 2.55 }, 'planks');
}

/** Pink boards under a striped awning, and a giant cone on the roof. It serves toward the lake. */
function kiosk({ stage, kit, lights, lakeward }: Shore, { x, y, z }: Spot) {
  const { dusk } = stage.o;
  const [wide, deep, high] = [4.6, 3, 2.75];
  for (const k of [kit, lights]) k.push(x, y, z, lakeward);
  block(kit, '#d8cbb4', wide + 0.2, 0.9, deep + 0.2, { y: -0.6 });
  block(kit, '#f8b9ce', wide, high - 0.2, deep, { y: 0.2 }, 'planks');
  for (const e of [-1, 1]) for (const f of [-1, 1]) kit.add(BOX, WHITE, { x: (e * wide) / 2, y: 0.3, z: (f * deep) / 2, sx: 0.18, sy: high - 0.3, sz: 0.18 });
  block(kit, WHITE, wide + 0.8, 0.22, deep + 0.7, { y: high }, 'planks');
  kit.add(BOX, BRIGHT[3], { y: high + 0.22, sx: wide + 0.4, sy: 0.1, sz: deep + 0.3 });
  // the hatch, its counter, and the tubs in it
  kit.push(0, 1.72, deep / 2);
  if (dusk) lights.push(0, 1.72, deep / 2);
  pane(kit, dusk ? lights : kit, 3.4, 1.15, { window: dusk ? '#ffd27a' : '#39435c', trim: WHITE });
  if (dusk) lights.pop();
  kit.pop();
  block(kit, '#e6d6b8', 3.9, 0.1, 0.55, { y: 1.02, z: deep / 2 + 0.26 }, 'planks');
  kit.push(0, 2.62, deep / 2 + 0.1);
  awning(kit, 4.6, 1.6, [BRIGHT[0], '#fff8ea'], 0.3);
  kit.pop();
  // waffle, and two scoops
  const cone = new THREE.ConeGeometry(0.5, 1.7, 12);
  const uv = cone.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.75, uv.getY(i) * 0.4);
  const waffle: Facing = { of: 'setts', color: '#e0a65a' };
  kit.cover('setts', cone, lit(waffle), { y: 3.85, rx: Math.PI });
  kit.add(LEAFY, '#fff4e0', { y: 4.85, sx: 1.3, sy: 1.15, sz: 1.3 });
  kit.add(LEAFY, '#f3a3bb', { y: 5.5, sx: 1.1, sy: 1, sz: 1.1 });
  kit.add(BLOB, BRIGHT[0], { y: 6.05, sx: 0.28, sy: 0.28, sz: 0.28 });
  for (const k of [kit, lights]) k.pop();
  board(stage, 'ICE CREAM', '#c2456b', '#fff8ea', 3.6, { x: x - Math.sin(lakeward) * (deep / 2 + 0.06), y: y + 1.75, z: z - Math.cos(lakeward) * (deep / 2 + 0.06) }, lakeward + Math.PI);
}

/** a painted board with a word on it, `wide` meters, facing `ry` */
export function board(stage: Stage, says: string, back: string, ink: string, wide: number, { x, y, z }: Spot, ry: number) {
  const map = stage.picture(1024, 256, (g) => {
    g.fillStyle = back;
    g.fillRect(0, 0, 1024, 256);
    g.strokeStyle = g.fillStyle = ink;
    g.lineWidth = 10;
    g.strokeRect(22, 22, 980, 212);
    g.font = "700 148px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(says, 512, 136, 900);
  });
  map.anisotropy = 4;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide / 4), new THREE.MeshLambertMaterial({ map }));
  sign.position.set(x, y, z);
  sign.rotation.y = ry;
  sign.receiveShadow = !stage.o.low;
  stage.group.add(sign);
}

/** Children at the water's edge, people walking along it, and swimmers, with a raft and a line of buoys. */
function bathers({ kit, sand, afloat, rand, lakeward, list }: Shore) {
  for (let i = 0; i < 12; i++) list.push({ ...sand(-190 + rand() * 380, 55 + rand() * 4), ry: rand() * TURN, size: 0.62 + rand() * 0.12, does: rand() < 0.6 ? 'jump' : undefined });
  for (let i = 0; i < 12; i++) {
    const along = -200 + rand() * 330;
    list.push({ ...sand(along, 55 + rand() * 3), ry: 0, to: sand(along + 35 + rand() * 40, 56), speed: 0.8 + rand() * 0.5 });
  }
  for (let i = 0; i < 30; i++) list.push({ ...afloat(-180 + rand() * 330, 66 + rand() ** 1.5 * 34), ry: rand() * TURN, pose: 'swim' });

  block(kit, '#d8b27c', 6, 0.4, 5, { ...afloat(-55, 92, 0.1), ry: lakeward }, 'planks');
  for (let i = 0; i < 4; i++) list.push({ ...afloat(-55 + (rand() - 0.5) * 4, 92 + (rand() - 0.5) * 3, 0.5), ry: rand() * TURN, pose: rand() < 0.4 ? 'sit' : undefined, does: rand() < 0.5 ? 'jump' : undefined });
  for (let i = 0; i <= 32; i++) {
    const along = -215 + i * 9;
    // curving in to the beach at both ends
    const out = 110 - Math.max(0, Math.abs(along + 67) - 138) * 3;
    kit.add(BLOB, i % 2 ? WHITE : BRIGHT[0], { ...afloat(along, out, 0.1), sx: 0.8, sy: 0.7, sz: 0.8 });
  }
}

/** Out over the water with a pavilion on the end, boats tied up along it and people strolling and sitting there. */
function pier({ stage, kit, lights, afloat, rand, lakeward, passing }: Shore) {
  const UP = 1.35;
  const p = afloat(PIER, 88);
  const { dusk } = stage.o;
  for (const k of [kit, lights]) k.push(p.x, p.y, p.z, lakeward);
  block(kit, PLANK, 3.2, 0.25, 74, { y: 1.1 }, 'planks');
  block(kit, PLANK, 14, 0.25, 9, { y: 1.1, z: 40 }, 'planks');
  // beams along the edges, and what it stands on
  for (const x of [-1.6, 1.6]) kit.add(BOX, BEAM, { x, y: 0.98, z: -0.7, sx: 0.16, sy: 0.46, sz: 72.6 });
  for (const x of [-7, 7]) kit.add(BOX, BEAM, { x, y: 0.98, z: 40, sx: 0.16, sy: 0.46, sz: 9.16 });
  for (const z of [35.5, 44.5]) for (const x of z < 40 ? [-4.35, 4.35] : [0]) kit.add(BOX, BEAM, { x, y: 0.98, z, sx: z < 40 ? 5.3 : 14, sy: 0.46, sz: 0.16 });
  for (let z = -34; z < 44; z += 6) for (const x of [-1.45, 1.45]) block(kit, '#7d5e41', 0.32, 5.1, 0.32, { x, y: -3.6, z }, 'timber');
  for (const x of [-6.7, 6.7]) for (const z of [36, 40, 44]) block(kit, '#7d5e41', 0.32, 5.1, 0.32, { x, y: -3.6, z }, 'timber');
  for (const k of [kit, lights]) k.push(0, UP, 40);
  pavilion(kit, dusk ? lights : kit, dusk);
  for (const k of [kit, lights]) {
    k.pop();
    k.pop();
  }
  for (let i = 0; i < 8; i++) passing.push({ ...afloat(PIER - 1 + rand() * 2, 56 + rand() * 10, UP), ry: 0, to: afloat(PIER - 1 + rand() * 2, 90 + rand() * 28, UP), speed: 0.9 + rand() * 0.4 });
  for (let i = 0; i < 5; i++) passing.push({ ...afloat(PIER - 5 + rand() * 10, 131, UP), ry: lakeward, pose: 'sit' });
  for (let out = 66; out < 120; out += 8)
    for (const side of [-1, 1]) if (rand() < 0.75) boat(kit, { ...afloat(PIER + side * 4.6, out), ry: lakeward + (Math.PI / 2) * side, long: 5.5 + rand() * 1.5, hull: pick(rand, HULLS), near: true });
}

/** Eight sides of white boards with windows, a door toward the beach, and a blue roof with a flag on it. */
function pavilion(k: Kit, g: Kit, dusk: boolean) {
  const [wide, high] = [5, 2.5];
  drum(k, '#fff8ea', wide, high, { ry: Math.PI / 8 }, wide, 8, 'planks');
  const face = (wide / 2) * Math.cos(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const [a, corner] = [(i / 8) * TURN, ((i + 0.5) / 8) * TURN];
    k.add(BOX, '#e3d8c2', { x: (Math.sin(corner) * wide) / 2, z: (Math.cos(corner) * wide) / 2, ry: corner, sx: 0.2, sy: high, sz: 0.14 });
    const [x, z] = [Math.sin(a) * face, Math.cos(a) * face];
    const up = i === 4 ? 0 : 1.35;
    for (const kit of new Set([k, g])) kit.push(x, up, z, a);
    if (i === 4) door(k, 0.95, 2, BRIGHT[1], BEAM, WHITE);
    else pane(k, g, 1.05, 1.25, { window: dusk ? '#ffd27a' : '#4a6478', trim: '#e3d8c2' });
    for (const kit of new Set([k, g])) kit.pop();
  }
  k.push(0, high, 0, Math.PI / 8);
  k.add(new THREE.CylinderGeometry(3.3, 3.3, 0.16, 8), WHITE);
  spire(k, { of: 'shake', color: BRIGHT[1] }, { wide: 6.7, h: 1.9, sides: 8, y: 0.08 });
  k.pop();
  k.add(CYL8, WHITE, { y: high + 1.8, sx: 0.08, sy: 1.7, sz: 0.08 });
  k.add(BOX, BRIGHT[0], { x: 0.42, y: high + 2.9, sx: 0.8, sy: 0.5, sz: 0.03 });
}

/** Pedalos and paddle boards close in, and a crowd of sails beyond. */
function boats({ stage, kit, afloat, rand, list }: Shore) {
  const { lake, low } = stage.o;
  for (let i = 0; i < 9; i++) {
    const p = afloat(-230 + i * 58 + rand() * 20, 122 + rand() * 30);
    if (i % 3 === 2) {
      kit.add(BLOB, pick(rand, BRIGHT), { ...p, y: p.y + 0.1, ry: rand() * 3, sx: 0.9, sy: 0.24, sz: 3.6 });
      list.push({ ...p, y: p.y + 0.2, ry: rand() * TURN });
      continue;
    }
    const ry = rand() * TURN;
    kit.push(p.x, p.y, p.z, ry);
    for (const x of [-0.8, 0.8]) kit.add(BOX, pick(rand, BRIGHT), { x, sx: 0.6, sy: 0.6, sz: 3.6 });
    kit.add(BOX, WHITE, { y: 0.5, sx: 2, sy: 0.3, sz: 2 });
    kit.pop();
    // side by side, facing forwards
    for (const x of [-0.45, 0.45]) list.push({ x: p.x + Math.cos(ry) * x, y: p.y + 0.8, z: p.z - Math.sin(ry) * x, ry, pose: 'sit' });
  }
  for (let i = 0, n = 0; i < 300 && n < (low ? 18 : 34); i++) {
    const at = afloat((rand() - 0.5) * 760, 160 + rand() ** 1.3 * 330);
    if (lake.edge(at.x, at.z) > -60) continue;
    n++;
    sailingBoat(kit, rand, at);
  }
}

/** A small hotel, guest houses, cafés and shops, set back behind a paved front. */
function hotels(shore: Shore) {
  const { stage, kit, paved, rand, lakeward, passing } = shore;
  const { dusk } = stage.o;
  deck(stage, -HOTELS_HALF_M, HOTELS_HALF_M, sidewalk(FRONT_M));
  const row = new Houses();
  const HOUSES: [along: number, wide: number, floors: number, shop: boolean][] = [
    [-112, 11, 2, true],
    [-96, 9, 3, false],
    [-78, 10, 2, true],
    [48, 10, 2, true],
    [66, 9, 3, false],
    [84, 11, 3, true],
    [108, 10, 2, false],
  ];
  for (const [along, wide, floors, shop] of HOUSES) {
    const p = paved(along, -15.5, -0.15);
    row.push(p.x, p.y, p.z, lakeward);
    const it = house(row, rand, dusk, { wide, deep: 10, floors, shop, walls: PASTEL });
    row.pop();
    for (const e of [-1, 1] as const) it.side(e);
  }
  const h = paved(-14, -17, -0.15);
  row.push(h.x, h.y, h.z, lakeward);
  hotel(row, rand, dusk);
  row.pop();
  hotelSign(stage, h, lakeward);
  const over = { x: h.x + Math.sin(lakeward) * ENTRY.out, y: h.y + 3.3, z: h.z + Math.cos(lakeward) * ENTRY.out };
  board(stage, 'SILVERMERE', '#2f6470', '#ffe9b8', 3, over, lakeward);
  const mid = paved(0, 0);
  stage.putHouses(row, mid.x, mid.z);

  for (const along of [-60, -45, 22, 34, 120]) {
    const p = paved(along, -11, -0.15);
    kit.push(p.x, p.y, p.z, lakeward);
    planter(kit, rng(Math.abs(along)), 0, 0, 0);
    kit.pop();
    palm(kit, rand, { ...p, y: p.y + 0.5 }, 6 + rand() * 2);
  }
  // café tables out front, in two groups, and people at them
  for (let i = 0; i < 8; i++) {
    const p = paved(-122 + (i % 4) * 5 + (i > 3 ? 160 : 0), -11.5, -0.15);
    kit.add(CYL8, '#f3ecdd', { ...p, y: p.y + 0.72, sx: 1.2, sy: 0.08, sz: 1.2 });
    kit.add(CYL8, '#8a8276', { ...p, sx: 0.1, sy: 2.5, sz: 0.1 });
    kit.add(CONE8, BRIGHT[i % 6], { ...p, y: p.y + 2.2, sx: 3, sy: 0.7, sz: 3 });
    for (let j = 0; j < 3; j++) {
      const a = j * 2.1 + i;
      const [x, z] = [Math.cos(a), Math.sin(a)];
      passing.push({ x: p.x + x * 1.2, y: p.y + 0.4, z: p.z + z * 1.2, ry: Math.atan2(-x, -z), pose: 'sit' });
    }
  }
  for (let i = 0; i < 10; i++) {
    const along = -115 + rand() * 170;
    passing.push({ ...paved(along, -9.6, -0.15), ry: 0, to: paved(along + 30 + rand() * 30, -9.6, -0.15), speed: 1 + rand() * 0.4 });
  }
}

const HOTEL = { wide: 30, floors: 4, floorM: 3.3 };
/** the porch over its door: how far out it goes, and half how wide it is (m) */
const ENTRY = { out: 4.62, half: 4.6 };

/** Three floors of balconies over a lobby. The middle of its front is at the frame's origin, and it faces +z. */
function hotel(h: Houses, rand: () => number, dusk: boolean) {
  const { solid, lit, fine } = h;
  const { wide, floors, floorM } = HOTEL;
  const glass = '#4a6478';
  block(solid, '#fbf3e2', wide, 3 + floors * floorM, 13, { y: -3, z: -6.5 }, 'plaster');
  block(solid, '#c9bda4', wide + 0.1, floorM + 2.8, 13.1, { y: -3, z: -6.5 });
  // windows up its ends, and stone at the corners
  for (const e of [-1, 1] as const) {
    h.push((e * wide) / 2, 0, -6.5, (e * Math.PI) / 2);
    for (let floor = 1; floor < floors; floor++)
      for (const x of [-4.2, -1.4, 1.4, 4.2]) {
        const on = dusk && (floor * 7 + Math.round(x)) % 3 === 0;
        h.push(x, floor * floorM + 1.5, 0, 0);
        pane(fine, on ? lit : fine, 1.1, 1.6, { window: on ? '#ffd27a' : glass, trim: WHITE, shutters: '#5f9aa8', head: 'lintel' });
        h.pop();
      }
    h.pop();
    fine.push((e * wide) / 2, floorM, 0);
    quoins(fine, (floors - 1) * floorM - 0.1, '#e9dcc0', e);
    fine.pop();
  }
  // a carved cornice, and a skirt of tiles round a flat roof
  const top = floors * floorM;
  solid.add(BOX, '#efe2c8', { y: top - 0.1, z: -5.8, sx: wide + 0.7, sy: 0.35, sz: 15.5 });
  for (let i = 0; i < 38; i++) fine.add(SLAB, '#efe2c8', { x: -wide / 2 + 0.4 + i * 0.79, y: top - 0.28, z: 1.72, sx: 0.24, sy: 0.32, sz: 0.36 });
  skirt(solid, { of: 'clay', color: '#c0654a' }, { w: wide + 1, d: 15.8, h: 1.1, inset: 1.9, y: top + 0.25, z: -5.8 });
  solid.add(BOX, '#d8cbb4', { y: top + 1.15, z: -5.8, sx: wide - 2.7, sy: 0.2, sz: 12.1 });
  // what holds up its name
  for (const y of [1.55, 2.75]) fine.add(BOX, '#4a5058', { y: top + y, z: 0, sx: 19, sy: 0.08, sz: 0.08 });
  for (let x = -9; x <= 9; x += 3) fine.add(BOX, '#4a5058', { x, y: top + 1.3, z: 0, sx: 0.09, sy: 1.9, sz: 0.09 });
  for (let floor = 1; floor < floors; floor++) {
    const y = floor * floorM;
    solid.add(BOX, '#efe2c8', { y: y - 0.2, z: 0.8, sx: wide - 1, sy: 0.2, sz: 1.7 });
    // panels between white posts, under a rail
    solid.add(BOX, '#7fb7c4', { y: y + 0.08, z: 1.6, sx: wide - 1, sy: 0.7, sz: 0.05 });
    fine.add(SLAB, WHITE, { y: y + 0.93, z: 1.6, sx: wide - 0.9, sy: 0.09, sz: 0.14 });
    for (let i = 0; i <= 21; i++) fine.add(BOX, WHITE, { x: -wide / 2 + 0.55 + (i * (wide - 1.1)) / 21, y, z: 1.6, sx: 0.09, sy: 0.92, sz: 0.1 });
    for (let i = 0; i < 7; i++) {
      const x = -wide / 2 + 2.6 + i * 4.13;
      const on = dusk && rand() < 0.55;
      h.push(x, y + 1.2, 0, 0);
      pane(fine, on ? lit : fine, 1.8, 2.2, { window: on ? '#ffd27a' : glass, trim: WHITE });
      h.pop();
      fine.add(BOX, WHITE, { x: x + 2.06, y, z: 0.8, sx: 0.12, sy: 2.6, sz: 1.6 });
      if (rand() < 0.3) fine.add(BOX, pick(rand, AWNINGS), { x, y: y + 2.45, z: 0.8, rx: 0.3, sx: 2.4, sy: 0.08, sz: 1.5 });
    }
  }
  // a row of tall windows, but for the middle, where the way in is
  for (let i = 0; i < 6; i++) {
    if (i === 2 || i === 3) continue;
    h.push(-12 + i * 4.8, 0.05, 0.05, 0);
    shopFront(fine, dusk ? lit : fine, 3.7, 2.85, '#3f7f8c', dusk ? '#ffcf80' : glass);
    h.pop();
  }
  entrance(h, dusk);
}

/** The way in: steps with a carpet up them, glass doors in a stone frame, and a porch on columns with the hotel's name. */
function entrance(h: Houses, dusk: boolean) {
  const { solid, lit, fine } = h;
  const { out, half } = ENTRY;
  const g = dusk ? lit : fine;
  const window = dusk ? '#ffd68c' : '#5c7d92';
  const [stone, frame] = ['#efe2c8', '#2f6470'];
  // two broad steps, and the floor of the porch
  const floor = 0.36;
  block(solid, '#d3c8b2', half * 2 + 1, 1.18, out + 0.8, { y: -1, z: (out + 0.8) / 2 }, 'flags');
  block(solid, '#dcd2bd', half * 2, 1.36, out + 0.1, { y: -1, z: (out + 0.1) / 2 }, 'flags');
  fine.add(BOX, '#a8323a', { y: floor, z: out / 2, sx: 2, sy: 0.02, sz: out + 0.12 });
  fine.add(BOX, '#a8323a', { y: 0.18, z: out + 0.42, sx: 2, sy: 0.02, sz: 0.72 });
  fine.add(BOX, '#a8323a', { y: 0.18, z: out + 0.11, sx: 2, sy: 0.2, sz: 0.02 });
  fine.add(BOX, '#a8323a', { y: 0, z: out + 0.81, sx: 2, sy: 0.2, sz: 0.02 });

  // a pair of doors, with a tall light on either side and more over them
  h.push(0, floor, 0.06, 0);
  solid.add(BOX, stone, { sx: 7.2, sy: 2.72, sz: 0.16 });
  fine.add(BOX, frame, { z: 0.06, sx: 6.7, sy: 2.52, sz: 0.16 });
  const glaze = (x: number, y: number, w: number, tall: number) => g.add(SLAB, window, { x, y, z: 0.15, sx: w, sy: tall, sz: 0.02 });
  for (const e of [-1, 1]) {
    glaze(e * 0.62, 1.1, 1.02, 1.75);
    glaze(e * 2.3, 1.1, 1.7, 1.75);
    glaze(e * 0.62, 2.24, 1.02, 0.34);
    glaze(e * 2.3, 2.24, 1.7, 0.34);
    fine.add(SLAB, frame, { x: e * 2.3, y: 1.1, z: 0.17, sx: 0.07, sy: 1.8, sz: 0.06 });
    // brass handles and foot plates
    fine.add(SLAB, '#d4a73a', { x: e * 0.2, y: 1.12, z: 0.24, sx: 0.06, sy: 0.75, sz: 0.07 });
    fine.add(SLAB, '#d4a73a', { x: e * 0.62, y: 0.3, z: 0.17, sx: 1.02, sy: 0.16, sz: 0.03 });
    h.push(e * 3.95, 1.75, 0, 0);
    lantern(fine, g, dusk ? '#ffdf9a' : '#e9e2cc');
    h.pop();
  }
  h.pop();

  // the porch
  for (const x of [-half + 0.35, -1.9, 1.9, half - 0.35]) {
    solid.add(BOX, stone, { x, y: floor, z: out - 0.45, sx: 0.6, sy: 0.3, sz: 0.6 });
    solid.add(CYL8, WHITE, { x, y: floor + 0.3, z: out - 0.45, sx: 0.36, sy: 2.2, sz: 0.36 });
    solid.add(BOX, stone, { x, y: 2.8, z: out - 0.45, sx: 0.56, sy: 0.16, sz: 0.56 });
  }
  block(solid, '#f6ead4', half * 2, 0.62, out - 0.1, { y: 2.95, z: (out - 0.1) / 2 }, 'plaster');
  solid.add(BOX, stone, { y: 3.57, z: out / 2, sx: half * 2 + 0.3, sy: 0.14, sz: out + 0.15 });
  if (dusk) for (const x of [-3, 0, 3]) lit.add(BOX, '#ffe2a0', { x, y: 2.9, z: 2.2, sx: 0.5, sy: 0.06, sz: 0.5 });
  // clipped trees in pots on either side of the steps
  for (const x of [-half - 1.1, half + 1.1]) {
    block(solid, '#b9ae99', 0.9, 0.7, 0.9, { x, z: out });
    solid.add(BOX, stone, { x, y: 0.7, z: out, sx: 1.02, sy: 0.1, sz: 1.02 });
    solid.add(CYL8, '#6b4f3a', { x, y: 0.75, z: out, sx: 0.12, sy: 0.6, sz: 0.12 });
    solid.add(LEAFY, '#4a8443', { x, y: 1.7, z: out, sx: 1.05, sy: 1.05, sz: 1.05 });
    solid.add(LEAFY, '#549049', { x, y: 2.45, z: out, sx: 0.66, sy: 0.66, sz: 0.66 });
  }
}

/** its name, standing on the roof */
function hotelSign(stage: Stage, { x, y, z }: Spot, ry: number) {
  const map = stage.picture(1024, 128, (g) => {
    g.fillStyle = stage.o.dusk ? '#ffe2a0' : '#c2543f';
    g.font = "700 96px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('HOTEL SILVERMERE', 512, 68);
  });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(20, 2.5), new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide }));
  sign.position.set(x + Math.sin(ry) * 0.2, y + HOTEL.floors * HOTEL.floorM + 2.55, z + Math.cos(ry) * 0.2);
  sign.rotation.y = ry;
  stage.group.add(sign);
}

/** a palm's trunk, `high` meters tall and leaning toward +x, more so further up, with the stumps of old fronds round it */
function trunk(high: number) {
  const g = new THREE.CylinderGeometry(0.15, 0.24, high, 8, 5, true).translate(0, high / 2, 0);
  const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
  for (let i = 0; i < p.count; i++) {
    const u = p.getY(i) / high;
    p.setX(i, p.getX(i) + u * u * PALM_LEAN_M);
    // the picture's shingles, wrapped once round
    uv.setXY(i, uv.getX(i), (p.getY(i) * 2.2) / SPAN_M);
  }
  return g;
}
const PALM_LEAN_M = 1.3;
const BARK: Facing = { of: 'shake', color: '#a5845c' };

/** A palm `high` meters tall, leaning a little, with a crown of fronds. */
export function palm(k: Kit, rand: () => number, { x, y, z }: Spot, high: number) {
  const lean = rand() * TURN;
  k.push(x, y - 0.2, z, -lean);
  k.cover(BARK.of, trunk(high), lit(BARK));
  k.push(PALM_LEAN_M, high, 0);
  k.add(BLOB, '#7f9a45', { y: -0.05, sx: 0.55, sy: 0.6, sz: 0.55 });
  for (let i = 0; i < 3; i++) k.add(BLOB, '#6b4a2c', { x: Math.cos(i * 2.1) * 0.3, y: -0.25, z: Math.sin(i * 2.1) * 0.3, sx: 0.32, sy: 0.36, sz: 0.32 });
  for (let i = 0; i < 8; i++) k.add(FROND, pick(rand, PALM_LEAVES), { ry: -(i / 8) * TURN });
  // younger ones stand up in the middle
  for (let i = 0; i < 5; i++) k.add(FROND, '#74b552', { ry: -((i + 0.5) / 5) * TURN, rz: 0.55, sx: 0.72, sy: 0.8, sz: 0.72 });
  k.pop();
  k.pop();
}

/** One frond, reaching out along +x: up a little, then drooping, with narrow leaves hanging to either side of its rib. */
const FROND = (() => {
  const rib = (u: number) => [3.2 * u, 2.3 * u - 2.9 * u * u] as const;
  const pos: number[] = [];
  const LEAVES = 11;
  for (let i = 0; i < LEAVES; i++) {
    const [u, on] = [0.1 + (i / LEAVES) * 0.88, 0.075];
    const [[ax, ay], [bx, by]] = [rib(u), rib(u + on)];
    const long = 0.95 * Math.sin(Math.PI * (0.2 + 0.72 * u));
    for (const e of [-1, 1]) pos.push(ax, ay, 0, bx, by, 0, bx + 0.4 * long, by - 0.42 * long, e * long);
  }
  for (let i = 0; i < 5; i++) {
    const [[ax, ay], [bx, by]] = [rib(i / 5), rib((i + 1) / 5)];
    const [a, b] = [0.06 - i * 0.009, 0.051 - i * 0.009];
    pos.push(ax, ay + 0.02, -a, ax, ay + 0.02, a, bx, by + 0.02, -b, ax, ay + 0.02, a, bx, by + 0.02, b, bx, by + 0.02, -b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
})();
