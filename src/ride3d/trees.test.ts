import { ROUTE_IDS } from '../game/routes';
import * as THREE from 'three/webgpu';
import { inGroves, pickWood, Thicket, thinOut, TREE_KINDS, WOODS, type TreeSpec } from './trees';

it('keeps round tops and evergreens out of each other, but lets a wood of one sort grow together', () => {
  const t = new Thicket();
  t.add(0, 0, 5, 'round');
  // plenty of room, a squeeze, and none; on every side, whichever square it falls in
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    expect(t.fit(x * 12, z * 12, 4, 'pointed')).toBe(1);
    const tight = t.fit(x * 8.4, z * 8.4, 4, 'pointed');
    expect(tight).toBeCloseTo(0.75);
    expect(5 + tight * 4).toBeLessThan(8.4);
    expect(t.fit(x * 6, z * 6, 4, 'pointed')).toBe(0);
    expect(t.fit(x * 2, z * 2, 4, 'round')).toBe(1);
  }
});

it('keeps bamboo clear of every other sort, and them of it, with a gap you can see', () => {
  for (const [first, then] of [['bamboo', 'round'], ['bamboo', 'pointed'], ['round', 'bamboo'], ['pointed', 'bamboo']] as const) {
    const t = new Thicket();
    t.add(0, 0, 3, first);
    const tight = t.fit(7, 0, 4, then);
    expect(tight).toBeGreaterThan(0);
    expect(7 - 3 - tight * 4).toBeGreaterThan(1);
    expect(t.fit(4, 0, 4, then)).toBe(0);
    expect(t.fit(1, 0, 4, first)).toBe(1);
  }
});

const tree = (kind: TreeSpec['kind'], x: number, z: number, h: number): TreeSpec => ({ kind, x, y: 0, z, h, girth: 1, rot: 0, color: new THREE.Color() });

it('leaves the larger of two trees in nearly the same spot, and has them make room for those along other roads', () => {
  const others = new Thicket();
  others.add(100, 0, 4, 'round');
  const [small, large, beside, pine, inRoom, squeezed] = [tree('broadleaf', 0, 0, 8), tree('birch', 1, 0, 14), tree('broadleaf', 6, 0, 9), tree('pine', 99, 1, 9), tree('pine', 110, 0, 9), tree('pine', -94, 0, 9)];
  others.add(-100, 0, 3.3, 'round');
  expect(thinOut([small, large, beside, pine, inRoom, squeezed], others)).toEqual([large, beside, inRoom, squeezed]);
  expect(inRoom.h).toBe(9);
  expect(squeezed.h).toBeLessThan(9);
  // and then they're among the others
  expect(others.crowded(0, 0, 3, 'round')).toBe(true);
  expect(thinOut([tree('broadleaf', 0, 0, 20)], others)).toEqual([]);
});

it('has bamboo in groves of its own, by its share of the wood', () => {
  const woods = WOODS.jade;
  const [bamboo, leafy] = [woods.find((w) => w.kind === 'bamboo')!, woods[0]];
  let [n, all, alike] = [0, 0, 0];
  for (let x = 0; x < 3000; x += 11)
    for (let z = 0; z < 3000; z += 11) {
      const here = inGroves(leafy, woods, x, z, 0.5) === bamboo;
      // it's up to the spot, not to what was to grow there
      expect(inGroves(bamboo, woods, x, z, 0.5) === bamboo).toBe(here);
      all++;
      if (!here) continue;
      n++;
      if (inGroves(leafy, woods, x + 6, z, 0.5) === bamboo) alike++;
    }
  expect(Math.abs((n / all) * 100 - bamboo.share)).toBeLessThan(2);
  expect(alike / n).toBeGreaterThan(0.7);
  expect(inGroves(leafy, WOODS.lake, 0, 0, 0.5)).toBe(leafy);
});

describe.each(ROUTE_IDS)('%s woods', (id) => {
  it('mixes every kind of tree, by its share', () => {
    const woods = WOODS[id];
    expect(woods.reduce((sum, w) => sum + w.share, 0)).toBe(100);
    for (const w of woods) {
      const got = Array.from({ length: 1000 }, (_, i) => pickWood(woods, i / 1000)).filter((x) => x === w).length;
      expect(Math.abs(got - w.share * 10)).toBeLessThanOrEqual(1);
    }
    expect(woods.map((w) => w.kind).sort()).toEqual(TREE_KINDS.filter((k) => k !== 'bamboo').sort());
  });
});
