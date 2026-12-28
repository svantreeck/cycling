import * as THREE from 'three/webgpu';
import { WarmUp } from './warmUp';

const box = () => new THREE.BoxGeometry(2, 2, 2);
const mesh = (mat: THREE.Material, geo: THREE.BufferGeometry = box()) => new THREE.Mesh(geo, mat);

describe('stand-ins that get shaders started', () => {
  it('there is one of each kind of thing, once', () => {
    const [plain, clear] = [new THREE.MeshLambertMaterial(), new THREE.MeshBasicMaterial()];
    const warm = new WarmUp();
    warm.add(new THREE.Group().add(mesh(plain), mesh(plain), mesh(clear)));
    expect(warm.next(8, true)).toHaveLength(2);
    warm.add(mesh(plain));
    expect(warm.next(8, true)).toHaveLength(0);
  });

  it('they wait until there are enough, or no more to come', () => {
    const warm = new WarmUp();
    warm.add(mesh(new THREE.MeshLambertMaterial()));
    expect(warm.next(2, false)).toHaveLength(0);
    expect(warm.next(2, true)).toHaveLength(1);
  });

  it('they are made of the same, with the same kinds of numbers, but have no size, and leave the real one alone', () => {
    const own = mesh(new THREE.MeshLambertMaterial());
    own.castShadow = true;
    const before = own.geometry.getAttribute('position').array.slice();
    const warm = new WarmUp();
    warm.add(own);
    const [o] = warm.next(1, true);
    expect(o.material).toBe(own.material);
    expect(o.castShadow).toBe(true);
    expect(Object.keys(o.geometry.attributes)).toEqual(Object.keys(own.geometry.attributes));
    expect([...o.geometry.getAttribute('position').array].every((x) => x === 0)).toBe(true);
    expect(own.geometry.getAttribute('position').array).toEqual(before);
  });

  it('of many, there is room for as many as make three.js draw them the way it will the real ones', () => {
    const of = (n: number) => {
      const warm = new WarmUp();
      warm.add(new THREE.InstancedMesh(box(), new THREE.MeshLambertMaterial(), n));
      return warm.next(1, true)[0] as THREE.InstancedMesh;
    };
    expect(of(300).instanceMatrix.count).toBe(300);
    expect(of(5000).instanceMatrix.count).toBeGreaterThan(1024);
    expect(of(5000).count).toBe(1);
  });
});
