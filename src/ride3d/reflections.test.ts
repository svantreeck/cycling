import * as THREE from 'three/webgpu';
import { mirrorCamera } from './reflections';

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
