/**
 * The footbridge from the hotel to the beach: timber with white rails like the boardwalk's, over the road and the
 * boardwalk, with stairs down either side of the road. Everything is placed from the middle of the road under it: x along
 * the road, y up from it, and z out toward the water.
 */
import * as THREE from 'three/webgpu';
import { routeAt } from '../../game/routes';
import { lit, type Facing } from '../coverings';
import type { Person } from '../folk';
import { forBeach } from '../holidayClothes';
import { BLOB, BOX, Kit, SLAB } from '../kit';
import { LAMPPOST } from '../lights';
import type { Stage } from '../stage';
import { block, fitted } from '../walls';
import { board } from './beach';

/** along the road from the middle of the beach: beside the hotel's porch, before the crowd at the sprint's finish (m) */
export const FOOTBRIDGE = -20;
/** the boards are this high over the road at their ends, and rise by so much toward its middle (m) */
export const DECK = { up: 4.95, rise: 0.45, half: 1, thick: 0.5 };
/** its two sets of stairs: where across the road they are, how wide, and which way they go down */
export const STAIRS = { paved: { z: -6.8, wide: 1.7, dir: -1 }, sand: { z: 12.3, wide: 1.8, dir: 1 } } as const;
/** the legs on either side of the road (m) */
export const LEGS = { left: -6.05, right: 5 };
const FROM = STAIRS.paved.z - STAIRS.paved.wide / 2;
const TO = STAIRS.sand.z + STAIRS.sand.wide / 2;

const WHITE = '#f3ecdd';
const BEAM = '#8a6a4c';
const LEG = '#7d5e41';
const BOARDS = ['#c8aa80', '#bf9f74', '#cfb189'];
const RAIL_M = 1;
const TREAD_M = 0.32;
const RISER_M = 0.185;

/** how high the boards are, over the road */
export function deckAt(z: number) {
  const [mid, half] = [(LEGS.left + LEGS.right) / 2, (LEGS.right - LEGS.left) / 2];
  return DECK.up + DECK.rise * Math.max(0, 1 - ((z - mid) / half) ** 2);
}

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export function buildFootbridge(stage: Stage) {
  const { route, lake, dusk, ground } = stage.o;
  const p = routeAt(route, lake.beachD + FOOTBRIDGE);
  const ry = Math.atan2(-p.dz, p.dx);
  const world = (x: number, y: number, z: number) => ({ x: p.x + p.dx * x - p.dz * z, y: p.y + y, z: p.z + p.dz * x + p.dx * z });
  const groundAt = (x: number, z: number) => ground(world(x, 0, z).x, world(x, 0, z).z) - p.y;
  const [k, glow] = [new Kit(), new Kit()];
  for (const kit of [k, glow]) kit.push(p.x, p.y, p.z, ry);
  deck(k);
  legs(k, groundAt);
  const foot = { paved: -0.13, sand: groundAt(DECK.half + 10, STAIRS.sand.z) };
  const ends = { paved: stairs(k, STAIRS.paved, foot.paved), sand: stairs(k, STAIRS.sand, foot.sand) };
  // a lamp at each corner over the road
  for (const x of [-DECK.half, DECK.half])
    for (const z of [LEGS.left, LEGS.right]) {
      k.add(BOX, WHITE, { x, y: deckAt(z), z, sx: 0.16, sy: 1.5, sz: 0.16 });
      (dusk ? glow : k).add(BLOB, dusk ? '#ffd98a' : '#f4ecd2', { x, y: deckAt(z) + 1.66, z, sx: 0.36, sy: 0.36, sz: 0.36 });
      if (dusk) glow.lamp(x, deckAt(z) + 1.66, z, { ...LAMPPOST, pool: 6 });
    }
  for (const kit of [k, glow]) kit.pop();
  stage.put(k.build(stage.solid));
  stage.putLights(glow.build(stage.glow));
  // on its side, for those coming up to it
  const mid = (LEGS.left + LEGS.right) / 2;
  board(stage, 'TO THE BEACH', '#2f6470', '#ffe9b8', 3, world(-DECK.half - 0.2, deckAt(mid) + 0.08, mid), ry - Math.PI / 2);

  const on = (x: number, z: number) => world(x, deckAt(z) + 0.05, z);
  const people: Person[] = [
    // looking down over the rail as you come, and waving
    ...[-3.4, -1.7, 1.2, 2.9].map((z, i): Person => ({ ...on(-0.55, z), ry: ry - Math.PI / 2, does: 'cheer', size: i % 2 ? 0.8 : 1 })),
    { ...on(-0.5, 9), ry: ry - 0.3 },
    // over it and back, up its hump and down again
    ...[0, 1.1].map((x, i): Person => ({ ...on(0.45, -5.6 + x), ry, to: on(0.45, 10 + x), ups: Array.from({ length: 13 }, (_, j) => on(0.45, -5.6 + x + (15.6 * j) / 12).y), speed: 0.9, phase: 3, size: i ? 0.68 : 1 })),
    // and up and down the stairs
    ...(['paved', 'sand'] as const).map((s): Person => {
      const { z, dir } = STAIRS[s];
      return { ...world(ends[s] + dir * 0.4, foot[s] + 0.05, z), ry, to: world(dir * DECK.half, DECK.up + 0.1, z), speed: 0.6 };
    }),
  ];
  stage.people(forBeach(people, 91, true), 77);
}

