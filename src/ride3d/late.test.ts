import * as THREE from 'three/webgpu';
import { late, manyLater } from './late';

it('works the numbers out when they are first asked for, and only then', () => {
  const fill = vi.fn((to: Float32Array) => to.fill(3));
  const a = late(5, 16, { fill });
  expect(a.count).toBe(5);
  expect(fill).not.toHaveBeenCalled();
  expect(a.array).toHaveLength(80);
  expect(a.array[79]).toBe(3);
  expect(fill).toHaveBeenCalledTimes(1);
});

it('lets go of them once the graphics card has them, if nobody needs them again', () => {
  const [once, kept] = [true, false].map((o) => late(4, 3, { fill: (to) => to.fill(1), once: o }));
  for (const a of [once, kept]) {
    expect(a.array).toHaveLength(12);
    a.onUploadCallback();
  }
  expect(once.array).toHaveLength(0);
  expect(kept.array).toHaveLength(12);
});

it('works them out anew if the graphics card was to let go of them, but not those that somebody has set', () => {
  const fill = vi.fn((to: Float32Array) => to.fill(4));
  const a = late(2, 3, { fill, once: true });
  for (const times of [1, 2]) {
    expect([...a.array]).toEqual([4, 4, 4, 4, 4, 4]);
    expect(fill).toHaveBeenCalledTimes(times);
    a.onUploadCallback();
    a.dispose();
  }
  const set = late(2, 3);
  set.setX(1, 7);
  set.dispose();
  expect(set.getX(1)).toBe(7);
});

it('makes a mesh that can be placed and colored like any other', () => {
  const mesh = manyLater(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 3, true);
  mesh.setMatrixAt(2, new THREE.Matrix4().setPosition(1, 2, 3));
  mesh.setColorAt(2, new THREE.Color(1, 0, 0));
  const at = new THREE.Matrix4();
  mesh.getMatrixAt(2, at);
  expect(at.elements.slice(12, 15)).toEqual([1, 2, 3]);
  expect(mesh.count).toBe(3);
});
