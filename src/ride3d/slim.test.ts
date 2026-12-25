import * as THREE from 'three';
import { Kit } from './kit';
import { packed, slim } from './slim';

const back = (p: Uint8Array) => [0, 1, 2].map((k) => (p[k] / p[3]) ** 2);

it('keeps colors to within what a screen can show, brighter than white too', () => {
  for (const c of [[0, 0, 0], [1, 1, 1], [0.02, 0.01, 0.03], [0.5, 0.25, 0.7], [1.8, 1.1, 0.4], [1.02, 0.3, 0.1]]) {
    const got = back(packed(c));
    // as the screen steps, not as the light does
    got.forEach((x, k) => expect(Math.abs(Math.sqrt(x) - Math.sqrt(c[k]))).toBeLessThan(0.004));
  }
});

it('has a place in the shaders of three.js to unpack them', () => {
  expect(THREE.ShaderChunk.color_vertex).toMatch(/TRUE_ALPHA\s+vColor \*= color;\s+#else\s+vColor\.rgb \*= color\.rgb/);
});

it('drops which way faces look only where nothing asks, and what the graphics card has, but not from shared shapes', () => {
  const make = (mat: THREE.Material) => {
    const k = new Kit();
    k.add(new THREE.BoxGeometry(1, 1, 1), '#f00');
    return k.build(mat)!;
  };
  const [plain, smooth] = [make(new THREE.MeshLambertMaterial({ flatShading: true })), make(new THREE.MeshLambertMaterial())];
  const loose = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshLambertMaterial({ flatShading: true }));
  slim(new THREE.Group().add(plain, smooth, loose));
  expect(plain.geometry.hasAttribute('normal')).toBe(false);
  expect(smooth.geometry.hasAttribute('normal')).toBe(true);
  expect(plain.geometry.getAttribute('color')).toMatchObject({ itemSize: 4, normalized: true, count: 36 });
  expect(loose.geometry.hasAttribute('normal')).toBe(true);
  for (const m of [plain, loose]) (m.geometry.getAttribute('position') as THREE.BufferAttribute).onUploadCallback();
  expect(plain.geometry.getAttribute('position').array).toHaveLength(0);
  expect(plain.geometry.getAttribute('position').count).toBe(36);
  expect(loose.geometry.getAttribute('position').array.length).toBeGreaterThan(0);
});
