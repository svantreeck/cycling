import { apart, noise, type V3 } from './leafage';

/** the same as `apart`, as plainly as it can be: each time the first of those that are furthest from all there are */
function plainly(all: { p: V3 }[], n: number) {
  const some: number[] = [];
  const off = (i: number) => Math.min(...some.map((k) => all[i].p.reduce((sum, v, axis) => sum + (v - all[k].p[axis]) ** 2, 0)));
  while (some.length < n) {
    const far = all.map((_, i) => off(i));
    some.push(far.indexOf(Math.max(...far)));
  }
  return some;
}

describe('the order of spots, each as far as can be from those before it', () => {
  const N = 300;
  const spots = (at: (i: number) => V3) => Array.from({ length: N }, (_, i) => ({ p: at(i), i }));
  it.each([
    ['all over the place', spots((i) => [noise(i), noise(i + 0.3), noise(i + 0.6)])],
    ['round and round from the top down, as on a bough', spots((i) => [Math.cos(i * 2.4), 1 - i / N, Math.sin(i * 2.4)])],
    ['in rows, where many are as far off as each other', spots((i) => [i % 10, Math.floor(i / 10) % 6, Math.floor(i / 60)])],
  ])('is the same as if you went through all of them each time: %s', (_, all) => {
    expect(apart(all, 120).map(({ i }) => i)).toEqual(plainly(all, 120));
    expect(new Set(apart(all)).size).toBe(N);
  });
});
