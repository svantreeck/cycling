import * as THREE from 'three/webgpu';
import { moves } from './scenery';
import { WarmUp } from './warmUp';

const box = () => new THREE.BoxGeometry(2, 2, 2);
/** something that's drawn by itself, as you can look through it */
const mesh = (mat: THREE.Material = clear()) => new THREE.Mesh(box(), mat);
const clear = () => new THREE.MeshLambertMaterial({ transparent: true });

/** the still scenery, which has stand-ins of its own */
function warming() {
  const scenery = { told: [] as THREE.Mesh[], now: 0, expect: (own: THREE.Mesh) => void scenery.told.push(own), get expected() { return scenery.told.length - scenery.now; }, introduceNext: (n: number) => void (scenery.now = Math.min(scenery.told.length, scenery.now + n)) };
  return { scenery, warm: new WarmUp(scenery) };
}

describe('stand-ins that get shaders started', () => {
  it('there is one of each kind of thing, once', () => {
    const [plain, bright] = [clear(), new THREE.MeshBasicMaterial({ transparent: true })];
    const { warm } = warming();
    warm.add(new THREE.Group().add(mesh(plain), mesh(plain), mesh(bright)));
    expect(warm.next(8, true)).toHaveLength(2);
    warm.add(mesh(plain));
    expect(warm.next(8, true)).toBeUndefined();
  });

  it('they wait until there are enough, or no more to come', () => {
    const { warm } = warming();
    warm.add(mesh());
    expect(warm.next(2, false)).toBeUndefined();
    expect(warm.next(2, true)).toHaveLength(1);
  });

  it('what keeps still has its own, which come along with the next', () => {
    const { warm, scenery } = warming();
    const [still, turns, wheel] = [new THREE.MeshLambertMaterial(), new THREE.MeshLambertMaterial(), new THREE.MeshLambertMaterial()].map((mat) => mesh(mat));
    warm.add(new THREE.Group().add(still, mesh(still.material), moves(turns.add(wheel))));
    expect(scenery.told).toEqual([still]);
    // those that move look alike, so one will do
    expect(warm.next(3, false)).toBeUndefined();
    expect(warm.next(2, false)!.map((o) => o.material)).toEqual([turns.material]);
    expect(scenery.expected).toBe(0);
    // also if there's nothing else
    warm.add(mesh(new THREE.MeshBasicMaterial()));
    expect(warm.next(1, false)).toEqual([]);
  });

  it('they are made of the same, with the same kinds of numbers, but have no size, and leave the real one alone', () => {
    const own = mesh();
    own.castShadow = true;
    const before = own.geometry.getAttribute('position').array.slice();
    const { warm } = warming();
    warm.add(own);
    const [o] = warm.next(1, true)!;
    expect(o.material).toBe(own.material);
    expect(o.castShadow).toBe(true);
    expect(Object.keys(o.geometry.attributes)).toEqual(Object.keys(own.geometry.attributes));
    expect([...o.geometry.getAttribute('position').array].every((x) => x === 0)).toBe(true);
    expect(own.geometry.getAttribute('position').array).toEqual(before);
  });

  it('of many, there is room for as many as make three.js draw them the way it will the real ones', () => {
    const of = (n: number) => {
      const { warm } = warming();
      warm.add(new THREE.InstancedMesh(box(), clear(), n));
      return warm.next(1, true)![0] as THREE.InstancedMesh;
    };
    expect(of(300).instanceMatrix.count).toBe(300);
    expect(of(5000).instanceMatrix.count).toBeGreaterThan(1024);
    expect(of(5000).count).toBe(1);
  });
});
