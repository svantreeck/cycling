import * as THREE from 'three/webgpu';
import { bySquare, shadowEnd, View } from './squares';

const ball = (x: number, y: number, z: number, r = 5) => new THREE.Sphere(new THREE.Vector3(x, y, z), r);
/** 10 m up, looking along x and a little down */
const camera = new THREE.PerspectiveCamera(50, 1.6, 0.5, 6000);
camera.position.set(0, 10, 0);
camera.lookAt(100, -10, 0);

it('sorts things by the square they stand on, on both sides of zero', () => {
  const squares = bySquare([{ x: 1, z: 1 }, { x: -1, z: 1 }, { x: 9, z: 9 }, { x: 11, z: 1 }], 10);
  expect(squares.map((s) => s.length).sort()).toEqual([1, 1, 2]);
});

it('sees what is ahead, not what is behind', () => {
  const v = new View();
  v.look(camera, null);
  expect(v.sees(ball(100, 0, 0), null)).toBe(true);
  expect(v.sees(ball(-100, 0, 0), null)).toBe(false);
});

// 20 degrees up, behind the camera: shadows fall ahead of it
const SUN = new THREE.Vector3(-Math.cos(0.35), Math.sin(0.35), 0);

it('sees what is out of the picture by the shadow it casts into it', () => {
  const v = new View();
  v.look(camera, null);
  const flat = () => 0;
  const near = ball(-14, 10, 0, 10);
  expect(v.sees(near, null)).toBe(false);
  expect(v.sees(near, shadowEnd(near, SUN, flat))).toBe(true);
  const far = ball(-200, 5, 0);
  expect(v.sees(far, shadowEnd(far, SUN, flat))).toBe(false);
  // but from high on a hillside it reaches the road
  const hill = (x: number) => Math.max(0, -x * 0.35);
  const high = ball(-200, 75, 0);
  expect(v.sees(high, shadowEnd(high, SUN, hill))).toBe(true);
});

it('sees what is over the top of the picture by its reflection', () => {
  const v = new View();
  const crag = ball(60, 40, 0);
  v.look(camera, null);
  expect(v.sees(crag, null)).toBe(false);
  v.look(camera, 5);
  expect(v.sees(crag, null)).toBe(true);
});
