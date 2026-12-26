import * as THREE from 'three/webgpu';
import { Beacons } from './beacons';

const at = (x: number, z = 0) => new THREE.Vector3(x, 5, z);
const made = () => new Beacons([
  { at: at(0), color: '#ff0000', h: 16 },
  { at: at(4000), color: '#00ff00', h: 60 },
  { at: at(8000), color: '#0000ff', h: 16 },
]);
const parts = (b: Beacons) => b.group.children as THREE.InstancedMesh[];
const colorOf = (m: THREE.InstancedMesh) => {
  const c = new THREE.Color();
  m.getColorAt(0, c);
  return `#${c.getHexString()}`;
};

it('draws those near enough, each as tall as it is, with its gem', () => {
  const b = made();
  b.update(0, at(2000));
  const [light, gems] = parts(b);
  expect([light.count, gems.count]).toEqual([2, 2]);
  const m = new THREE.Matrix4();
  light.getMatrixAt(1, m);
  const box = new THREE.Box3().setFromBufferAttribute(light.geometry.getAttribute('position') as THREE.BufferAttribute).applyMatrix4(m);
  expect([box.min.y, box.max.y]).toEqual([5, 65]);
  gems.getMatrixAt(1, m);
  const gem = new THREE.Vector3().setFromMatrixPosition(m);
  expect(gem.x).toBe(4000);
  expect(gem.y).toBeCloseTo(7.2);
});

it('gives each its own color, also once another has taken its place', () => {
  const b = made();
  b.update(0, at(0));
  expect(parts(b).map(colorOf)).toEqual(['#ff0000', '#ff0000']);
  b.update(0, at(8000));
  expect(parts(b).map((m) => m.count)).toEqual([1, 1]);
  expect(parts(b).map(colorOf)).toEqual(['#0000ff', '#0000ff']);
});

it('draws nothing where there are none, and turns the gems as time goes by', () => {
  const b = made();
  b.update(0, at(20_000));
  expect(parts(b).every((m) => !m.visible)).toBe(true);
  const turn = () => [...parts(b)[1].instanceMatrix.array.slice(0, 12)];
  b.update(0, at(0));
  const was = turn();
  b.update(0.5, at(0));
  expect(turn()).not.toEqual(was);
});
