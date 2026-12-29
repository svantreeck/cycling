import { STREET_LAMPS } from './streetLamps';

it('has no lamp right across the street from another, so a rider has one clear shadow', () => {
  for (const a of STREET_LAMPS) for (const b of STREET_LAMPS) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(20);
});

it('has none between the harbor street and the water', () => {
  expect(STREET_LAMPS.filter(({ x, z }) => x < 2185 && z > -560)).toEqual([]);
});
