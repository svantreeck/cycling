import * as THREE from 'three/webgpu';
import { FAR_M, farMesh, mergeable, NEAR_AGAIN_M, piecesOf } from './far';
import { Heap } from './heap';
import { Kit } from './kit';
import { moves, Scenery } from './scenery';
import { slim } from './slim';
import { listCard } from './written';

const middle = new THREE.Vector3(100, 0, 50);
const flat = (more: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, ...more });
/** boxes that big, in one mesh there */
function house(x: number, sides: number[], mat = flat(), color = '#808080') {
  const kit = new Kit();
  for (const side of sides) kit.add(new THREE.BoxGeometry(side, side, side), color);
  const mesh = kit.build(mat)!;
  mesh.position.set(x, 0, 50);
  return slimmed(mesh);
}
function slimmed(mesh: THREE.Mesh) {
  mesh.updateMatrixWorld();
  slim(mesh);
  return mesh;
}
/** the color of a corner, as light */
function colorAt(g: THREE.BufferGeometry, i: number) {
  const c = g.getAttribute('color').array;
  return [0, 1, 2].map((k) => (c[i * 4 + k] / c[i * 4 + 3]) ** 2);
}

describe('a square of the land as one', () => {
  it('has all that is big enough to see from there, in its place, the largest first', () => {
    const one = farMesh([house(90, [0.1, 2, 8]), house(120, [5])].flatMap((m) => piecesOf(m)), middle)!;
    expect(one.geometry.index!.count).toBe(3 * 36);
    const ends = one.userData.ends as Uint32Array;
    expect([...new Set(ends)].sort((a, b) => a - b)).toEqual([0, 36, 72, 108]);
    const at = (from: number) => {
      const box = new THREE.Box3();
      for (let i = from; i < from + 36; i++) box.expandByPoint(new THREE.Vector3().fromBufferAttribute(one.geometry.getAttribute('position'), one.geometry.index!.getX(i)).applyMatrix4(one.matrixWorld));
      return [box.getCenter(new THREE.Vector3()).x, box.max.x - box.min.x].map((x) => Math.round(x * 100) / 100);
    };
    expect([0, 36, 72].map(at)).toEqual([[90, 8], [120, 5], [90, 2]]);
  });

  it('has one corner where there are several too near each other to tell apart, those of the largest part', () => {
    const one = farMesh(piecesOf(house(90, [7.8, 8])), middle)!;
    expect(one.geometry.getAttribute('position').count).toBe(8);
    for (const x of one.geometry.getAttribute('position').array) expect(Math.min(...[-14, -6, -4, 4].map((side) => Math.abs(x - side)))).toBeLessThan(1e-4);
    // of a post that's as thin as that nothing is left, and what stands by it is as it was
    const post = new Kit();
    post.add(new THREE.BoxGeometry(0.2, 6, 0.2), '#808080');
    const thin = slimmed(post.build(flat())!);
    expect(farMesh([...piecesOf(thin), ...piecesOf(house(90, [8]))], middle)!.geometry.index!.count).toBe(36);
    expect(farMesh(piecesOf(thin), middle)).toBeNull();
  });

  it('is nothing if there is nothing that big', () => {
    expect(farMesh(piecesOf(house(0, [0.1])), middle)).toBeNull();
  });

  it('has each thing in its own color, and each of many', () => {
    const many = new THREE.InstancedMesh(house(0, [4]).geometry, flat({ color: new THREE.Color(0.5, 1, 1) }), 2);
    [0, 1].forEach((i) => (many.setMatrixAt(i, new THREE.Matrix4().setPosition(i * 20, 0, 0)), many.setColorAt(i, new THREE.Color(1, i ? 0.25 : 1, 1))));
    const { geometry: g } = farMesh(piecesOf(many), middle)!;
    const gray = new THREE.Color('#808080').r;
    const [a, b] = [colorAt(g, 0), colorAt(g, g.index!.getX(36))];
    [gray / 2, gray, gray].forEach((x, k) => expect(a[k]).toBeCloseTo(x, 2));
    [gray / 2, gray / 4, gray].forEach((x, k) => expect(b[k]).toBeCloseTo(x, 2));
  });

  it('shows both sides of what has two, and the outside of what is mirrored', () => {
    const outward = (mesh: THREE.Mesh, triangle: number) => {
      const p = mesh.geometry.getAttribute('position');
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, mesh.geometry.index!.getX(triangle * 3 + k)));
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      return normal.dot(a.add(b).add(c).divideScalar(3).sub(mesh.geometry.boundingBox!.getCenter(new THREE.Vector3()))) > 0;
    };
    const two = farMesh(piecesOf(house(0, [4], flat({ side: THREE.DoubleSide }))), middle)!;
    expect(two.geometry.index!.count).toBe(72);
    expect([outward(two, 0), outward(two, 1)]).toEqual([true, false]);
    const turned = house(0, [4]);
    turned.scale.x = -1;
    turned.updateMatrixWorld();
    const one = farMesh(piecesOf(turned), middle)!;
    expect(Array.from({ length: 12 }, (_, i) => outward(one, i))).toEqual(Array(12).fill(true));
  });

  it('takes only what looks the same in one plain material', () => {
    const may = (mat: THREE.MeshLambertMaterial) => mergeable(house(0, [4], mat) as unknown as THREE.InstancedMesh);
    expect(may(flat())).toBe(true);
    expect([flat({ flatShading: false }), flat({ emissive: '#fff' }), flat({ transparent: true }), flat({ fog: false }), flat({ map: new THREE.Texture() })].map(may)).toEqual([false, false, false, false, false]);
  });
});

