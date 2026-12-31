import * as THREE from 'three/webgpu';
import { awayFrom, shadowReach, View } from './view';

type Ball = [x: number, y: number, z: number, r: number];
const ball = (x: number, y: number, z: number, r = 5): Ball => [x, y, z, r];
/** 10 m up, looking along x and a little down */
const camera = new THREE.PerspectiveCamera(50, 1.6, 0.5, 6000);
camera.position.set(0, 10, 0);
camera.lookAt(100, -10, 0);
camera.updateMatrixWorld();

it('sees what is ahead, not what is behind', () => {
  const v = new View();
  v.look(camera, null);
  expect(v.holds(...ball(100, 0, 0))).toBe(true);
  expect(v.holds(...ball(-100, 0, 0))).toBe(false);
});

it('tells how much of a box is there, as three.js would of each of its corners', () => {
  const v = new View();
  v.look(camera);
  const sides = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  const n = [0, 0, 0];
  for (let i = 0; i < 3000; i++) {
    const u = (k: number) => ((i * k) % 997) / 997;
    const [x, y, z] = [u(131) * 300 - 60, u(457) * 80 - 40, u(613) * 300 - 150];
    const [hx, hy, hz] = [1 + u(271) * 20, 1 + u(77) * 10, 1 + u(389) * 20];
    const box = new THREE.Box3(new THREE.Vector3(x - hx, y - hy, z - hz), new THREE.Vector3(x + hx, y + hy, z + hz));
    const corners = Array.from({ length: 8 }, (_, c) => new THREE.Vector3(x + (c & 1 ? hx : -hx), y + (c & 2 ? hy : -hy), z + (c & 4 ? hz : -hz)));
    const sees = v.sees({ x, y, z, hx, hy, hz });
    expect(sees).toBe(!sides.intersectsBox(box) ? 0 : corners.every((c) => sides.containsPoint(c)) ? 2 : 1);
    n[sees]++;
  }
  expect(Math.min(...n)).toBeGreaterThan(200);
});

it('tells how far off a box is', () => {
  const box = { x: 10, y: 0, z: 0, hx: 2, hy: 1, hz: 3 };
  expect([[10, 0.5, 2], [15, 0, 0], [15, 5, 3], [0, 0, -9]].map(([x, y, z]) => awayFrom(box, { x, y, z }))).toEqual([0, 3, 5, 10]);
});

// 20 degrees up, behind the camera: shadows fall ahead of it
const SUN = new THREE.Vector3(-Math.cos(0.35), Math.sin(0.35), 0);

it('sees what is out of the picture by the shadow it casts into it', () => {
  const v = new View();
  v.look(camera, null);
  const flat = () => 0;
  const near = ball(-14, 10, 0, 10);
  expect(v.holds(...near)).toBe(false);
  expect(v.catches(...near, SUN, shadowReach(...near, SUN, flat))).toBe(true);
  const far = ball(-200, 5, 0);
  expect(v.catches(...far, SUN, shadowReach(...far, SUN, flat))).toBe(false);
  // but from high on a hillside it reaches the road
  const hill = (x: number) => Math.max(0, -x * 0.35);
  const high = ball(-200, 75, 0);
  expect(v.catches(...high, SUN, shadowReach(...high, SUN, hill))).toBe(true);
});

it('sees what is over the top of the picture by its reflection', () => {
  const v = new View();
  const crag = ball(60, 40, 0);
  v.look(camera, null);
  expect(v.holds(...crag)).toBe(false);
  v.look(camera, 5);
  expect(v.holds(...crag)).toBe(true);
});
