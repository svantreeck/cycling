import { describe, expect, it } from 'vitest';
import { wornAt, wornShape } from './worn';

const worn = { rounds: [{ x: 0, z: 0, r: 6 }], ways: [{ from: { x: 0, z: 0 }, to: { x: 14, z: 0 }, half: 0.8 }], fire: { x: 0, z: 0, r: 2 } };
const slope = { x: 0.2, z: -0.1 };
const heightAt = (x: number, z: number) => 5 + slope.x * x + slope.z * z;

describe('ground worn bare', () => {
  it('is worn round the fire and along the ways from it', () => {
    expect(wornAt(worn, 0, 0)).toBe(6);
    expect(wornAt(worn, 0, 7)).toBe(-1);
    expect(wornAt(worn, 12, 0)).toBeCloseTo(0.8);
    expect(wornAt(worn, 12, 1.8)).toBeCloseTo(-1);
    // past the end of the way
    expect(wornAt(worn, 17, 0)).toBeCloseTo(-2.2);
  });

  it('lies just over the land, is lit like it, and has nothing where it cannot be worn', () => {
    const g = wornShape(worn, heightAt, () => slope);
    const [at, way, lay] = ['position', 'normal', 'worn'].map((name) => g.getAttribute(name));
    expect(at.count).toBeGreaterThan(200);
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      expect(y - heightAt(x, z)).toBeCloseTo(0.03);
      expect(-way.getX(i) / way.getY(i)).toBeCloseTo(slope.x);
      expect(lay.getX(i)).toBeCloseTo(wornAt(worn, x, z));
      expect(lay.getX(i)).toBeGreaterThan(-2.2);
      expect(lay.getY(i)).toBeCloseTo(Math.hypot(x, z) / 2, 4);
    }
    // seen from above
    const [a, b, c] = [0, 1, 2].map((k) => g.index!.getX(k)).map((i) => [at.getX(i), at.getZ(i)]);
    expect((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])).toBeGreaterThan(0);
  });
});
