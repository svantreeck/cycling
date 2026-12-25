import * as THREE from 'three/webgpu';
import { getRoute, ROUTE_IDS } from '../game/routes';
import { planLandmarks, type LandmarkKind } from './landmarkPlan';
import { Terrain } from './terrain';
import { LOCALS } from './locals';
import { outfit, OUTFITS } from './outfits';
import { COLORS, Weebles } from './weeble';

it.each(OUTFITS)('%s: is cheap, and fits the one who wears it', (o) => {
  const { geometry: g } = outfit(o);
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

it('leaves nobody with two hats', () => {
  const shirts = Array.from({ length: 60 }, () => '#f00');
  const hats = (w: Weebles) => shirts.filter((_, i) => w.colors[(i * COLORS + 3) * 3] >= 0).length;
  expect(hats(new Weebles(shirts, 3))).toBeGreaterThan(5);
  expect(hats(new Weebles(shirts, 3, shirts.map(() => 'priest')))).toBe(0);
});

it('has somebody at every building on every route', () => {
  const empty: LandmarkKind[] = ['pond', 'turbine', 'boulders', 'deer', 'waterpark'];
  for (const id of ROUTE_IDS) {
    const route = getRoute(id);
    for (const { kind } of planLandmarks(route, new Terrain(route))) expect(!!LOCALS[kind]?.length, kind).toBe(!empty.includes(kind));
  }
});
