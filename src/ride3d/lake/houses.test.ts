import * as THREE from 'three/webgpu';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { rng } from '../kit';
import { hillHouse, house, Houses, TOWN_WALLS, type Beside } from './houses';

// a pen that takes any stroke: the pictures themselves don't matter here
beforeAll(() => {
  const pen: object = new Proxy({}, { get: (_t, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
});

const DEEP = 9;
/** the corners of whatever `draw` adds to the houses */
function added(h: Houses, draw: () => void) {
  const built = () => [h.solid, h.fine, h.lit].map((k) => k.build(new THREE.MeshLambertMaterial({ flatShading: true, vertexColors: true })));
  built();
  draw();
  const points: THREE.Vector3[] = [];
  for (const mesh of built()) mesh?.traverse((o) => {
    const { position } = (o as THREE.Mesh).geometry.attributes;
    for (let i = 0; i < position.count; i++) points.push(new THREE.Vector3().fromBufferAttribute(position, i));
  });
  return points;
}
function stand(seed: number, floors: number, dusk = false) {
  const h = new Houses();
  return { h, wide: 8, it: house(h, rng(seed), dusk, { wide: 8, deep: DEEP, floors, shop: false, walls: TOWN_WALLS }) };
}
/** how high a house comes at its side, so far back from its front */
const top = ({ eaves, gable }: Beside, z: number) => eaves + gable * (1 - Math.abs(z + DEEP / 2) / (DEEP / 2));

describe('the houses of the harbor town', () => {
  it('have windows up the side that stands out over the house next door, clear of its roof', () => {
    let gables = 0;
    for (let seed = 0; seed < 40; seed++) {
      for (const floors of [2, 3, 4]) {
        const next = stand(seed + 100, 2 + (seed % 3)).it;
        const { h, wide, it } = stand(seed, floors, seed % 2 > 0);
        const e = seed % 4 < 2 ? 1 : -1;
        const at = added(h, () => it.side(e, next));
        for (const p of at) {
          expect(p.y).toBeGreaterThan(top(next, p.z));
          expect(p.y).toBeLessThan(top(it, p.z));
          expect(Math.abs(p.x - (e * wide) / 2)).toBeLessThan(0.4);
        }
        // a floor or more of it: there's something to see, but for the odd wall without
        if (it.eaves - next.eaves > 3 && at.length) gables++;
        if (it.eaves + it.gable <= next.eaves) expect(at).toHaveLength(0);
      }
    }
    expect(gables).toBeGreaterThan(36);
  });

  it('have them all the way up where nothing stands beside them, and on the back, with a door', () => {
    for (const floors of [2, 3, 4]) {
      const { h, wide, it } = stand(floors, floors);
      const side = added(h, () => it.side(-1));
      const back = added(h, it.back);
      for (const at of [side, back])
        for (let floor = 0; floor < floors; floor++) expect(at.some((p) => p.y > floor * 3.1 + 1 && p.y < floor * 3.1 + 3)).toBe(true);
      for (const p of back) {
        expect(p.z).toBeLessThan(-DEEP + 0.1);
        expect(p.z).toBeGreaterThan(-DEEP - 1.6);
        expect(Math.abs(p.x)).toBeLessThan(wide / 2);
      }
    }
  });

  it('up the hill look at those who come, and out of town', () => {
    const sides = ([open]: number[]) => {
      const h = new Houses();
      const at = added(h, () => hillHouse(h, rng(4), { open }));
      const wide = 7 + rng(4)() * 3;
      // what stands out from the wall on that side, over the footing and under the roof
      return [-1, 1].map((e) => at.some((p) => p.y > 1.4 && p.y < 4 && Math.abs(p.z) < 3.5 && p.x * e > wide / 2 + 0.07));
    };
    expect(sides([0])).toEqual([true, false]);
    expect(sides([1])).toEqual([true, true]);
    expect(sides([-1])).toEqual([true, false]);
  });
});
