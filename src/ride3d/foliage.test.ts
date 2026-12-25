import * as THREE from 'three/webgpu';
import { SPAN_M } from './coverings';
import { downhill } from './foliage';

/** how far the picture moves (m) along each edge of every face, beside how far the edge goes and how far it climbs */
function edges(g: THREE.BufferGeometry, size: [number, number, number]) {
  const [p, uv] = [g.getAttribute('position'), g.getAttribute('uv')];
  const at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i).multiply(new THREE.Vector3(...size));
  const on = (i: number) => new THREE.Vector2().fromArray(uv.array, i * 2).multiplyScalar(SPAN_M);
  return Array.from({ length: p.count }, (_, i) => {
    const next = i % 3 === 2 ? i - 2 : i + 1;
    const [went, moved] = [at(next).sub(at(i)), on(next).sub(on(i))];
    return { long: went.length(), climb: went.y, moved: moved.length(), up: moved.y };
  });
}

describe('needles, leaves and bark', () => {
  it.each([['a cone', new THREE.ConeGeometry(2, 5, 7)], ['a round top', new THREE.IcosahedronGeometry(1, 1)], ['a box', new THREE.BoxGeometry(1, 3, 2)]] as const)('keep their size and hang downhill on %s', (_n, shape) => {
    const size: [number, number, number] = [1.5, 2, 1.5];
    for (const e of edges(downhill(shape.clone(), size), size)) {
      expect(e.moved).toBeCloseTo(e.long, 3);
      // the picture's top is never lower down the face
      if (Math.abs(e.climb) > 1e-3) expect(Math.sign(e.up)).toBe(Math.sign(e.climb));
    }
  });
});
