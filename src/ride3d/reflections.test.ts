import * as THREE from 'three/webgpu';
import { mirrorCamera, stillDoes, type Shot } from './reflections';

it('sees from under the water what the water shows you, the other way round', () => {
  const camera = new THREE.PerspectiveCamera(60, 1.6, 0.6, 6000);
  camera.position.set(40, 12, -7);
  camera.lookAt(90, 8, 30);
  // leaning into a bend
  camera.rotateZ(0.1);
  camera.updateMatrixWorld();
  const under = new THREE.PerspectiveCamera();
  const level = 3;
  mirrorCamera(camera, level, under);
  expect(under.position.y).toBeCloseTo(level - (12 - level));
  for (const [x, y, z] of [[90, 8, 30], [70, 25, 40], [140, 3, 60], [200, 60, 90]]) {
    // a treetop is seen in the water where one as far below it would be
    const seen = new THREE.Vector3(x, 2 * level - y, z).project(camera);
    const drawn = new THREE.Vector3(x, y, z).project(under);
    expect(drawn.x).toBeCloseTo(-seen.x, 5);
    expect(drawn.y).toBeCloseTo(seen.y, 5);
  }
});

describe('using the picture of the last frame again', () => {
  const box = (x0: number, y0: number, x1: number, y1: number) => new THREE.Box2(new THREE.Vector2(x0, y0), new THREE.Vector2(x1, y1));
  const turned = (by: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), by);
  const last: Shot = { part: box(-0.5, -0.4, 0.3, 0.05), level: 3, eye: new THREE.Vector3(10, 5, 10), facing: turned(1) };

  it('is fine as you ride along, and through a bend', () => {
    // 60 km/h, at 60 frames a second
    expect(stillDoes(last, { ...last, eye: new THREE.Vector3(10.28, 5, 10), facing: turned(1.01), part: box(-0.47, -0.38, 0.28, 0.03) })).toBe(true);
  });
  it('is not once there is water beside what it shows, or at another height', () => {
    expect(stillDoes(last, { ...last, part: box(-0.55, -0.4, 0.3, 0.05) })).toBe(false);
    expect(stillDoes(last, { ...last, level: 4 })).toBe(false);
  });
  it('is not after a jump, or a turn of the camera', () => {
    expect(stillDoes(last, { ...last, eye: new THREE.Vector3(40, 5, 10) })).toBe(false);
    expect(stillDoes(last, { ...last, facing: turned(1.1) })).toBe(false);
  });
});
