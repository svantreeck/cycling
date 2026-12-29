import * as THREE from 'three/webgpu';
import { Kit } from '../kit';
import { stoneLantern } from './parts';

const mat = new THREE.MeshLambertMaterial({ vertexColors: true });

it('has the light of a stone lantern inside it, wherever it stands', () => {
  const [k, glow] = [new Kit(), new Kit()];
  stoneLantern(k, glow, true, { x: 6, y: 2, z: -30, size: 1.35 });
  stoneLantern(k, glow, true, { x: -6, y: 2, z: -30, size: 1.35 });
  const [stone, light] = [k, glow].map((kit) => kit.build(mat)!);
  const [around, inside] = [stone, light].map((mesh) => new THREE.Box3().setFromObject(mesh));
  expect(around.containsBox(inside)).toBe(true);
  expect(inside.min.x).toBeLessThan(-6);
  const lamps = light.userData.lamps as { at: THREE.Vector3; reach: number }[];
  expect(lamps.map(({ at }) => at.x)).toEqual([6, -6]);
  for (const { at, reach } of lamps) {
    expect(inside.containsPoint(at)).toBe(true);
    expect(reach).toBeCloseTo(6 * 1.35);
  }
});

it('is one kit by day, and stands in the same place', () => {
  const k = new Kit();
  stoneLantern(k, k, false, { x: 6, size: 2 });
  const box = new THREE.Box3().setFromObject(k.build(mat)!);
  expect(box.getCenter(new THREE.Vector3()).x).toBeCloseTo(6);
  expect(box.max.y).toBeCloseTo(3.56, 1);
});
