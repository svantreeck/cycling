/**
 * A road's surface, verges and lines run on for miles, and most of that is behind you or a long way off. In stretches,
 * only those in view need drawing.
 */
import * as THREE from 'three/webgpu';

/** about how long each is (m): shorter ones would take more telling the graphics card than they save */
const STRETCH_M = 400;

/** Cut a strip across: `lay` says where each of its corners is across the road and along it (m), and `lengthM` how long the road is. */
export function stretches(strip: THREE.BufferGeometry, lengthM: number): THREE.BufferGeometry[] {
  const lay = strip.getAttribute('lay');
  const index = strip.index!.array;
  const n = Math.max(1, Math.round(lengthM / STRETCH_M));
  const corners: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < index.length; i += 3) {
    const at = Math.min(lay.getY(index[i]), lay.getY(index[i + 1]), lay.getY(index[i + 2]));
    corners[Math.max(0, Math.min(n - 1, Math.floor((at / lengthM) * n)))].push(index[i], index[i + 1], index[i + 2]);
  }
  return corners.filter((c) => c.length).map((c) => {
    const [own, from] = [new Map<number, number>(), [] as number[]];
    const idx = c.map((v) => {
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
