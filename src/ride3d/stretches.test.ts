import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { stretches } from './stretches';

it('cuts a strip into stretches, with every triangle in one of them where it was', () => {
  const n = 200;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: n + 1 }, (_, i) => [i * 6, 0, 0, i * 6, 0, 4]).flat(), 3));
  g.setAttribute('lay', new THREE.Float32BufferAttribute(Array.from({ length: n + 1 }, (_, i) => [0, i * 6, 4, i * 6]).flat(), 2));
  g.setAttribute('tint', new THREE.BufferAttribute(Uint8Array.from({ length: (n + 1) * 2 }, (_, i) => i % 256), 1, true));
  g.setIndex(Array.from({ length: n }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
  const all = stretches(g, n * 6);
  expect(all.length).toBe(3);
  const said = (of: THREE.BufferGeometry) =>
    Array.from({ length: of.index!.count / 3 }, (_, t) => [0, 1, 2].map((k) => of.index!.getX(t * 3 + k)).map((v) => [of.getAttribute('position').getX(v), of.getAttribute('position').getZ(v), of.getAttribute('tint').getX(v)].join()).join(' '));
  expect(all.flatMap(said)).toEqual(said(g));
  for (const s of all) {
    s.computeBoundingSphere();
    expect(s.boundingSphere!.radius).toBeLessThan(210);
    expect(s.getAttribute('tint').normalized).toBe(true);
  }
});
