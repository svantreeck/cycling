import { FIND_R } from './roadsidePlan';
import { TRADES } from './sellers';

it.each(Object.entries(TRADES))('%s: somebody keeps it, and nobody stands in anyone else, or off its ground', (_, trades) => {
  for (const { people, bikes = [] } of trades) {
    expect(people[0].does).toBe('cheer');
    for (const { x, z } of [...people, ...bikes.map(([x, z]) => ({ x, z }))]) expect(Math.hypot(x, z)).toBeLessThan(FIND_R + 0.1);
    people.forEach((p, i) => {
      for (const q of people.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.75);
    });
  }
});
