/**
 * For tests: what the still scenery was made as (scenery.ts), and whether any of that has moved since, or come or gone by
 * somebody's hand. It would go on standing there in the picture.
 */
import * as THREE from 'three/webgpu';
import { Scenery, type Found } from './scenery';

/** Where something stands, and whether it's there. */
function stateOf({ own, above }: Found) {
  const at = new THREE.Matrix4();
  for (const { position, quaternion, scale } of [...above, own]) at.multiply(new THREE.Matrix4().compose(position, quaternion, scale));
  const { isInstancedMesh, instanceMatrix, count } = own as THREE.InstancedMesh;
  return [...at.elements, ...(isInstancedMesh ? instanceMatrix.array.slice(0, 16) : []), count ?? 1, ...[own, ...above].map((o) => +o.visible)];
}

/** Has any of that changed since this was called? */
export function watch(found: Found[]) {
  const was = found.map(stateOf);
  return () => found.filter((f, i) => stateOf(f).some((x, k) => Math.abs(x - was[i][k]) > 0.002)).map(({ own }) => own);
}

/** What the scenery takes while `run` does. */
export function takenBy(run: () => void) {
  const all: Found[] = [];
  const { take } = Scenery.prototype;
  Scenery.prototype.take = function* (...how) {
    const found = yield* take.apply(this, how);
    all.push(...found);
    return found;
  };
  try {
    run();
  } finally {
    Scenery.prototype.take = take;
  }
  return all;
}
