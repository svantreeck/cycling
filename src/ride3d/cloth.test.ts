import * as THREE from 'three/webgpu';
import { bothSides, drape } from './cloth';
import { Kit } from './kit';

// a pen that takes any stroke: the cloth's picture itself doesn't matter here
const pen: object = new Proxy({}, { get: (_t, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}), set: () => true });
beforeAll(() => void vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) }));
afterAll(() => void vi.unstubAllGlobals());

const built = (draw: (k: Kit) => void) => {
  const k = new Kit();
  draw(k);
  return (k.build(new THREE.MeshLambertMaterial({ vertexColors: true })) as THREE.Mesh).geometry;
};

it('has folds of its own, wherever it hangs', () => {
  const [a, b] = [0, 0.9].map((x) => built((k) => drape(k, '#2f4f7f', 0.8, 1, 0.04, { x, y: 2 })));
  a.computeBoundingBox();
  b.computeBoundingBox();
  expect(a.boundingBox!.getCenter(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3) + 0)).toEqual([0, 2, 0]);
  expect(b.boundingBox!.getCenter(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3) + 0)).toEqual([0.9, 2, 0]);
  expect([...a.getAttribute('uv').array]).not.toEqual([...b.getAttribute('uv').array]);
});

it('is there from both sides where it is flat', () => {
  const g = bothSides([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]]);
  g.computeVertexNormals();
  const n = g.getAttribute('normal');
  expect(n.count).toBe(12);
  expect(Array.from({ length: 4 }, (_, i) => n.getZ(i * 3))).toEqual([1, -1, 1, -1]);
});
