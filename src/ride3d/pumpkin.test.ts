import * as THREE from 'three/webgpu';
import { pumpkin } from './pumpkin';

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
