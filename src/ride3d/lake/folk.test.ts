import * as THREE from 'three';
import { Folk, MOVE_M, SEE_M, type Person } from './folk';

const people: Person[] = [
  { x: -2, y: 0, z: 0, ry: 0 },
  { x: 0, y: 0, z: 0, ry: 0, to: { x: 0, y: 1, z: 20 }, speed: 1 },
  { x: 2, y: 0, z: 0, ry: 0, does: 'cheer' },
  { x: 0, y: 0, z: 5, ry: 0, round: { x: 0, z: 0, r: 5, dir: 1 } },
  { x: 0, y: 0, z: -5, ry: 0, pose: 'sit' },
];
/** the feet of each, in the order they were given */
function feet(f: Folk) {
  const bodies = f.group.children[0] as THREE.InstancedMesh;
  const m = new THREE.Matrix4();
  return people.map((p) => {
    bodies.getMatrixAt(f.people.indexOf(p), m);
    return new THREE.Vector3().setFromMatrixPosition(m);
  });
}

it('moves only those who do something, and only when the rider is near', () => {
  const f = new Folk(people, 1, false);
  const before = feet(f);
  expect(f.update(3, MOVE_M + 50, 0)).toBe(0);
  expect(feet(f)).toEqual(before);
  expect(f.update(3, 60, 0)).toBe(3);
  const after = feet(f);
  expect(after.map((p, i) => p.distanceTo(before[i]) > 0.1)).toEqual([false, true, false, true, false]);
  expect(after[1].z).toBeGreaterThanOrEqual(0);
  expect(after[1].z).toBeLessThanOrEqual(20);
  expect(Math.hypot(after[3].x, after[3].z)).toBeCloseTo(5, 3);
});

it('has someone at the roadside cheer as you pass', () => {
  const f = new Folk(people, 1, false);
  const highest = (x: number) => Math.max(...Array.from({ length: 40 }, (_, i) => (f.update(i / 20, x, 0), feet(f)[2].y)));
  expect(highest(100)).toBeLessThan(0);
  expect(highest(10)).toBeGreaterThan(0.1);
});

it("isn't drawn from far away, and half stay away on low graphics", () => {
  const f = new Folk(people, 1, false);
  f.update(0, SEE_M + 20, 0);
  expect(f.group.visible).toBe(false);
  f.update(0, 100, 0);
  expect(f.group.visible).toBe(true);
  expect(f.count).toBe(5);
  f.setLow();
  expect(f.count).toBe(3);
  expect(f.update(1, 0, 0)).toBeLessThan(3);
});
