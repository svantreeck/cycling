import light from '../assets/starts/light.json';
import noted from '../assets/starts/seen.json';
import { START_IDS } from '../game/world/trip';
import { landsOf } from './lands';
import { seenFrom, startRoad } from './startPlace';
import { finish } from './steps';
import { GRID_LOW_M } from './world';

const pictures = Object.keys(import.meta.glob('../assets/starts/*.webp'));

const NUMBER = /-?\d+\.\d+/g;
/** the same texts, with numbers that are at most as far apart as rounding them can make them */
const alike = (a: string, b: string) => {
  const [x, y] = [a, b].map((t) => t.match(NUMBER) ?? []);
  return a.replace(NUMBER, '#') === b.replace(NUMBER, '#') && x.every((n, i) => Math.abs(+n - +y[i]) < 0.15);
};

describe('the pictures of the starts', () => {
  const { along } = finish(landsOf(startRoad(START_IDS[0]), GRID_LOW_M));

  it.each(START_IDS)('of %s, by day and at dusk, show what is there now (if not: npm run starts)', (start) => {
    for (const sky of ['day', 'dusk'] as const) {
      expect(pictures).toContain(`../assets/starts/${start}-${sky}.webp`);
      expect(light[sky][start].from).toHaveLength(3);
    }
    const [now, then] = [seenFrom(start, along), noted[start]].map(({ camera, road, landmarks }) => [camera, ...road, ...landmarks]);
    const changed = now.filter((x, i) => !alike(x, then[i] ?? ''));
    expect(changed).toEqual([]);
    expect(now).toHaveLength(then.length);
  });
});
