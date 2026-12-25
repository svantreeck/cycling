import * as THREE from 'three/webgpu';
import { mirrorCamera, narrow, pixelsOf } from './reflections';
import { surfaceOf, waterView } from './waterView';

const sheet = (x0: number, x1: number, z0: number, z1: number, y = 0) => {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return surfaceOf(new THREE.Mesh(g));
};
const looking = () => {
  const camera = new THREE.PerspectiveCamera(60, 1.5, 0.6, 6000);
  camera.position.set(0, 10, 0);
  camera.lookAt(0, 10, 100);
  camera.updateMatrixWorld();
  return { camera, view: new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse) };
};

it('finds the strip of the screen a lake lies in', () => {
  const { view } = looking();
  const up = (z: number) => new THREE.Vector3(0, 0, z).applyMatrix4(view).y;
  const part = waterView([sheet(-9000, 9000, 200, 2000)], view, 0, 5)!;
  expect(part.min.x).toBeCloseTo(-1);
  expect(part.max.x).toBeCloseTo(1);
  expect(part.min.y).toBeCloseTo(up(200));
  expect(part.max.y).toBeCloseTo(up(2000));
});

it('sees water reach the bottom of the screen when it goes on under the camera', () => {
  const part = waterView([sheet(-9000, 9000, -500, 2000)], looking().view, 0, 5)!;
  expect(part.min.y).toBeCloseTo(-1);
});

it('passes over water behind the camera, or at another height than the mirror', () => {
  const { view } = looking();
  expect(waterView([sheet(-50, 50, -500, -20)], view, 0, 5)).toBeNull();
  expect(waterView([sheet(-50, 50, 100, 200, 7)], view, 0, 5)).toBeNull();
});

it('puts everything in the same pixels as when it draws the whole picture', () => {
  const { camera, view } = looking();
  const part = waterView([sheet(20, 60, 100, 200)], view, 0, 5)!;
  [part.min.x, part.max.x] = [-part.max.x, -part.min.x];
  const under = new THREE.PerspectiveCamera();
  mirrorCamera(camera, 0, under);
  const treetop = new THREE.Vector3(70, 6, 180);
  const pixel = (n: number, from: number, size: number) => from + (n / 2 + 0.5) * size;
  const whole = treetop.clone().project(under);
  const p = pixelsOf(part, 810, 540);
  expect(p.z * p.w).toBeLessThan((810 * 540) / 8);
  narrow(under, p, 810, 540);
  const seen = treetop.clone().project(under);
  expect(pixel(seen.x, p.x, p.z)).toBeCloseTo(pixel(whole.x, 0, 810), 3);
  expect(pixel(seen.y, p.y, p.w)).toBeCloseTo(pixel(whole.y, 0, 540), 3);
});
