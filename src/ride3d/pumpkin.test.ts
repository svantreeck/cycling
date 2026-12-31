import * as THREE from 'three/webgpu';
import { Kit } from './kit';
import { pumpkin, Pumpkins } from './pumpkin';

it('shows its outside all over, leaves and all: they are drawn from one side only', () => {
  const g = pumpkin();
  const [at, normal, index] = [g.getAttribute('position'), g.getAttribute('normal'), g.index!];
  const [a, b, c, n, sum] = Array.from({ length: 5 }, () => new THREE.Vector3());
  for (let i = 0; i < index.count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(at, index.getX(i + k)));
    sum.set(0, 0, 0);
    for (let k = 0; k < 3; k++) sum.add(n.fromBufferAttribute(normal, index.getX(i + k)));
    expect(b.sub(a).cross(c.sub(a)).dot(sum), `triangle ${i / 3}`).toBeGreaterThan(0);
  }
});

it('has few triangles: there are a thousand in a field', () => {
  expect(pumpkin().index!.count / 3).toBeLessThan(120);
});

it('lies where it was put once it is picked, as wide as was asked, and without its leaves', () => {
  const [k, crop] = [new Kit(), new Pumpkins()];
  k.push(10, 2, -5, 1);
  crop.add(k, 3, 0.5, 0, 0.6);
  const { x, y, z } = k.point(3, 0.5, 0);
  const g = crop.build(new THREE.MeshLambertMaterial({ vertexColors: true }))!.geometry;
  const box = new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);
  expect(box.min.y).toBeCloseTo(y, 5);
  expect(box.getCenter(new THREE.Vector3()).setY(y).distanceTo(new THREE.Vector3(x, y, z))).toBeLessThan(0.03);
  expect(box.max.x - box.min.x).toBeGreaterThan(0.54);
  expect(box.max.x - box.min.x).toBeLessThan(0.61);
  expect(g.index!.count / 3).toBeLessThan(90);
});
