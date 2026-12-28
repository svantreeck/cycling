import { FoamMap } from './foam';

const [LONG_M, HALF_M] = [1000, 16];
/** how much there is so far down the river, and right of its middle */
function read(foam: FoamMap, s: number, y: number) {
  const { data, width, height } = foam.map.image as { data: Uint8Array; width: number; height: number };
  return data[Math.floor((y / HALF_M / 2 + 0.5) * height) * width + Math.floor((s / LONG_M) * width)] / 255;
}

it('foams round a stone and in its wake, but not upstream of it', () => {
  const foam = new FoamMap(LONG_M, HALF_M);
  foam.stone(500, 4, 1, 12);
  expect(read(foam, 500, 4)).toBeGreaterThan(0.9);
  expect(read(foam, 505, 4)).toBeGreaterThan(0.3);
  // it wears off, and spreads apart
  expect(read(foam, 510, 4)).toBeLessThan(read(foam, 505, 4));
  expect(read(foam, 505, 5.3)).toBeGreaterThan(read(foam, 505, 4));
  for (const [s, y] of [[495, 4], [514, 4], [500, -4], [505, 9]]) expect(read(foam, s, y), `${s}, ${y}`).toBe(0);
});

it('takes the most of whatever is in one place, and nothing beyond its ends', () => {
  const foam = new FoamMap(LONG_M, HALF_M);
  foam.stone(500, 0, 1, 12);
  const before = read(foam, 504, 0);
  foam.streak(495, 0, 20, 0.5, 0.2);
  expect(read(foam, 504, 0)).toBe(before);
  expect(read(foam, 512.5, 0)).toBeGreaterThan(0.02);
  expect(() => [[-2, 0], [LONG_M + 2, 0], [3, HALF_M], [LONG_M - 1, -HALF_M]].forEach(([s, y]) => foam.stone(s, y, 1, 10))).not.toThrow();
  expect(read(foam, 500, HALF_M - 0.1)).toBe(0);
});
