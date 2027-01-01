import * as THREE from 'three/webgpu';
import { Crowd, shapeOf, type Seer } from './crowd';
import { finish } from './steps';
import type { Shade } from './sunShadow';
import { TALL_M, Weebles } from './weeble';
import { written } from './written';

const size = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute);
/** only what takes a person's shirt, skin, hair or hat color */
function part(detail: 'near' | 'far' | 'tiny', which: number) {
  const g = shapeOf(detail);
  const takes = g.getAttribute('takes');
  const from = Array.from({ length: takes.count }, (_, i) => i).filter((i) => takes.getX(i) === which);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute((g.getAttribute('position').array as Float32Array).slice(from[0] * 3, (from[from.length - 1] + 1) * 3), 3));
}

describe.each(['near', 'far', 'tiny'] as const)('a person seen from %s', (detail) => {
  it('is one egg: every part stands on the ground, no bigger than the rider', () => {
    const { min, max } = size(shapeOf(detail));
    expect(min.y).toBeGreaterThanOrEqual(0);
    expect(max.y * TALL_M).toBeLessThan(1.6);
    expect((max.x - min.x) * TALL_M).toBeLessThan(0.9);
  });

  it('is cheap enough to have hundreds of', () => {
    expect(shapeOf(detail).getAttribute('position').count / 3).toBeLessThan({ near: 900, far: 230, tiny: 115 }[detail]);
  });

  it('keeps its head under its hair, and its hair under its hat', () => {
    const [head, hair, hat] = [1, 2, 3].map((w) => part(detail, w));
    const ray = new THREE.Raycaster();
    /** how far from the middle of the head a part reaches, looking up at `up` and round at `round` */
    const reach = (g: THREE.BufferGeometry, up: number, round: number) => {
      ray.set(new THREE.Vector3(0, 0.8, 0), new THREE.Vector3(Math.cos(up) * Math.sin(round), Math.sin(up), Math.cos(up) * Math.cos(round)));
      const hits = ray.intersectObject(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
      return Math.max(0, ...hits.map((h) => h.distance));
    };
    // above the hairline and the brim, all the way round
    for (let round = 0; round < 6.2; round += 0.3)
      for (const up of [0.75, 1, 1.25, 1.5]) {
        expect(reach(hair, up, round)).toBeGreaterThan(reach(head, up, round));
        expect(reach(hat, up, round)).toBeGreaterThan(reach(hair, up, round));
      }
  });
});

describe('drawing them all', () => {
  /** seen from the middle, looking along -z; one near, two far off (one a priest), one behind and one long way behind */
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2000);
  const other = new THREE.PerspectiveCamera();
  const w = new Weebles(Array<string>(5).fill('#f00'), 1, [undefined, 'priest']);
  [-5, -300, -200, 5, 500].forEach((z, i) => w.place(i, 0, -1, z, { ry: 0, tall: 1 }));
  const scene = new THREE.Group();
  scene.add(w.group);
  const suns = new Map<THREE.Camera, Shade>((['sharp', 'mid', 'wide'] as const).map((s) => [new THREE.OrthographicCamera(), s]));
  const [sharp, mid, wide] = suns.keys();
  const reach = { sharp: 18, mid: 60, wide: 250 };
  const seer = (c: THREE.Camera): Seer => (c === camera ? 'view' : (suns.get(c) ?? 'mirror'));
  const crowdOf = (people: THREE.Object3D) => {
    const crowd = new Crowd(camera, seer);
    crowd.take(people);
    finish(crowd.build(true));
    crowd.update(0.0002, reach);
    return { crowd, meshes: crowd.group.children as THREE.InstancedMesh[] };
  };
  const { crowd, meshes } = crowdOf(scene);
  const [near, far, tiny, close, shade, , priests] = meshes;
  const drawn = (m: THREE.InstancedMesh, by: THREE.Camera, of = crowd) => {
    of.seenBy(seer(by));
    const { visible } = m;
    // the sun's pictures are drawn in the middle of the others
    for (const s of suns.values()) of.seenBy(s);
    m.onBeforeRender(null as never, null as never, by, null as never, null as never, null as never);
    expect(visible).toBe(m.count > 0);
    return m.count;
  };
  const m = new THREE.Matrix4();
  const at = (mesh: THREE.InstancedMesh, i: number) => (mesh.getMatrixAt(i, m), new THREE.Vector3().setFromMatrixPosition(m).z);

  it('gives a face only to those near and in view', () => {
    expect(drawn(near, camera)).toBe(1);
    expect(at(near, 0)).toBe(-5);
    expect(drawn(far, camera)).toBe(2);
    expect([at(far, 0), at(far, 1)]).toEqual([-300, -200]);
  });

  it('has reflections of them all in the simpler shape, but for those far behind', () => {
    expect(drawn(near, other)).toBe(0);
    expect(drawn(far, other)).toBe(4);
  });

  it('has everyone cast a shadow once, only where it reaches, with their arms and hats only if near', () => {
    // those 5 m ahead and behind, and the one 200 m off; not the one 300 m off
    expect([sharp, mid, wide].map((by) => [drawn(close, by), drawn(shade, by)])).toEqual([[2, 0], [2, 0], [2, 1]]);
    expect(at(shade, 0)).toBe(-200);
    for (const by of [camera, other]) expect([drawn(close, by), drawn(shade, by)]).toEqual([0, 0]);
    for (const by of suns.keys()) expect([near, far, tiny].map((m) => drawn(m, by))).toEqual([0, 0, 0]);
    // the priest's robe is too small a thing that far off
    expect([sharp, mid, wide].map((by) => drawn(priests, by))).toEqual([1, 0, 0]);
  });

  it('draws those only a few pixels tall as little more than spots', () => {
    crowd.update(0.0002, reach);
    expect([drawn(far, camera), drawn(tiny, camera)]).toEqual([2, 0]);
    crowd.update(0.001, reach);
    expect([drawn(near, camera), drawn(far, camera), drawn(tiny, camera)]).toEqual([1, 0, 2]);
    crowd.update(0.0002, reach);
  });

  it('draws each kind of outfit on those who wear it, in the fine cut only on those near', () => {
    expect(meshes).toHaveLength(7);
    expect(drawn(priests, camera)).toBe(1);
    expect(at(priests, 0)).toBe(-300);
    const both = new Weebles(['#f00', '#f00'], 1, ['priest', 'priest']);
    [-300, -5].forEach((z, i) => both.place(i, 0, -1, z, { ry: 0, tall: 1 }));
    const { crowd: two, meshes: [, , , , , fine, rough] } = crowdOf(both.group);
    expect([fine, rough].map((c) => [drawn(c, camera, two), at(c, 0)])).toEqual([[1, -5], [1, -300]]);
    // the water and the sun only see the simple one
    for (const by of [other, sharp, mid]) expect([fine, rough].map((c) => drawn(c, by, two))).toEqual([0, 2]);
  });

  it('does not draw clothes at all once they are too far off for any of it to show', () => {
    const one = new Weebles(['#f00'], 1, ['priest']);
    one.place(0, 0, -1, -300, { ry: 0, tall: 1 });
    const { crowd: far, meshes: [, , , , , , robe] } = crowdOf(one.group);
    const range = robe.geometry.drawRange;
    expect([drawn(robe, camera, far), drawn(robe, other, far)]).toEqual([1, 1]);
    expect(range.count).toBeGreaterThan(0);
    far.update(0.01, reach);
    expect([drawn(robe, camera, far), drawn(robe, other, far)]).toEqual([0, 0]);
    far.update(0.0002, reach);
    expect([drawn(robe, camera, far), drawn(robe, other, far)]).toEqual([1, 1]);
  });

  it('leaves out who has gone, and groups out of sight', () => {
    w.leave(0);
    crowd.update(0.001);
    expect(drawn(near, camera)).toBe(0);
    scene.visible = false;
    crowd.update(0.001);
    for (const by of [camera, other]) expect(drawn(far, by)).toBe(0);
    scene.visible = true;
  });

  it('dresses each person in their own colors, and leaves out hats nobody wears', async () => {
    const says = Object.fromEntries(Object.entries(near.geometry.attributes).map(([k, a]) => [k, a.itemSize]));
    const { vertex } = await written(near.material as THREE.Material, { says, many: true });
    for (const what of ['a', 'b', 'c']) expect(vertex).toMatch(new RegExp(`person_?${what}\\b`, 'i'));
  });
});
