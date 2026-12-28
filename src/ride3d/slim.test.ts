import * as THREE from 'three/webgpu';
import { Kit } from './kit';
import { measure, packed, slim, welded } from './slim';

const back = (p: Uint8Array) => [0, 1, 2].map((k) => (p[k] / p[3]) ** 2);

it('keeps colors to within what a screen can show, brighter than white too', () => {
  for (const c of [[0, 0, 0], [1, 1, 1], [0.02, 0.01, 0.03], [0.5, 0.25, 0.7], [1.8, 1.1, 0.4], [1.02, 0.3, 0.1]]) {
    const got = back(packed(c));
    // as the screen steps, not as the light does
    got.forEach((x, k) => expect(Math.abs(Math.sqrt(x) - Math.sqrt(c[k]))).toBeLessThan(0.004));
  }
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
  expect(plain.geometry.getAttribute('color')).toMatchObject({ itemSize: 4, normalized: true, count: 8 });
  expect(plain.geometry.index!.count).toBe(36);
  expect(loose.geometry.hasAttribute('normal')).toBe(true);
  for (const m of [plain, loose]) (m.geometry.getAttribute('position') as THREE.BufferAttribute).onUploadCallback();
  expect(plain.geometry.getAttribute('position').array).toHaveLength(0);
  expect(plain.geometry.getAttribute('position').count).toBe(8);
  expect(loose.geometry.getAttribute('position').array.length).toBeGreaterThan(0);
});

describe('corners that are alike', () => {
  const drawnFrom = (g: THREE.BufferGeometry) => [...g.toNonIndexed().getAttribute('position').array];

  it('are kept once, with every triangle where it was', () => {
    const ball = new THREE.IcosahedronGeometry(1, 2).deleteAttribute('uv');
    const [smooth, faceted] = [welded(ball, false), welded(ball, true)];
    expect(ball.getAttribute('position').count).toBe(540);
    expect(faceted.getAttribute('position').count).toBe(92);
    expect(faceted.hasAttribute('normal')).toBe(false);
    expect(smooth.hasAttribute('normal')).toBe(true);
    for (const g of [smooth, faceted]) drawnFrom(g).forEach((x, i) => expect(x).toBeCloseTo(ball.getAttribute('position').array[i], 3));
  });

  it('are not the same if anything about them differs', () => {
    const box = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    // each side has a picture of its own, and looks its own way
    expect(welded(box, true).getAttribute('position').count).toBeGreaterThan(8);
    const bare = box.clone().deleteAttribute('uv');
    expect(welded(bare, false).getAttribute('position').count).toBe(24);
    expect(welded(bare, true).getAttribute('position').count).toBe(8);
  });

  it('are shared by everything that is drawn from the same shape, and left alone where each of many has something of its own', () => {
    const ball = new THREE.IcosahedronGeometry(1, 0).deleteAttribute('uv');
    const mat = new THREE.MeshLambertMaterial({ flatShading: true });
    const [a, b] = [new THREE.InstancedMesh(ball, mat, 5), new THREE.InstancedMesh(ball, mat, 9)];
    slim(new THREE.Group().add(a, b));
    expect(a.geometry).toBe(b.geometry);
    expect(a.geometry.getAttribute('position').count).toBe(12);
    const own = new THREE.IcosahedronGeometry(1, 0).setAttribute('hat', new THREE.InstancedBufferAttribute(new Float32Array(9), 3));
    expect(welded(own, true)).toBe(own);
  });
});

it('measures a shape as three.js does, and leaves what has been measured as it is', () => {
  const [ours, theirs] = [0, 1].map(() => new THREE.TorusKnotGeometry(3, 1, 40, 9).translate(4, -7, 2));
  measure(ours);
  theirs.computeBoundingBox();
  theirs.computeBoundingSphere();
  expect(ours.boundingBox).toEqual(theirs.boundingBox);
  expect(ours.boundingSphere!.center.distanceTo(theirs.boundingSphere!.center)).toBeLessThan(1e-9);
  expect(ours.boundingSphere!.radius).toBeCloseTo(theirs.boundingSphere!.radius, 9);
  const wide = (ours.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 99));
  ours.boundingBox = null;
  expect(measure(ours).boundingSphere).toBe(wide);
  expect(ours.boundingBox).toEqual(theirs.boundingBox);
});
