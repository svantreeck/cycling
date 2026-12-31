/**
 * A road's surface, verges and lines run on for miles, and most of that is behind you or a long way off. In stretches,
 * only those in view need drawing.
 */
import * as THREE from 'three/webgpu';

/** it's cut every so far (m), but all that lies in the same square of the land, this wide, stays in one: more of them would take more telling the graphics card than they save */
const STRETCH_M = 400;
const SQUARE_M = 2240;

/** Cut a strip across: `lay` says where each of its corners is across the road and along it (m), and `lengthM` how long the road is. */
export function stretches(strip: THREE.BufferGeometry, lengthM: number): THREE.BufferGeometry[] {
  const [lay, position] = [strip.getAttribute('lay'), strip.getAttribute('position')];
  const index = strip.index!.array;
  const n = Math.max(1, Math.round(lengthM / STRETCH_M));
  const cut = Array.from({ length: n }, () => ({ corners: [] as number[], box: new THREE.Box3() }));
  const p = new THREE.Vector3();
  for (let i = 0; i < index.length; i += 3) {
    const at = Math.min(lay.getY(index[i]), lay.getY(index[i + 1]), lay.getY(index[i + 2]));
    const { corners, box } = cut[Math.max(0, Math.min(n - 1, Math.floor((at / lengthM) * n)))];
    for (let k = i; k < i + 3; k++) {
      corners.push(index[k]);
      box.expandByPoint(p.fromBufferAttribute(position, index[k]));
    }
  }
  const squares = new Map<string, number[][]>();
  for (const { corners, box } of cut) {
    if (!corners.length) continue;
    box.getCenter(p);
    const key = `${Math.floor(p.x / SQUARE_M)} ${Math.floor(p.z / SQUARE_M)}`;
    squares.set(key, [...(squares.get(key) ?? []), corners]);
  }
  return [...squares.values()].map((those) => {
    const [own, from] = [new Map<number, number>(), [] as number[]];
    const idx = those.flat().map((v) => {
      let to = own.get(v);
      if (to === undefined) own.set(v, (to = from.push(v) - 1));
      return to;
    });
    const g = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(strip.attributes)) {
      const { array, itemSize, normalized } = a as THREE.BufferAttribute;
      const mine = new (array.constructor as Float32ArrayConstructor)(from.length * itemSize);
      from.forEach((v, i) => {
        for (let k = 0; k < itemSize; k++) mine[i * itemSize + k] = array[v * itemSize + k];
      });
      g.setAttribute(name, new THREE.BufferAttribute(mine, itemSize, normalized));
    }
    g.setIndex(idx);
    return g;
  });
}
