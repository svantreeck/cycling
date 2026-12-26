import * as THREE from 'three/webgpu';
import { Glance } from './hidden';

const [W, H] = [64, 32];
/** looking along -z from the middle of the world */
const camera = new THREE.PerspectiveCamera(60, W / H, 0.1, 10_000);
camera.coordinateSystem = THREE.WebGPUCoordinateSystem;
camera.updateProjectionMatrix();
const viewOf = (c: THREE.PerspectiveCamera) => {
  c.updateMatrixWorld();
  return new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
};
/** `far` and `water` for each square, from the top left */
const glance = (far: (x: number, y: number) => number, water: (x: number, y: number) => boolean = () => false) => {
  const all = Array.from({ length: W * H }, (_, i) => [i % W, Math.floor(i / W)] as const);
  return new Glance(Float32Array.from(all, ([x, y]) => far(x, y)), Uint8Array.from(all, ([x, y]) => +water(x, y)), W, H, viewOf(camera));
};
const box = (x: number, y: number, z: number, side = 4) => new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(x, y, z), new THREE.Vector3(side, side, side));

it('hides what lies wholly behind something, and nothing else', () => {
  const wall = glance(() => 50);
  expect(wall.hides(box(0, 0, -200))).toBe(true);
  expect(wall.hides(box(0, 0, -30))).toBe(false);
  // it sticks out in front
  expect(wall.hides(box(0, 0, -51))).toBe(false);
  // the camera is in it
  expect(wall.hides(box(0, 0, 0, 1000))).toBe(false);
});

it('shows what can be seen past an edge or through a gap, up or down and to either side', () => {
  const left = glance((x) => (x < W / 2 ? 50 : 1000));
  expect(left.hides(box(-60, 0, -200))).toBe(true);
  expect(left.hides(box(60, 0, -200))).toBe(false);
  // it's nearly at the edge, and by the time this is known you've moved on
  expect(left.hides(box(-6, 0, -200))).toBe(false);
  const low = glance((_, y) => (y >= H / 2 ? 50 : 1000));
  expect(low.hides(box(0, -20, -200))).toBe(true);
  expect(low.hides(box(0, 20, -200))).toBe(false);
});

it('hides in the water only what it can say something about', () => {
  const wall = glance(() => 50);
  expect(wall.hides(box(0, 0, -200), true)).toBe(true);
  // you don't see this high, but the water may show it
  expect(wall.hides(box(0, 150, -200))).toBe(true);
  expect(wall.hides(box(0, 150, -200), true)).toBe(false);
});

it('says where water shows, wherever another camera has it by now', () => {
  expect(glance(() => 50).waterIn(viewOf(camera))).toBeNull();
  const pond = glance(() => 50, (x, y) => x >= 40 && x < 44 && y >= 20 && y < 22);
  const at = pond.waterIn(viewOf(camera))!;
  expect(at.min.x).toBeLessThan((40 / W) * 2 - 1);
  expect(at.max.x).toBeGreaterThan((44 / W) * 2 - 1);
  expect(at.max.x).toBeLessThan(0.6);
  expect(at.min.y).toBeLessThan(1 - (22 / H) * 2);
  expect(at.max.y).toBeGreaterThan(1 - (20 / H) * 2);
  // turned to the right, it lies further to the left
  const turned = camera.clone();
  turned.coordinateSystem = camera.coordinateSystem;
  turned.updateProjectionMatrix();
  turned.rotation.y = -0.1;
  expect(pond.waterIn(viewOf(turned))!.max.x).toBeLessThan(at.max.x - 0.05);
});
