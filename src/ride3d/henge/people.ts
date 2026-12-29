/** Who's at the stone circle: druids who walk round its altar, and those who have come to see it, some of whom are sheep. */
import type { Person } from '../folk';
import type { SheepPose } from '../animals';
import { AVENUE, DOLMEN, RING, type Henge } from './land';

const CHILD = 0.66;
/** the druids: how many walk round the altar, how far from it (m), and how fast (m/s) */
export const WALK = { n: 7, r: 4.35, speed: 0.55 };
/** where the gifts are sold and the bikes left, by the way in */
export const BOARD = { a: -9, l: 8.6, way: -1.2 };

/** sheep: along the road and out from it, which way they look, and what they're at */
export const FLOCK: [a: number, l: number, way: number, pose: SheepPose][] = [
  [-12, 39, 0.6, 'graze'],
  [-16, 43.5, 2.2, 'graze'],
  [-21, 37, -0.8, 'up'],
  [-9.5, 50, 1.2, 'graze'],
  [-26, 47, 0.2, 'lie'],
  [45, 15.5, -0.6, 'graze'],
  [50.5, 13.5, 0.3, 'graze'],
  [63, 31, -1.8, 'up'],
  [68, 36, 0.9, 'graze'],
  [71.5, 42, -2.4, 'lie'],
  [64.5, 57, -0.4, 'up'],
  [46, 63, 2.6, 'graze'],
  [-33, 55, 1.7, 'graze'],
];

export function peopleAt(henge: Henge, ground: (x: number, z: number) => number): Person[] {
  const spot = ({ a, l }: { a: number; l: number }, up = 0) => {
    const { x, z } = henge.at(a, l);
    return { x, y: ground(x, z) + up, z };
  };
  const stands = (a: number, l: number, way: number, more: Partial<Person> = {}): Person => ({ ...spot({ a, l }), ry: henge.turn(way), ...more });
  /** out along the avenue, so far to its right, looking on out, or turned from that */
  const by = (far: number, right: number, turn: number, more: Partial<Person> = {}) => {
    const { a, l } = henge.out(far, right);
    return stands(a, l, Math.atan2(henge.out(1).a - RING.a, RING.l - henge.out(1).l) + turn, more);
  };
  const strolls = (from: [far: number, right: number], to: [far: number, right: number], more: Partial<Person> = {}): Person => {
    const n = 14;
    const at = (t: number) => spot(henge.out(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t), 0.04);
    return { ...at(0), ry: 0, to: at(1), ups: Array.from({ length: n + 1 }, (_, i) => at(i / n).y), speed: 1, ...more };
  };
  const mid = spot(RING, 0.04);
  const round = (2 * Math.PI * WALK.r) / WALK.speed;
  return [
    // round and round the altar, and one before it
    ...Array.from({ length: WALK.n }, (_, i): Person => ({ ...mid, ry: 0, round: { x: mid.x, z: mid.z, r: WALK.r, dir: 1 }, speed: WALK.speed, phase: (i / WALK.n) * round, wears: 'druid' })),
    by(0.9, 0, 0, { wears: 'druid', size: 1.12 }),
    // two where the avenue begins, who greet you
    by(AVENUE.to + 3.5, -2.7, 0, { wears: 'druid', does: 'cheer' }),
    by(AVENUE.to + 3.5, 2.7, 0.3, { wears: 'druid', does: 'cheer' }),
    // up the avenue and back, by twos
    strolls([AVENUE.to + 8, -0.45], [19, -0.45], { wears: 'hiker', phase: 6 }),
    strolls([AVENUE.to + 8, 0.45], [19, 0.45], { phase: 6 }),
    strolls([15.8, 1], [AVENUE.to, 1], { size: CHILD, phase: 30 }),
    strolls([15.8, 0.1], [AVENUE.to, 0.1], { wears: 'shopper', phase: 30 }),
    // a class, and who tells them all about it
    stands(39.5, 28, 0.9, { wears: 'ranger' }),
    ...[[41.2, 26.3, -1.2], [42.2, 27.5, -1.7], [42, 28.9, -2], [40.6, 30.1, -2.6]].map(([a, l, way], i) => stands(a, l, way, { size: CHILD, ...(i === 1 ? { does: 'jump' } : {}) })),
    // by the old tomb
    stands(DOLMEN.a - 3.4, DOLMEN.l - 2.2, 2.2, {}),
    stands(DOLMEN.a - 2.6, DOLMEN.l - 3.3, 0.2, { size: CHILD, does: 'cheer' }),
    stands(DOLMEN.a + 3.6, DOLMEN.l - 1.5, -0.4, { wears: 'cyclist', does: 'cheer' }),
    // with the sheep, and by the board
    stands(-19.5, 48, -0.7, { wears: 'shepherd' }),
    stands(BOARD.a - 2.6, BOARD.l + 0.4, 1.9, { wears: 'cyclist' }),
    stands(BOARD.a + 5.4, BOARD.l + 1.6, -0.6, { wears: 'traveler', does: 'cheer' }),
  ];
}
