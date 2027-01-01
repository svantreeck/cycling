/**
 * Numbers for many of the same thing (where each is, what color it is) that are worked out when they're first asked for,
 * which is when the first of them is about to be drawn. The world has half a million plants in its fields and trees by the
 * ten thousand, and you only ever come near some: worked out in advance they'd take a phone 100 MB.
 */
import * as THREE from 'three/webgpu';

/** `count` of them, `size` numbers each, 0 until `fill` has set them: again, once they've been let go of (`dispose`). With `once`, nobody here needs them after the graphics card has them. */
export function late(count: number, size: number, { fill, once = false }: { fill?: (to: Float32Array) => void; once?: boolean } = {}) {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(0), size);
  let numbers: Float32Array | undefined;
  Object.defineProperty(a, 'array', {
    get() {
      if (!numbers) {
        numbers = new Float32Array(count * size);
        fill?.(numbers);
      }
      return numbers;
    },
    // three.js puts its own in now and then
    set(own: Float32Array) {
      numbers = own;
    },
  });
  Object.defineProperty(a, 'count', { value: count, writable: true });
  if (once) a.onUpload(() => (numbers = new Float32Array(0)));
  if (fill) a.addEventListener('dispose', () => (numbers = undefined));
  return a;
}

/** A mesh for so many of a shape, none of them placed yet. */
export function manyLater(shape: THREE.BufferGeometry, mat: THREE.Material, count: number, colored = false) {
  const mesh = new THREE.InstancedMesh(shape, mat, 0);
  mesh.instanceMatrix = late(count, 16);
  if (colored) mesh.instanceColor = late(count, 3);
  mesh.count = count;
  return mesh;
}
