import * as THREE from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { BOX, Kit } from './kit';
import { snowOn, type Lying } from './snowCap';

const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

/** a box, with its foot on y */
const box = (wide: number, high: number, deep: number, x = 0, y = 0, z = 0, tilt = 0): Lying => {
  const g = new THREE.BoxGeometry(wide, high, deep).toNonIndexed().rotateZ(tilt).translate(x, y + high / 2, z);
  return { at: g.getAttribute('position').array, snowy: true };
};
const ys = (snow: Float32Array) => Array.from(snow).filter((_, i) => i % 3 === 1);
/** the ups of all its faces */
const ups = (at: ArrayLike<number>) =>
  Array.from({ length: at.length / 9 }, (_, i) => {
    const [a, b, c] = [0, 3, 6].map((k) => new THREE.Vector3().fromArray(at as number[], i * 9 + k));
    return b.sub(a).cross(c.sub(a)).normalize().y;
  });

describe('snow that lies on things', () => {
  it('takes the place of what it covers, and leaves the rest', () => {
    const [{ bare, snow }] = snowOn([box(3, 1, 2)]);
    // the four sides and the bottom, without the top
    expect(bare).toHaveLength(10);
    expect(Math.max(...ys(snow!))).toBeGreaterThan(1.1);
    expect(Math.max(...ys(snow!))).toBeLessThan(1.35);
    // it hangs over the edge a little, and its foot is lower than that: no gap to look into
    expect(Math.min(...ys(snow!))).toBeLessThan(1);
    const xs = Array.from(snow!).filter((_, i) => i % 3 === 0);
    expect(Math.max(...xs)).toBeGreaterThan(1.5);
    expect(Math.max(...xs)).toBeLessThan(1.6);
    // all of it can be seen from above
    for (const up of ups(snow!)) expect(up).toBeGreaterThan(0);
  });

  it('lies on a roof, not on what is under it, and a chimney does not keep it off', () => {
    const [table, roof, chimney] = snowOn([box(1, 1, 1), box(6, 0.2, 6, 0, 3), box(0.6, 2, 0.6, 1.5, 3.2, 1.5)]);
    expect(table.snow).toBeNull();
    expect(table.bare).toHaveLength(12);
    expect(roof.snow).not.toBeNull();
    expect(chimney.snow).not.toBeNull();
  });

  it('slides off what is steep, and none stays on what is narrow', () => {
    const lies = (thing: Lying) => snowOn([thing])[0].snow !== null;
    expect(lies(box(3, 0.1, 3, 0, 0, 0, 0.8))).toBe(true);
    expect(lies(box(3, 0.1, 3, 0, 0, 0, 1.1))).toBe(false);
    expect(lies(box(4, 0.1, 0.3))).toBe(true);
    expect(lies(box(4, 0.1, 0.1))).toBe(false);
  });

  it('is less deep on a wall than on a roof', () => {
    const deep = (wide: number) => Math.max(...ys(snowOn([box(8, 1, wide)])[0].snow!)) - 1;
    expect(deep(0.4)).toBeLessThan(0.12);
    expect(deep(5)).toBeGreaterThan(0.2);
  });

  it('is there only on what a kit has high enough up', () => {
    const build = (snowy?: (x: number, y: number) => boolean) => {
      const k = new Kit();
      if (snowy) k.snowy = snowy;
      for (const y of [0, 100]) k.push(0, y, y), k.add(BOX, '#808080', { sx: 2, sy: 1, sz: 2 }), k.pop();
      const at: number[] = [];
      k.build(new THREE.MeshLambertMaterial())!.traverse((o) => at.push(...ys((o as THREE.Mesh).geometry.getAttribute('position').array as Float32Array)));
      return { low: Math.max(...at.filter((y) => y < 50)), high: Math.max(...at) };
    };
    const [without, partly] = [build(), build((_x, y) => y > 50)];
    expect(partly.low).toBeCloseTo(without.low);
    expect(partly.high).toBeGreaterThan(without.high + 0.1);
  });
});
