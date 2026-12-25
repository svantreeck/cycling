import * as THREE from 'three/webgpu';
import { beforeAll, expect, it, vi } from 'vitest';
import { Kit } from './kit';
import { skirt } from './roofs';

beforeAll(() => {
  const pen: object = new Proxy({}, { get: () => () => {}, set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
});

it('runs four slopes of tiles round a flat roof, all facing out and up, that meet at the corners', () => {
  const k = new Kit();
  skirt(k, { of: 'slate', color: '#5f6573' }, { w: 30, d: 16, h: 1, inset: 2, y: 10, z: -3 });
  const g = k.build(new THREE.MeshLambertMaterial({ vertexColors: true }))!.geometry;
  const box = new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);
  expect(box.min.toArray()).toEqual([-15, 10, -11]);
  expect(box.max.toArray()).toEqual([15, 11, 5]);
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
  const corners = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    expect(n.getY(i)).toBeGreaterThan(0);
    expect(n.getX(i) * p.getX(i) + n.getZ(i) * (p.getZ(i) + 3)).toBeGreaterThan(0);
    corners.set([p.getX(i), p.getY(i), p.getZ(i)].map((v) => v.toFixed(3)).join(), 1);
  }
  expect(corners.size).toBe(8);
});
