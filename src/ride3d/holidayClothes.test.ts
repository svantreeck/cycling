import * as THREE from 'three/webgpu';
import { forBeach, forSnow } from './holidayClothes';
import { hasHat, isShirtless, outfit } from './outfits';
import { ownColors } from './tailor';
import { COLORS, Weebles } from './weeble';

type Someone = Parameters<typeof forSnow>[0][number];
const many = (p: Someone = {}) => Array.from({ length: 200 }, () => ({ ...p }));
const kinds = (people: Someone[]) => new Set(people.map((p) => p.wears));

describe('what people wear in the snow', () => {
  it('is something warm for everyone, and little ones have no skis on their shoulder', () => {
    expect(kinds(forSnow(many(), 1))).toEqual(new Set(['woolly', 'furs', 'skier', 'skis']));
    expect(kinds(forSnow(many({ size: 0.68 }), 1))).toEqual(new Set(['snowsuit', 'woolly']));
    expect(kinds(forSnow(many({ pose: 'sit' }), 1))).not.toContain('skis');
  });

  it("isn't changed for those at work", () => {
    expect(kinds(forSnow(many({ wears: 'ranger' }), 1))).toEqual(new Set(['ranger']));
  });
});

describe('what people wear at the beach', () => {
  it('leaves nobody in a bobble hat or in white', () => {
    for (const passing of [false, true])
      for (const p of [{}, { size: 0.68 }, { pose: 'swim' as const }]) {
        const people = forBeach(many(p), 2, passing);
        for (const { wears, shirt } of people) {
          expect(wears && isShirtless(wears) && hasHat(wears)).toBe(true);
          const { r, g, b } = new THREE.Color(shirt);
          expect(Math.min(r, g, b), `${shirt}`).toBeLessThan(0.6);
        }
      }
  });

  it('has a shirt with it for those who only pass by, and a ring for some of the little ones', () => {
    expect(kinds(forBeach(many(), 2, true))).toEqual(new Set(['hawaii', 'striped', 'swimsuit']));
    expect(kinds(forBeach(many({ size: 0.68, pose: 'swim' }), 2))).toContain('floating');
    expect(kinds(forBeach(many(), 2))).not.toContain('floating');
  });
});

describe("the wearer's own colors", () => {
  it('are told apart from the colors clothes have themselves', () => {
    const takes = (o: 'woolly' | 'ferryman') => new Set((outfit(o).geometry.getAttribute('takes')?.array ?? []) as Float32Array);
    // shirt and hat, and those of its own
    expect(takes('woolly')).toEqual(new Set([0, 3, 4]));
    expect(outfit('woolly').own).toBe(true);
    expect(takes('ferryman').size).toBe(0);
    expect(outfit('ferryman').own).toBe(false);
    // what stood for them is gone from the colors
    expect(Math.max(...(outfit('woolly').geometry.getAttribute('color').array as Float32Array))).toBeLessThanOrEqual(1);
    const g = new THREE.BufferGeometry().setAttribute('color', new THREE.BufferAttribute(new Float32Array([1, 0.5, 0.2]), 3));
    expect(ownColors(g)).toBe(false);
  });

  it('are kept where there is no hat, and swimwear is in the color of the shirt that is not there', () => {
    const w = new Weebles(['#ff0000', '#ff0000'], 3, ['woolly', 'trunks']);
    const color = (i: number, k: number) => [...w.colors.slice((i * COLORS + k) * 3, (i * COLORS + k + 1) * 3)];
    // no bobble hat, but the scarf still has its color
    expect(color(0, 3)[0]).toBeLessThan(0);
    expect(color(1, 3)[0]).toBeCloseTo(-1.001);
    // no shirt: skin instead
    expect(color(1, 0)).toEqual(color(1, 1));
    expect(color(0, 0)).toEqual([1, 0, 0]);
  });
});
