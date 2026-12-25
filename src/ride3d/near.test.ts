import { rng } from './kit';
import { Near } from './near';

it('finds all that reaches a spot, in the order it was added, and not much else', () => {
  const rand = rng(5);
  const things = Array.from({ length: 800 }, (_, n) => ({ n, x: (rand() - 0.5) * 6000, z: (rand() - 0.5) * 6000, r: rand() * 90 }));
  const near = new Near((t: (typeof things)[number]) => t.r, things);
  let looked = 0;
  for (let i = 0; i < 2000; i++) {
    const [x, z] = [(rand() - 0.5) * 6000, (rand() - 0.5) * 6000];
    const reaches = (t: (typeof things)[number]) => Math.hypot(t.x - x, t.z - z) <= t.r;
    expect(near.at(x, z).filter(reaches)).toEqual(things.filter(reaches));
    looked += near.at(x, z).length;
  }
  expect(looked / 2000).toBeLessThan(8);
});
