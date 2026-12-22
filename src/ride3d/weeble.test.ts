import * as THREE from 'three';
import { TALL_M, Weebles } from './weeble';

const parts = (w: Weebles) => w.group.children as THREE.InstancedMesh[];

it('is one egg: every part stands on the ground, no bigger than the rider', () => {
  const w = new Weebles(['#ff0000'], 1, false);
  const all = new THREE.Box3();
  for (const m of parts(w)) all.union(new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute));
  expect(all.min.y).toBeGreaterThanOrEqual(0);
  expect(all.max.y * TALL_M).toBeLessThan(1.6);
  expect((all.max.x - all.min.x) * TALL_M).toBeLessThan(0.9);
});

it('is cheap enough to have hundreds of', () => {
  const triangles = parts(new Weebles(['#ff0000'], 1, false)).reduce((n, m) => n + m.geometry.getAttribute('position').count / 3, 0);
  expect(triangles).toBeLessThan(900);
});

it('looks the way it is turned', () => {
  const w = new Weebles(['#ff0000'], 1, false);
  w.place(0, 5, 0, 0, { ry: Math.PI / 2, tall: 1 });
  const m = new THREE.Matrix4();
  parts(w)[1].getMatrixAt(0, m);
  // its face is on +z, so turned a quarter it looks along +x
  const nose = new THREE.Vector3(0, 0.7, 0.3).applyMatrix4(m);
  expect(nose.x).toBeCloseTo(5.3);
  expect(nose.z).toBeCloseTo(0);
});

it('keeps its head under its hair, and its hair under its hat', () => {
  const [, head, hair, hat] = parts(new Weebles(['#ff0000'], 1, false));
  const ray = new THREE.Raycaster();
  /** how far from the middle of the head a part reaches, looking up at `up` and round at `round` */
  const reach = (part: THREE.InstancedMesh, up: number, round: number) => {
    const from = new THREE.Vector3(0, 0.8, 0);
    ray.set(from, new THREE.Vector3(Math.cos(up) * Math.sin(round), Math.sin(up), Math.cos(up) * Math.cos(round)));
    const hits = ray.intersectObject(new THREE.Mesh(part.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
    return Math.max(0, ...hits.map((h) => h.distance));
  };
  // above the hairline and the brim, all the way round
  for (let round = 0; round < 6.2; round += 0.3)
    for (const up of [0.75, 1, 1.25, 1.5]) {
      expect(reach(hair, up, round)).toBeGreaterThan(reach(head, up, round));
      expect(reach(hat, up, round)).toBeGreaterThan(reach(hair, up, round));
    }
});
