/**
 * Every route, built and drawn on a pretend graphics card: that all its shaders can be written, that nothing three.js
 * keeps to itself has moved since we last looked, that nothing that moves has been recorded as standing still, and that
 * Firefox will take the shaders.
 */
import * as THREE from 'three/webgpu';
import { defaultCosmetics, lookOf } from '../game/look';
import { routeAt, ROUTE_IDS, type RouteId } from '../game/routes';
import { routeOf } from '../game/world/trip';
import type { Folk } from './folk';
import { forks } from './forks';
import { MOST_LAMPS, type Lamps } from './lampLight';
import { besideRoad } from './lands';
import { ACROSS_M, MIDDLE_M, overRoads, spotsAlong, type Spot } from './onTheRoad';
import { detailFor } from './quality';
import { PAINT_M, ROAD_HALF, ROAD_UP_M } from './roadSurface';
import { breathe, finish } from './steps';
import type { Weebles } from './weeble';
import { World } from './world';
import { roadsOnMap } from './worldTerrain';
import { pretend, shaders } from './written';

const FRAMES = 10;

const roadsOf = (world: World) => (world.route.id === 'world' ? roadsOnMap() : [world.route]);

/** what lies on a road and is no higher than this is ridden over (m) */
const LOW_M = 0.4;

/** What a rider would go through, anything standing on a road, and what their wheels would sink into: whatever lies on it that's thicker than paint. */
function inTheWay(world: World) {
  const found = new Set<string>();
  // those who ride, and what's painted for them, are let off
  const { rider, ghost, pacer, crowd, sky, paint, marker } = world as unknown as Record<string, { group?: THREE.Object3D; mesh?: THREE.Object3D } & THREE.Object3D>;
  const allowed = [rider.group, ghost.group, pacer.group, crowd.group, sky.mesh, paint.mesh, marker];
  const standing = world.scene.children.filter((o) => !allowed.includes(o));
  overRoads(roadsOf(world), [world.scenery.kept, ...standing], [ROAD_UP_M + PAINT_M.sprint + 0.004, 2.2], ({ route, d, l }, { material }, up) => {
    if (up > LOW_M || l === MIDDLE_M) found.add(`${route.name} at ${Math.round(d / 20) * 20} m, ${up > LOW_M ? 'in the way' : `${(up * 100).toFixed(0)} cm up`}: ${(material as THREE.MeshLambertMaterial).color?.getHexString()}`);
  });
  return [...found];
}

/** how far from the middle of a road people keep: its curb is this far out (m) */
const OFF_ROAD_M = 3.6;

/** Who a rider would go through: everyone standing on a road, or walking over one, but for those at the crosswalks, who are off it before you come. */
function peopleInTheWay(world: World) {
  const found = new Set<string>();
  const roads = roadsOf(world);
  const look = (x: number, y: number, z: number, what: string) => {
    for (const r of roads) {
      const near = besideRoad(r, x, z);
      if (near.off > 60) continue;
      let [off, at, up] = [Infinity, 0, 0];
      for (let d = near.d - 40; d <= near.d + 40; d++) {
        const p = routeAt(r, d);
        const m = Math.hypot(p.x - x, p.z - z);
        if (m < off) [off, at, up] = [m, d, y - p.y];
      }
      // a road may go over them, or they over it
      if (off < OFF_ROAD_M && Math.abs(up) < 2.5) found.add(`${r.name} at ${Math.round(at / 5) * 5} m: ${what}`);
    }
  };
  const { groups } = (world as unknown as { crowd: { groups: { weebles: Weebles }[] } }).crowd;
  for (const { weebles } of groups) {
    const folk = weebles.group.userData.folk as Folk | undefined;
    if (!folk) for (let i = 0; i < weebles.count; i++) { const { x, y, z } = weebles.feet(i); look(x, y, z, 'a fan'); }
    for (const { x, y, z, to, round, over } of folk?.people ?? []) {
      if (over) continue;
      const n = to ? Math.ceil(Math.hypot(to.x - x, to.z - z)) : 0;
      for (let i = 0; i <= n; i++) look(x + (((to?.x ?? x) - x) * i) / (n || 1), y, z + (((to?.z ?? z) - z) * i) / (n || 1), to ? 'someone walking' : 'someone standing');
      if (round) for (let a = 0; a < Math.PI * 2; a += 1 / round.r) look(round.x + Math.cos(a) * round.r, y, round.z + Math.sin(a) * round.r, 'someone walking round');
    }
  }
  return [...found];
}

