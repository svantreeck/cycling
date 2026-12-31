import * as THREE from 'three/webgpu';
import { shadowReach, View } from './view';

type Ball = [x: number, y: number, z: number, r: number];
const ball = (x: number, y: number, z: number, r = 5): Ball => [x, y, z, r];
/** 10 m up, looking along x and a little down */
const camera = new THREE.PerspectiveCamera(50, 1.6, 0.5, 6000);
camera.position.set(0, 10, 0);
camera.lookAt(100, -10, 0);

it('sees what is ahead, not what is behind', () => {
  const v = new View();
  v.look(camera, null);
  expect(v.holds(...ball(100, 0, 0))).toBe(true);
  expect(v.holds(...ball(-100, 0, 0))).toBe(false);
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