/** Boards on two curved beams, and a railing along both sides, open where the stairs are. */
function deck(k: Kit) {
  const n = Math.round((TO - FROM) / 0.4);
  const step = (TO - FROM) / n;
  for (let i = 0; i < n; i++) {
    const [a, b] = [FROM + i * step, FROM + (i + 1) * step];
    const rx = -Math.atan2(deckAt(b) - deckAt(a), step);
    k.add(SLAB, BOARDS[(i * 7) % 3], { y: (deckAt(a) + deckAt(b)) / 2 - 0.04, z: (a + b) / 2, rx, sx: DECK.half * 2 + 0.1, sy: 0.08, sz: step - 0.03 });
  }
  const spans = Array.from({ length: 21 }, (_, i) => FROM + ((TO - FROM) * i) / 20);
  spans.slice(1).forEach((b, i) => {
    const a = spans[i];
    for (const x of [-0.85, 0.85]) {
      const [ya, yb] = [deckAt(a) - 0.08, deckAt(b) - 0.08];
      // laid down once it's covered, so that the grain runs along it
      const g = fitted(new THREE.BoxGeometry(0.2, Math.hypot(b - a, yb - ya) + 0.02, DECK.thick - 0.08)).rotateX(Math.PI / 2);
      k.cover('timber', g, lit({ of: 'timber', color: BEAM }), { x, y: (ya + yb) / 2 - (DECK.thick - 0.08) / 2, z: (a + b) / 2, rx: -Math.atan2(yb - ya, b - a) });
    }
  });
  for (const x of [-DECK.half, DECK.half]) {
    // the stairs go off there
    const [open] = Object.values(STAIRS).filter(({ dir }) => dir === Math.sign(x));
    const gap = [open.z - open.wide / 2, open.z + open.wide / 2];
    const [a, b] = gap[0] <= FROM + 0.01 ? [gap[1], TO] : [FROM, gap[0]];
    railing(k, Array.from({ length: Math.round((b - a) / 0.35) + 1 }, (_, i, all = Math.round((b - a) / 0.35)) => a + ((b - a) * i) / all).map((z) => at(x, deckAt(z), z)), 5);
  }
  for (const z of [FROM, TO]) railing(k, Array.from({ length: 7 }, (_, i) => at(-DECK.half + (i * DECK.half) / 3, DECK.up, z)), 6);
}

/** Along these spots at one's feet: a post every so many of them, balusters at the rest, and a rail on top. */
function railing(k: Kit, spots: THREE.Vector3[], every: number) {
  spots.forEach((s, i) => {
    const post = i % every === 0 || i === spots.length - 1;
    const w = post ? 0.13 : 0.05;
    k.add(BOX, WHITE, { x: s.x, y: s.y - (post ? 0.1 : 0), z: s.z, sx: w, sy: RAIL_M + (post ? 0.16 : 0), sz: w });
  });
  // the rails go from post to post, unless they have to follow a curve
  for (let i = 0; i + 1 < spots.length; i++) for (const [up, w] of [[RAIL_M, 0.1], [0.12, 0.06]]) k.tube(BOX, WHITE, spots[i].clone().setY(spots[i].y + up), spots[i + 1].clone().setY(spots[i + 1].y + up), w);
}

/** Pairs of posts under it, braced, clear of the road and of those walking along the boards. */
function legs(k: Kit, groundAt: (x: number, z: number) => number) {
  const leg = (x: number, z: number) => {
    const foot = groundAt(x, z) - 0.6;
    block(k, LEG, 0.26, deckAt(z) - DECK.thick + 0.05 - foot, 0.26, { x, y: foot, z }, 'timber');
  };
  for (const z of [FROM + 0.15, LEGS.left, LEGS.right, TO - 1.75, TO - 0.15]) {
    for (const x of [-0.85, 0.85]) leg(x, z);
    k.tube(BOX, BEAM, at(-0.85, 2.7, z), at(0.85, 4.2, z), 0.12);
    k.tube(BOX, BEAM, at(0.85, 2.7, z + 0.04), at(-0.85, 4.2, z + 0.04), 0.12);
  }
  // a knee brace on each leg by the road, under the beam
  for (const [z, dir] of [[LEGS.left, 1], [LEGS.right, -1]]) for (const x of [-0.85, 0.85]) k.tube(BOX, BEAM, at(x, 3.75, z), at(x, deckAt(z + dir * 1.05) - DECK.thick, z + dir * 1.05), 0.15);
}

/** Down along the road from the end of the boards to `foot`. Gives how far along that is. */
function stairs(k: Kit, { z, wide, dir }: { z: number; wide: number; dir: number }, foot: number) {
  const n = Math.round((DECK.up - foot) / RISER_M);
  const rise = (DECK.up - foot) / n;
  const x = (i: number) => dir * (DECK.half + i * TREAD_M);
  const y = (i: number) => DECK.up - i * rise;
  const tread: Facing = { of: 'planks', color: BOARDS[0] };
  for (let i = 1; i < n; i++) k.cover('planks', fitted(new THREE.BoxGeometry(TREAD_M + 0.05, 0.07, wide - 0.08)), lit(tread), { x: x(i - 0.5), y: y(i) - 0.035, z });
  for (const side of [-1, 1]) {
    const e = z + (side * wide) / 2;
    k.tube(BOX, BEAM, at(x(0), y(0) - 0.24, e), at(x(n), y(n) - 0.12, e), 0.2);
    railing(k, Array.from({ length: Math.floor(n / 2) + 1 }, (_, i) => at(x(i * 2), y(i * 2), e)), 6);
    // what holds it up halfway
    const half = Math.round(n * 0.45);
    block(k, LEG, 0.2, y(half) - 0.25 - foot + 0.5, 0.2, { x: x(half), y: foot - 0.5, z: e }, 'timber');
  }
  return x(n);
}