/** wheels may be this far over the road, or this deep in it (m): where two roads part they aren't quite as high as each other */
const EVEN_M = 0.0105;

/** Spots on what's paved between two roads that meet, numbered from here on instead of being so far to the right of one. */
const BETWEEN = 100;
const spotsBetween = (): Spot[] =>
  forks().flatMap(({ arms, ribs }) =>
    ribs.flatMap((own, k) =>
      own.slice(1).map((rib, i) => {
        // a little off the middle of each piece, where its two halves meet
        const corners: [{ x: number; y: number; z: number }, number][] = [[own[i].from, 0.35], [own[i].to, 0.25], [rib.from, 0.25], [rib.to, 0.15]];
        const of = (c: 'x' | 'y' | 'z') => corners.reduce((sum, [p, share]) => sum + p[c] * share, 0);
        return { route: arms[k].route, d: rib.d, l: BETWEEN + i, x: of('x'), y: of('y'), z: of('z') };
      }),
    ),
  );

/** Where a road, or what's paved between two, hasn't one surface, but none, or two that would flicker, or where its middle isn't as high as those who ride there. */
function surfaces(world: World) {
  const on = new Map<string, { n: number; spot: Spot }>();
  const uneven = new Set<string>();
  const paved: THREE.Object3D[] = [];
  world.scenery.kept.traverse((o) => (o as THREE.Mesh).geometry?.getAttribute('joined') && paved.push(o));
  const [roads, between] = [roadsOnMap(), spotsBetween()];
  // a road's edge goes in a little way under the one it meets
  const byEdge = ({ x, z }: Spot) => roads.some((r) => { const at = besideRoad(r, x, z).d; const off = Math.min(...Array.from({ length: 900 }, (_, i) => routeAt(r, at + (i - 450) * 0.1)).map((p) => Math.hypot(p.x - x, p.z - z))); return Math.abs(off - ROAD_HALF) < 0.2; });
  overRoads(roads, paved, [-0.3, 0.3], (spot, _, up, side) => {
    if (side) return;
    const at = `${spot.route.name} at ${Math.floor(spot.d)} m, ${spot.l}`;
    if ((spot.l === MIDDLE_M || spot.l >= BETWEEN) && Math.abs(up - ROAD_UP_M) > EVEN_M && !(spot.l >= BETWEEN && byEdge(spot))) uneven.add(`${at}: ${((up - ROAD_UP_M) * 100).toFixed(1)} cm`);
    on.set(at, { n: (on.get(at)?.n ?? 0) + 1, spot });
  }, between);
  const wanted = roads.reduce((sum, r) => sum + spotsAlong(r).length * ACROSS_M.length, between.length);
  return { missing: wanted - on.size, twice: [...on].filter(([, { n, spot }]) => n > 1 && !byEdge(spot)).map(([at]) => at), uneven: [...uneven] };
}

/** the most lamps that are near anywhere on the roads */
function mostLamps(world: World) {
  const { lamps } = world as unknown as { lamps: Lamps };
  return Math.max(...roadsOf(world).flatMap((r) => Array.from({ length: Math.floor(r.lengthM / 20) }, (_, i) => {
    const { x, y, z } = routeAt(r, i * 20);
    lamps.update(new THREE.Vector3(x, y, z));
    return lamps.near.length;
  })));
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
    expect(peopleInTheWay(world)).toEqual([]);
    if (id === 'world') {
      expect(surfaces(world)).toEqual({ missing: 0, twice: [], uneven: [] });
      // there's room for all of them
      expect(mostLamps(world)).toBeGreaterThan(100);
      expect(mostLamps(world)).toBeLessThan(MOST_LAMPS);
    }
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
