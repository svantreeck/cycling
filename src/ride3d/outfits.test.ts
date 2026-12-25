import * as THREE from 'three';
import { getRoute, ROUTE_IDS } from '../game/routes';
import { planLandmarks, type LandmarkKind } from './landmarkPlan';
import { Terrain } from './terrain';
import { LOCALS } from './locals';
import { outfit, OUTFITS } from './outfits';
import { Weebles } from './weeble';

it.each(OUTFITS)('%s: is cheap, and fits the one who wears it', (o) => {
  const g = outfit(o);
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  expect(g.getAttribute('position').count / 3).toBeLessThan(1300);
  expect(min.y).toBeGreaterThanOrEqual(-0.05);
  expect(max.y).toBeLessThan(1.6);
  expect(Math.max(-min.x, max.x, max.z, -min.z)).toBeLessThan(0.55);
  // the eyes are left free
  const ray = new THREE.Raycaster(new THREE.Vector3(0.075, 0.745, 2), new THREE.Vector3(0, 0, -1));
  const hit = ray.intersectObject(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })))[0];
  expect(hit?.point.z ?? -1, 'in front of the eye').toBeLessThan(0);
});

it('is drawn once for each kind, on those who wear it, and nobody has two hats', () => {
  const w = new Weebles(['#f00', '#f00', '#f00'], 3, false, ['priest', undefined, 'priest']);
  expect(w.group.children).toHaveLength(5);
  const m = new THREE.Matrix4();
  [0, 1, 2].forEach((i) => w.place(i, i * 10, 0, 0, { ry: 0, tall: 1 }));
  const robes = w.group.children[4] as THREE.InstancedMesh;
  const xs = [0, 1].map((i) => (robes.getMatrixAt(i, m), new THREE.Vector3().setFromMatrixPosition(m).x));
  expect(xs).toEqual([0, 20]);
  for (const i of [0, 2]) {
    (w.group.children[3] as THREE.InstancedMesh).getMatrixAt(i, m);
    expect(m.determinant()).toBe(0);
  }
  w.count = 2;
  expect(robes.count).toBe(1);
});

it('has somebody at every building on every route', () => {
  const empty: LandmarkKind[] = ['pond', 'turbine', 'boulders', 'deer', 'waterpark'];
  for (const id of ROUTE_IDS) {
    const route = getRoute(id);
    for (const { kind } of planLandmarks(route, new Terrain(route))) expect(!!LOCALS[kind]?.length, kind).toBe(!empty.includes(kind));
  }
});
