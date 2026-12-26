/**
 * Every route, built and drawn on a pretend graphics card: that all its shaders can be written, that nothing three.js
 * keeps to itself has moved since we last looked, that nothing that moves has been recorded as standing still, and that
 * Firefox will take the shaders.
 */
import type * as THREE from 'three/webgpu';
import { defaultCosmetics, lookOf } from '../game/look';
import { routeAt, ROUTE_IDS, type RouteId } from '../game/routes';
import { routeOf } from '../game/world/trip';
import { besideRoad } from './lands';
import { ACROSS_M, overRoads, spotsAlong, type Spot } from './onTheRoad';
import { ROAD_HALF } from './place';
import { detailFor } from './quality';
import { breathe, finish } from './steps';
import { World } from './world';
import { roadsOnMap } from './worldTerrain';
import { pretend, shaders } from './written';

const FRAMES = 10;

const roadsOf = (world: World) => (world.route.id === 'world' ? roadsOnMap() : [world.route]);

/** what a rider would go through: anything standing on a road */
function inTheWay(world: World) {
  const found = new Set<string>();
  // those who ride, and what's painted for them, are let off
  const { rider, ghost, pacer, crowd, sky, paint, marker } = world as unknown as Record<string, { group?: THREE.Object3D; mesh?: THREE.Object3D } & THREE.Object3D>;
  const allowed = [rider.group, ghost.group, pacer.group, crowd.group, sky.mesh, paint.mesh, marker];
  const standing = world.scene.children.filter((o) => !allowed.includes(o));
  overRoads(roadsOf(world), [world.scenery.kept, ...standing], [0.4, 2.2], ({ route, d }, { material }) => found.add(`${route.name} at ${Math.round(d / 20) * 20} m: ${(material as THREE.MeshLambertMaterial).color?.getHexString()}`));
  return [...found];
}

/** Where a road hasn't one surface, but none, or two that would flicker. */
function surfaces(world: World) {
  const on = new Map<string, { n: number; spot: Spot }>();
  const paved: THREE.Object3D[] = [];
  world.scenery.kept.traverse((o) => (o as THREE.Mesh).geometry?.getAttribute('joined') && paved.push(o));
  const roads = roadsOnMap();
  overRoads(roads, paved, [-0.3, 0.3], (spot) => {
    const at = `${spot.route.name} at ${Math.floor(spot.d)} m, ${spot.l}`;
    on.set(at, { n: (on.get(at)?.n ?? 0) + 1, spot });
  });
  const wanted = roads.reduce((sum, r) => sum + spotsAlong(r).length * ACROSS_M.length, 0);
  // a road's edge goes in a little way under the one it meets
  const byEdge = ({ x, z }: Spot) => roads.some((r) => { const at = besideRoad(r, x, z).d; const off = Math.min(...Array.from({ length: 900 }, (_, i) => routeAt(r, at + (i - 450) * 0.1)).map((p) => Math.hypot(p.x - x, p.z - z))); return Math.abs(off - ROAD_HALF) < 0.2; });
  return { missing: wanted - on.size, twice: [...on].filter(([, { n, spot }]) => n > 1 && !byEdge(spot)).map(([at]) => at) };
}

it.each<RouteId>([...ROUTE_IDS, 'world'])('draws %s, with nothing recorded that moves', async (id) => {
  // three.js only says so when a shader goes wrong
  const said = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')].map((s) => s.mockImplementation(() => {}));
  await pretend(async (canvas) => {
    const world = new World(canvas, routeOf({ routeId: id }), { theme: 'dusk', camera: 'flow', look: lookOf(defaultCosmetics(), 14), quality: 'ultra' });
    await world.start();
    finish(world.build());
    // now, as shapes are gone from here once the graphics card has them (slim.ts)
    expect(inTheWay(world)).toEqual([]);
    if (id === 'world') expect(surfaces(world)).toEqual({ missing: 0, twice: [] });
    world.resize(800, 500);
    const ride = (i: number) => world.frame(0.7, { d: (i / FRAMES) * world.route.lengthM, v: 8, cadence: 88, powerFrac: 0.8, target: null, grades: [], guide: [] });
    for (let i = 0; i < FRAMES; i++) {
      ride(i);
      // what the graphics card hadn't seen yet is only drawn once it's ready, and all kinds are rehearsed before the first
      for (let tries = 0; !world.ready && tries < 100; tries++) {
        await breathe();
        ride(i);
      }
      expect(world.ready).toBe(true);
    }
    expect(world.scenery.astray().map((o) => o.parent)).toEqual([]);
    for (const q of ['high', 'low'] as const) {
      world.setDetail(detailFor(q));
      ride(0);
    }
    world.dispose();
  });
  expect(said.flatMap((s) => s.mock.calls.map((c) => c.join(' ')))).toEqual([]);
  // Firefox can't work out sums of nothing but plain numbers, such as smoothstep( 780.0, 2080.0, 0.0 ), and draws nothing at all then
  expect(shaders.size).toBeGreaterThan(50);
  expect([...shaders].flatMap((code) => code.match(/(?<!@)\b(?!vec|[iuf]32)[a-z]\w*\( -?[\d.]+(, -?[\d.]+)* \)/g) ?? [])).toEqual([]);
  // the world takes 10 s on a Mac, and GitHub's computers, which have to pass this before anything goes live, are about 3 times slower
}, 120_000);
