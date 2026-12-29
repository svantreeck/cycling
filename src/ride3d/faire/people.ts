/** Who's at the faire: the king and queen and those who look on with them, the archers, dancers and minstrels, those who sell things, and a good many visitors. */
import type { Person } from '../folk';
import { rng } from '../kit';
import type { Outfit } from '../outfits';
import { DANCE, dancePhase, LANES, MAYPOLE, STAGE, TABLE, TABLES, TAVERN } from './green';
import { ARCH, CRAG, GATE, LISTS, RANGE, SHOP, WAY_UP, type Faire } from './land';
import { SEATS, STAND, THRONE_SEATS } from './lists';
import { FIRE_AT, LEARNER, LOGS, PEN, toward } from './paddock';
import { FORTUNES, STANDS } from './places';
import { LANE_L } from './ways';

const CHILD = 0.66;
/** which way someone faces: to the road, away from it, toward who comes along it, and the way you ride (as Put has them) */
const [ROAD, FIELD, BACK, ON] = [0, Math.PI, -Math.PI / 2, Math.PI / 2];

export function peopleAt(faire: Faire, ground: (x: number, z: number) => number): Person[][] {
  const rand = rng(2917);
  const spot = (a: number, l: number, up = 0) => {
    const { x, z } = faire.at(a, l);
    return { x, y: ground(x, z) + up, z };
  };
  const stands = (a: number, l: number, way: number, more: Partial<Person> = {}, up = 0): Person => ({ ...spot(a, l, up), ry: faire.facing + way, ...more });
  /** someone at (x, z) in the frame of what stands at (a, l), turned by `way`, and as far over its ground */
  const by = (at: { a: number; l: number; way: number }, x: number, z: number, turn: number, more: Partial<Person> = {}, up = 0): Person => {
    const [cos, sin] = [Math.cos(at.way), Math.sin(at.way)];
    const p = spot(at.a + x * cos + z * sin, at.l + x * sin - z * cos);
    return { ...p, y: (up ? spot(at.a, at.l).y : p.y) + up, ry: faire.facing + at.way + turn, ...more };
  };
  const strolls = (from: [a: number, l: number], to: [a: number, l: number], more: Partial<Person> = {}): Person => {
    const n = 12;
    const at = (t: number) => spot(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, 0.05);
    return { ...at(0), ry: 0, to: at(1), ups: Array.from({ length: n + 1 }, (_, i) => at(i / n).y), speed: 0.95 + rand() * 0.25, ...more };
  };

  // ---- by the shop and the arch
  const front: Person[] = [
    by(SHOP, 2.2, 5.1, 0.2, { wears: 'trader', does: 'cheer' }),
    by(SHOP, -1.9, 4.7, Math.PI - 0.15),
    by(SHOP, -0.8, 4.9, Math.PI + 0.2, { size: CHILD, does: 'jump' }),
    by(SHOP, -5.7, 3.1, Math.PI + 0.35, { wears: 'cyclist' }),
    // one who has their picture taken, and one who takes it
    by(SHOP, -5.7, 7.2, Math.PI + 0.75, {}),
    by(SHOP, -6.9, 6.3, 0.75, { size: CHILD, wears: 'squire', does: 'cheer' }),
    stands(-15.6, 12.4, 0.5, {}),
    stands(-14.6, 12.9, 0.2, { size: CHILD, does: 'cheer' }),
    by({ ...ARCH, way: BACK }, -2.5, 2.7, 0.25, { wears: 'herald', does: 'cheer' }),
    by({ ...ARCH, way: BACK }, 2.5, 2.7, -0.1, { wears: 'herald', does: 'cheer' }),
    stands(29.5, 9.8, -0.5, { wears: 'jester', does: 'jump' }),
    strolls([39.5, 14.6], [47, 27.5], { phase: 4 }),
    strolls([47.6, 25], [47, LANE_L], { wears: 'lady', phase: 9 }),
    strolls([46.2, 26], [46, LANE_L], { size: CHILD, phase: 9 }),
  ];
  // ---- along the lane, by twos
  const lane = (from: number, to: number, l: number, phase: number, wears: [Outfit?, Outfit?], sizes: [number, number] = [1, 1]) =>
    [0, 1].map((i) => strolls([from, l + i * 0.9], [to, l + i * 0.9], { wears: wears[i], size: sizes[i], speed: 1.05, phase }));
  front.push(...lane(36, 126, LANE_L, 10, ['squire', 'lady']), ...lane(30, 84, LANE_L + 1.2, 41, [undefined, undefined], [1, CHILD]), ...lane(56, 132, LANE_L + 0.4, 66, ['minstrel', undefined]), ...lane(100, 132, LANE_L + 0.9, 20, [undefined, 'shopper']));
  // behind each counter, and before it
  STANDS.forEach((s, i) => {
    front.push(by(s, i % 2 ? 0.7 : -0.6, -0.42, 0, { wears: s.of === 'smith' ? 'smith' : s.of === 'bowyer' ? 'archer' : s.of === 'baker' ? 'baker' : 'trader' }));
    if (i !== 2) front.push(by(s, -0.9 + rand() * 1.6, 2.4 + rand() * 0.4, Math.PI + (rand() - 0.5) * 0.6, { wears: ([undefined, 'lady', undefined, 'shopper', 'squire', undefined, undefined] as const)[i], size: i === 4 ? CHILD : 1 }));
  });
  front.push(by(FORTUNES, 0.2, 3.2, 0, { wears: 'lady', shirt: '#6b3f8f' }), by(FORTUNES, 0.5, 5.4, Math.PI));

  // ---- at the fence, to see them ride
  const near = LISTS.near - 1.15;
  const looks = (a: number, turn: number, more: Partial<Person> = {}) => stands(a, near - rand() * 0.35, turn, more);
  const back: Person[] = [
    looks(63.4, FIELD - 0.2, {}),
    looks(64.4, FIELD, { size: CHILD, does: 'jump' }),
    looks(70.5, ROAD + 0.1, { does: 'cheer', wears: 'lady', shirt: '#2f8a7a' }),
    looks(71.6, FIELD + 0.2, { wears: 'squire' }),
    looks(79.2, FIELD, {}),
    looks(80.4, ROAD - 0.3, { does: 'cheer', size: CHILD }),
    looks(88.6, FIELD + 0.1, { wears: 'cyclist' }),
    looks(96.5, ROAD, { does: 'cheer' }),
    looks(97.5, FIELD - 0.3, { wears: 'maypoler' }),
    looks(105.8, FIELD, { size: CHILD, does: 'jump' }),
    looks(106.8, FIELD, {}),
    looks(116.2, ROAD - 0.2, { does: 'cheer', wears: 'jester' }),
    // who looks after the knights, their horses and lances
    stands(48.6, 18.6, ON - 0.3, { wears: 'squire', shirt: '#c5392d' }),
    stands(56.4, 28.8, 0.4, { wears: 'squire', shirt: '#c5392d' }),
    stands(138.8, 23.1, -0.7, { wears: 'squire', shirt: '#2b5a9e' }),
    stands(130.4, 30, -1.1, { wears: 'squire', shirt: '#2b5a9e' }),
  ];

  // ---- on the stand, each with a seat of their own, but some have jumped up
  const stand = { ...STAND, way: 0 };
  const dressed: (Outfit | undefined)[] = [undefined, 'lady', undefined, 'squire', undefined, 'maypoler', undefined, 'minstrel', undefined, 'trader', undefined];
  SEATS.forEach(({ x, y, z }, i) => {
    if (rand() < 0.4) return;
    const up = rand() < 0.3;
    const wears = dressed[Math.floor(rand() * dressed.length)];
    back.push(by(stand, x + (rand() - 0.5) * 0.2, up ? z + 0.4 : z, (rand() - 0.5) * 0.5, { wears, size: rand() < 0.22 ? 0.74 : 1, ...(up ? { does: i % 2 ? 'cheer' : 'jump' } : { pose: 'sit' }) }, up ? y - 0.44 : y));
  });
  THRONE_SEATS.forEach(({ x, y, z }, i) => back.push(by(stand, x, z, -Math.sign(x) * 0.1, { wears: i ? 'queen' : 'king', pose: 'sit', size: 1.12 }, y)));
  for (const e of [-1, 1]) back.push(by(stand, e * 2.45, -0.75, 0, { wears: 'knight', shirt: '#6b3f8f' }, 1.6));

  // ---- the dance, those who play for it, and who's watching
  const pole = faire.at(MAYPOLE.a, MAYPOLE.l);
  const y = ground(pole.x, pole.z);
  for (let i = 0; i < DANCE.n; i++) back.push({ ...pole, y, ry: 0, round: { ...pole, r: DANCE.r, dir: DANCE.dir }, speed: DANCE.speed, phase: dancePhase(i), wears: 'maypoler', size: i % 3 === 2 ? 0.8 : 1 });
  for (const [x, turn] of [[-1.5, 0.15], [0, 0], [1.5, -0.2]]) back.push(by(STAGE, x, x ? 0.1 : -0.3, turn, { wears: 'minstrel', does: 'cheer' }, STAGE.h));
  back.push(stands(143, 27, ON - 0.3, {}), stands(143.6, 25.6, ON, { size: CHILD, does: 'jump' }), stands(154.4, 28.8, BACK + 0.6, { wears: 'lady', shirt: '#d9718f' }), stands(147, 17, ROAD, { does: 'cheer' }));

  // ---- at the tavern: monks brew the best beer
  back.push(by(TAVERN, -1.3, -0.5, 0, { wears: 'monk', shirt: '#6b4a33' }), by(TAVERN, 1.7, -0.5, 0.2, { wears: 'trader' }), by(TAVERN, 1.2, 1.5, Math.PI, {}));
  const { bench } = TABLE;
  TABLES.forEach((t, i) => {
    for (const [x, e, wears] of ([[[-0.7, 1], [0.5, 1, 'squire'], [-0.1, -1, 'smith']], [[-0.6, -1, 'minstrel'], [0.6, 1], [0.7, -1, 'knight']], [[-0.5, 1, 'lady'], [0.6, -1]]] as [number, 1 | -1, Outfit?][][])[i]) {
      const [cos, sin] = [Math.cos(t.ry), Math.sin(t.ry)];
      const z = e * bench.z;
      back.push(by(TAVERN, t.x + x * cos + z * sin, t.z - x * sin + z * cos, t.ry + (e > 0 ? Math.PI : 0), { wears, pose: 'sit' }, bench.high + 0.05));
    }
  });
  back.push(strolls([137.5, 37.6], [146.5, 37.2], { wears: 'trader', shirt: '#e07b2e', phase: 5 }));

  // ---- the archers, and those who'd like to be
  LANES.forEach((l, i) => back.push(stands(RANGE.from, l, ON, { wears: 'archer', shirt: (['#c5392d', '#e9b73a', '#2b5a9e', '#f6efe0'] as const)[i] })));
  back.push(
    stands(RANGE.from - 3, 29.4, ON, { wears: 'archer', does: 'cheer' }),
    stands(RANGE.from + 3.4, RANGE.near - 2.2, FIELD + 0.5, {}),
    stands(RANGE.from + 4.5, RANGE.near - 2.1, FIELD + 0.6, { size: CHILD, does: 'jump' }),
    stands(RANGE.from + 14, RANGE.near - 2.3, ROAD, { does: 'cheer', wears: 'squire' }),
    stands(RANGE.from + 21, RANGE.near - 2.1, FIELD + 0.4, { wears: 'cyclist' }),
  );

  // ---- up to the castle, and at its gate
  const [, , , c, d] = WAY_UP;
  const gate = { a: GATE.a, l: CRAG.l - 2, way: BACK };
  const castle: Person[] = [strolls(c, d, { phase: 3, wears: 'lady' }), strolls([c[0] + 1.2, c[1] - 0.5], [d[0] + 1, d[1] - 0.6], { phase: 3 }), by(gate, -3.1, 0.9, 0, { wears: 'knight', shirt: '#2b5a9e', size: 1.1 }), by(gate, 3.1, 0.9, 0, { wears: 'knight', shirt: '#2b5a9e', size: 1.1 })];
  return [front, back, castle];
}

