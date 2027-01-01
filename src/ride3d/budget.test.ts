import { LIMITS, table, tooMuch, worst, type Cost, type Costs } from './budget';
import type { Quality } from './quality';

const WHATS = Object.keys(LIMITS.ultra) as (keyof Costs)[];
const LEVELS = Object.keys(LIMITS) as Quality[];
const cost = (n: number, at = 'lake@5583', of: Cost['of'] = {}): Cost => ({ n, at, of });
/** a ride that takes this share of all it may */
const taking = (share: number) =>
  Object.fromEntries(LEVELS.map((level) => [level, Object.fromEntries(WHATS.map((what) => [what, cost(LIMITS[level][what] * share)]))])) as unknown as Record<Quality, Costs>;

it('lets a ride take all it may', () => expect(tooMuch(taking(1))).toEqual([]));

it('says all there is too much of: how much, where, and what it is made of, most of it first', () => {
  const costs = taking(0.5);
  const [triangles, draws] = [LIMITS.ultra.triangles * 2, LIMITS.low.draws + 30];
  costs.ultra.triangles = cost(triangles, 'jade@5300', { shadows: 0.25, view: 2.5, water: 1.5 });
  costs.low.draws = cost(draws, 'hills@4200', { a: 9, b: 8, c: 7, d: 6, e: 5, f: 4, g: 3 });
  expect(tooMuch(costs)).toEqual([
    `ultra: ${triangles.toFixed(2)} million triangles, and it may be ${LIMITS.ultra.triangles}. That's for jade@5300: view 2.50, water 1.50, shadows 0.25`,
    `low: ${draws} draws, and it may be ${LIMITS.low.draws}. That's for hills@4200: a 9, b 8, c 7, d 6, e 5, the rest 7`,
  ]);
});

it('shows that it is over when that is by less than a whole one', () => {
  const costs = taking(0.5);
  costs.low.memory = cost(LIMITS.low.memory + 0.25);
  expect(tooMuch(costs)[0]).toContain(`${LIMITS.low.memory + 0.25} MB on the card, and it may be ${LIMITS.low.memory}`);
});

it('goes by the sky and the device with the most', () => {
  const [day, dusk] = [taking(0.5).low, taking(0.6).low];
  const looks = cost(LIMITS.low.looks, 'ios day');
  expect(worst([{ looks }, day, dusk])).toEqual({ ...dusk, looks });
});

it('keeps the columns of its table straight, whatever the numbers', () => {
  const [title, ...rows] = table(taking(0.5), 'more', { ultra: '#', medium: '#', low: '#' }).split('\n');
  expect(rows.map((row) => row.indexOf('#'))).toEqual(rows.map(() => title.indexOf('more')));
});
