import * as THREE from 'three/webgpu';
import { Weebles } from './weeble';

it('looks the way it is turned', () => {
  const w = new Weebles(['#ff0000'], 1);
  w.place(0, 5, 0, 0, { ry: Math.PI / 2, tall: 1 });
  // its face is on +z, so turned a quarter it looks along +x
  const nose = new THREE.Vector3(0, 0.7, 0.3).applyMatrix4(new THREE.Matrix4().fromArray(w.at));
  expect(nose.x).toBeCloseTo(5.3);
  expect(nose.z).toBeCloseTo(0);
});
