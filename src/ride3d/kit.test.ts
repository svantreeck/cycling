import * as THREE from 'three/webgpu';
import { BLOB, BOX, CYL8, Kit, ROCK, WHEEL } from './kit';

const FLAT = new THREE.MeshLambertMaterial({ flatShading: true });
const SMOOTH = new THREE.MeshLambertMaterial();

/** each triangle's corners and color, whichever way they're kept */
function triangles(mesh: THREE.Mesh) {
  const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const [p, c] = [g.getAttribute('position'), g.getAttribute('color')];
  return Array.from({ length: p.count }, (_, i) => [p.getX(i), p.getY(i), p.getZ(i), ...[c.getX(i), c.getY(i), c.getZ(i)].map((x) => (c.itemSize === 4 ? (x / c.getW(i)) ** 2 : x))]);
}

function fill(k: Kit) {
  k.push(3, 1, -2, 0.7, 0.2, 1.5);
  for (const [i, g] of [BOX, CYL8, ROCK, BLOB, WHEEL].entries()) k.add(g, ['#c33', '#fff', '#024'][i % 3], { x: i, ry: i, sx: 1 + i / 3, sy: -1 });
  k.pop();
  // striped by where each triangle is
  k.add(BLOB, (_x, y) => (y > 0 ? '#ff0' : '#00f'), { y: 9 });
  k.tube(CYL8, '#0f0', new THREE.Vector3(0, 0, 0), new THREE.Vector3(4, 5, 6), 0.3);
  return k;
}

it('makes the same shape for a flat material as for any other, from fewer corners', () => {
  const [flat, smooth] = [FLAT, SMOOTH].map((mat) => fill(new Kit()).build(mat)!);
  const [a, b] = [triangles(flat), triangles(smooth)];
  expect(a).toHaveLength(b.length);
  a.forEach((v, i) => v.forEach((x, k) => expect(Math.abs(x - b[i][k])).toBeLessThan(0.01)));
  expect(flat.geometry.getAttribute('position').count).toBeLessThan(b.length / 2);
  expect(flat.userData.ends).toEqual(smooth.userData.ends);
  expect(flat.geometry.boundingSphere!.radius).toBeCloseTo(smooth.geometry.boundingSphere!.radius, 4);
});

it('sees when a shape has been changed since it was last used', () => {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const width = () => {
    const k = new Kit();
    k.add(g, '#fff');
    const mesh = k.build(FLAT)!;
    return new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3()).x;
  };
  expect(width()).toBe(1);
  g.scale(3, 1, 1);
  expect(width()).toBe(3);
  const k = new Kit();
  k.add(g, '#fff');
  g.scale(2, 1, 1);
  expect(() => k.build(SMOOTH)).toThrow('changed');
});