describe('scenery with far-off squares', () => {
  const camera = new THREE.PerspectiveCamera(60, 1, 1, 50_000);
  function riding(...things: THREE.Object3D[]) {
    const scene = new THREE.Scene().add(...things);
    const scenery = new Scenery();
    scenery.heap = new Heap(listCard().card);
    scenery.take(scene, [], { first: false, mirrored: false });
    /** what's drawn after that many frames there, looking along x */
    const drawn = (x: number, frames = 1) => {
      camera.position.set(x, 0, 50);
      camera.lookAt(1e6, 0, 50);
      camera.updateMatrixWorld();
      for (let i = 0; i < frames; i++) {
        scenery.update(camera.position, { view: { least: 0.001, lit: 0.001 } });
        scenery.seenBy(camera, 'view');
      }
      return scenery.group.for(camera).parts[1];
    };
    return { scenery, drawn };
  }

  it('are one thing to draw from far off, and all they are made of from near', () => {
    const { drawn, scenery } = riding(house(0, [6]), house(30, [6]), house(60, [6]));
    expect(drawn(-FAR_M - 200)).toHaveLength(1);
    expect(drawn(-100)).toHaveLength(3);
    expect(scenery.astray()).toEqual([]);
  });

  it('are drawn both ways for a while when riding from one to the other, and do not go back and forth', () => {
    const { drawn } = riding(house(0, [6]), house(30, [6]), house(60, [6]));
    // in steps, or it's a jump
    const ride = (from: number, to: number) => {
      for (let x = from; Math.abs(x - to) > 5; x += Math.sign(to - from) * 5) drawn(x);
      return drawn(to).length;
    };
    drawn(-FAR_M - 100);
    // nearer than where it changes on the way there, but not yet where it does on the way back
    expect(ride(-FAR_M - 100, -NEAR_AGAIN_M - 30)).toBe(1);
    expect(ride(-NEAR_AGAIN_M - 30, -NEAR_AGAIN_M + 10)).toBe(4);
    expect(drawn(-NEAR_AGAIN_M + 10, 200)).toHaveLength(3);
    expect(ride(-NEAR_AGAIN_M + 10, -NEAR_AGAIN_M - 30)).toBe(3);
  });

  it('leave out what moves', () => {
    const { drawn } = riding(house(0, [6]), house(30, [6]), moves(house(60, [6])));
    expect(drawn(-FAR_M - 200)[0].count).toBe(72);
  });

  it('has roads of one material joined, whole, each where it was', () => {
    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const road = (x: number, own = mat) => new THREE.Mesh(new THREE.PlaneGeometry(40, 8).rotateX(-Math.PI / 2).translate(x, 0, 50), own);
    const { drawn, scenery } = riding(road(100), road(140), road(180), road(220, new THREE.MeshLambertMaterial()));
    expect(drawn(0).map((d) => d.count / 6).sort()).toEqual([1, 3]);
    const joined = (scenery.kept.children as THREE.Mesh[]).find((m) => m.geometry.index!.count > 6)!;
    expect([joined.geometry.boundingBox!.min.x, joined.geometry.boundingBox!.max.x]).toEqual([80, 200]);
  });
});