/** Those at the jousters' camp, round (a, l) = `mid`: who looks after the horses, who sits by the fire, one who learns to ride, and some who look on. */
export function campers(faire: Faire, ground: (x: number, z: number) => number, mid: { a: number; l: number }): Person[] {
  const at = (u: number, v: number, way: number, more: Partial<Person> = {}, up = 0): Person => {
    const { x, z } = faire.at(mid.a + u, mid.l + v);
    return { x, y: ground(x, z) + up, z, ry: faire.facing + way, ...more };
  };
  const { u, v } = FIRE_AT;
  /** on the log that lies `turn` round the fire, so far along it */
  const sits = (turn: number, along: number, more: Partial<Person>) => {
    const [x, z] = [Math.sin(turn) * LOGS.out + Math.cos(turn) * along, Math.cos(turn) * LOGS.out - Math.sin(turn) * along];
    return at(u + x, v - z, turn + Math.PI, { pose: 'sit', ...more }, LOGS.high);
  };
  const [first, second, third] = LOGS.turns;
  return [
    // with the horses
    at(-12.6, -9.9, toward(-12.6, -9.9, -10.6, -8.6), { wears: 'squire', shirt: '#2f7a4a' }),
    at(-5.2, -9.8, toward(-5.2, -9.8, -3.4, -8.2), { wears: 'squire', shirt: '#e9b73a' }),
    at(-8.3, PEN.near - 0.9, FIELD, { wears: 'lady', shirt: '#2f8a7a' }),
    at(-7.4, PEN.near - 0.8, FIELD - 0.2, { size: CHILD, does: 'jump' }),
    // by the fire
    sits(first, -0.45, { wears: 'knight', shirt: '#c5392d' }),
    sits(first, 0.45, {}),
    sits(second, 0.1, { wears: 'knight', shirt: '#e9b73a' }),
    sits(third, -0.3, { wears: 'lady', shirt: '#6b3f8f' }),
    at(u - 1.35, v + 0.3, Math.PI / 2, { wears: 'monk', shirt: '#6b4a33' }),
    // it's been a long day
    at(-4.4, 5.6, 0.7, { pose: 'lie', wears: 'squire', shirt: '#c5392d' }, 0.02),
    // a lesson
    at(LEARNER.u - 0.36, LEARNER.v, ON, { pose: 'sit', size: 0.8, wears: 'squire', shirt: '#2b5a9e' }, LEARNER.seat),
    at(LEARNER.u + 3.4, LEARNER.v - 0.5, ON, { wears: 'squire', shirt: '#c5392d' }),
    at(LEARNER.u + 3.6, LEARNER.v + 0.55, ON, { wears: 'squire', shirt: '#2f7a4a' }),
    at(LEARNER.u + 1.2, LEARNER.v - 3.3, FIELD + 0.2, {}),
    at(LEARNER.u + 2.2, LEARNER.v - 3.1, FIELD, { size: CHILD, does: 'jump' }),
    at(LEARNER.u - 1.4, LEARNER.v - 3.4, ROAD - 0.4, { does: 'cheer', wears: 'cyclist' }),
  ];
}
