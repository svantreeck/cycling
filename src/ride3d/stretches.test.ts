import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { stretches } from './stretches';

/** a road 4 m wide through those points, with a mark of its own on each corner */
function strip(at: (d: number) => [number, number], lengthM: number) {
  const n = lengthM / 6;
  const g = new THREE.BufferGeometry();
  const ds = Array.from({ length: n + 1 }, (_, i) => i * 6);
  g.setAttribute('position', new THREE.Float32BufferAttribute(ds.flatMap((d) => [at(d)[0], 0, at(d)[1], at(d)[0], 0, at(d)[1] + 4]), 3));
  g.setAttribute('lay', new THREE.Float32BufferAttribute(ds.flatMap((d) => [0, d, 4, d]), 2));
  g.setAttribute('tint', new THREE.BufferAttribute(Uint8Array.from({ length: (n + 1) * 2 }, (_, i) => i % 256), 1, true));
  return g.setIndex(Array.from({ length: n }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat());
}
const said = (of: THREE.BufferGeometry) =>
  Array.from({ length: of.index!.count / 3 }, (_, t) => [0, 1, 2].map((k) => of.index!.getX(t * 3 + k)).map((v) => [of.getAttribute('position').getX(v), of.getAttribute('position').getZ(v), of.getAttribute('tint').getX(v)].join()).join(' '));

it('cuts a road into stretches, with every triangle in one of them where it was', () => {
  const g = strip((d) => [d, 100], 6000);
  const all = stretches(g, 6000);
  expect(all).toHaveLength(3);
  expect(all.flatMap(said)).toEqual(said(g));
  for (const s of all) {
    s.computeBoundingSphere();
    expect(s.boundingSphere!.radius).toBeLessThan(1400);
    expect(s.getAttribute('tint').normalized).toBe(true);
  }
});

it('has what lies in one part of the land in one, though the road leaves it and comes back', () => {
  // out for 3 km, and back 50 m beside that
  const g = strip((d) => (d < 3000 ? [d, 100] : [6000 - d, 150]), 6000);
  const all = stretches(g, 6000);
  expect(all).toHaveLength(2);
  expect(all.flatMap(said).sort()).toEqual(said(g).sort());
});
