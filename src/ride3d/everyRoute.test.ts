/**
 * Every route, built and drawn on a pretend graphics card: that all its shaders can be written, that nothing three.js
 * keeps to itself has moved since we last looked, that nothing that moves has been recorded as standing still, and that
 * Firefox will take the shaders.
 */
import * as THREE from 'three/webgpu';
import { WORKOUTS } from '../game/challenges';
import { defaultCosmetics, lookOf } from '../game/look';
import { REFERENCE_SETUP } from '../game/physics';
import { routeAt, ROUTE_IDS, type Route, type RouteId } from '../game/routes';
import { listOf } from '../game/stepList';
import { isTrip, routeOf } from '../game/world/trip';
import { takenBy, watch } from './astray';
import { openCard } from './card';
import type { Folk } from './folk';
import { forks } from './forks';
import { MOST_LAMPS, type Lamps } from './lampLight';
import { besideRoad } from './lands';
import { ACROSS_M, MIDDLE_M, overRoads, spotsAlong, type Spot } from './onTheRoad';
import { nearestAlong } from './pathPlan';
import { brushwork, pretend } from './pretend';
import { detailFor } from './quality';
import { PAINT_M, ROAD_HALF, ROAD_UP_M } from './roadSurface';
import { breathe } from './steps';
import { onTee, tees } from './tee';
import { twins } from './twins';
import { wayAhead } from './way';
import type { Weebles } from './weeble';
import { World } from './world';
import { roadsOnMap } from './worldTerrain';

const FRAMES = 10;

const roadsOf = (world: World) => (world.route.id === 'world' ? roadsOnMap() : [world.route]);

/** what lies on a road and is no higher than this is ridden over (m) */
const LOW_M = 0.4;

/** What a rider would go through, anything standing on a road, and what their wheels would sink into: whatever lies on it that's thicker than paint. */
function inTheWay(world: World, still: THREE.Object3D[]) {
  const found = new Set<string>();
  // those who ride, and what's painted for them, are let off
  const { rider, ghost, pacer, crowd, birds, sky, paint } = world as unknown as Record<string, { group?: THREE.Object3D; mesh?: THREE.Object3D; meshes?: THREE.Object3D[] }>;
  const allowed = [rider.group, ghost.group, pacer.group, crowd.group, birds.group, sky.mesh, ...paint.meshes!];
  const standing = world.scene.children.filter((o) => !allowed.includes(o));
  overRoads(roadsOf(world), [...still, ...standing], [ROAD_UP_M + PAINT_M.sprint + 0.004, 2.2], ({ route, d, l }, { material }, up) => {
    if (up > LOW_M || l === MIDDLE_M) found.add(`${route.name} at ${Math.round(d / 20) * 20} m, ${up > LOW_M ? 'in the way' : `${(up * 100).toFixed(0)} cm up`}: ${(material as THREE.MeshLambertMaterial).color?.getHexString()}`);
  });
  return [...found];
}

/** how far from the middle of a road people keep: its curb is this far out (m) */
const OFF_ROAD_M = 3.6;

/** Where a street leaves another round a corner it's only the way you go over what's paved there. Is a spot near it at d behind the curb, by more than `margin`? */
const behindCurb = (route: Route, d: number, x: number, z: number, margin: number) =>
  tees().some((tee) => route === tee.side && d < tee.own && !onTee(tee, x, z, margin) && Math.abs(nearestAlong(tee.main, x, z, tee.from).l) > ROAD_HALF + margin);

/** Who a rider would go through: everyone standing on a road, or walking over one, but for those at the crosswalks, who are off it before you come, or wait for you. */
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
      if (off < OFF_ROAD_M && Math.abs(up) < 2.5 && !behindCurb(r, at, x, z, OFF_ROAD_M - ROAD_HALF)) found.add(`${r.name} at ${Math.round(at / 5) * 5} m: ${what}`);
    }
  };
  const { groups } = (world as unknown as { crowd: { groups: { weebles: Weebles }[] } }).crowd;
  for (const { weebles } of groups) {
    const folk = weebles.group.userData.folk as Folk | undefined;
    if (!folk) for (let i = 0; i < weebles.count; i++) { const { x, y, z } = weebles.feet(i); look(x, y, z, 'a fan'); }
    for (const { x, y, z, to, round, over, yields } of folk?.people ?? []) {
      if (over) continue;
      const long = to ? Math.hypot(to.x - x, to.z - z) : 0;
      const n = Math.ceil(long);
      const waits = (m: number) => yields && m > yields.from && m < yields.to;
      for (let i = 0; i <= n; i++) if (!waits((long * i) / (n || 1))) look(x + (((to?.x ?? x) - x) * i) / (n || 1), y, z + (((to?.z ?? z) - z) * i) / (n || 1), to ? 'someone walking' : 'someone standing');
      if (round) for (let a = 0; a < Math.PI * 2; a += 1 / round.r) look(round.x + Math.cos(a) * round.r, y, round.z + Math.sin(a) * round.r, 'someone walking round');
    }
  }
  return [...found];
}

/** wheels may be this far over the road, or this deep in it (m): where two roads part they aren't quite as high as each other */
const EVEN_M = 0.0105;

/** Spots on what's paved between two roads that meet, numbered from here on instead of being so far to the right of one. */
const BETWEEN = 100;
type At = Pick<Spot, 'x' | 'y' | 'z'>;
/** a little off the middle of a piece, where its two halves meet */
function within(...corners: [At, At, At, At]): At {
  const of = (c: keyof At) => [0.35, 0.25, 0.25, 0.15].reduce((sum, share, i) => sum + corners[i][c] * share, 0);
  return { x: of('x'), y: of('y'), z: of('z') };
}
const spotsBetween = (): Spot[] => [
  ...forks().flatMap(({ arms, ribs }) => ribs.flatMap((own, k) => own.slice(1).map((rib, i) => ({ route: arms[k].route, d: rib.d, l: BETWEEN + i, ...within(own[i].from, own[i].to, rib.from, rib.to) })))),
  // in the mouth of a street, but for where it goes in under that
  ...tees().flatMap(({ side, rows }) => rows.slice(1, -1).flatMap((row, i) => row.slice(1).map((p, j) => ({ route: side, d: i, l: BETWEEN + j, ...within(rows[i][j], rows[i][j + 1], row[j], p) })))),
];

const nameOf = ({ route, d, l }: Pick<Spot, 'route' | 'd' | 'l'>) => `${route.name} at ${Math.floor(d)} m, ${l}`;

/** Where a road, or what's paved between two, hasn't one surface, but none, or two that would flicker, or where its middle isn't as high as those who ride there. */
function surfaces(still: THREE.Mesh[]) {
  const on = new Map<string, { n: number; spot: Spot }>();
  const uneven = new Set<string>();
  const paved = still.filter((o) => o.geometry.getAttribute('joined'));
  const [roads, between] = [roadsOnMap(), spotsBetween()];
  // a road's edge goes in a little way under the one it meets
  const byEdge = ({ x, z }: Spot) => roads.some((r) => { const at = besideRoad(r, x, z).d; const off = Math.min(...Array.from({ length: 900 }, (_, i) => routeAt(r, at + (i - 450) * 0.1)).map((p) => Math.hypot(p.x - x, p.z - z))); return Math.abs(off - ROAD_HALF) < 0.2; });
  overRoads(roads, paved, [-0.3, 0.3], (spot, _, up, side) => {
    if (side) return;
    const at = nameOf(spot);
    if ((spot.l === MIDDLE_M || spot.l >= BETWEEN) && Math.abs(up - ROAD_UP_M) > EVEN_M && !(spot.l >= BETWEEN && byEdge(spot))) uneven.add(`${at}: ${((up - ROAD_UP_M) * 100).toFixed(1)} cm`);
    on.set(at, { n: (on.get(at)?.n ?? 0) + 1, spot });
  }, between);
  const along = roads.flatMap((route) =>
    spotsAlong(route).flatMap((d) => {
      const { x, z, dx, dz } = routeAt(route, d);
      return ACROSS_M.filter((l) => !behindCurb(route, d, x - dz * l, z + dx * l, 0.03)).map((l) => ({ route, d, l }));
    }),
  );
  const missing = [...along, ...between].map(nameOf).filter((at) => !on.has(at));
  return { missing, twice: [...on].filter(([, { n, spot }]) => n > 1 && !byEdge(spot)).map(([at]) => at), uneven: [...uneven] };
}

/** The clocks that what's in a world goes by. */
function clocksOf(world: World) {
  type Part = { clock?: object; o?: { clock?: object }; stage?: { clock?: object } } | undefined;
  const { clock, places } = world as unknown as { clock: object; places: { place: { lotScenes: Part[] } }[] };
  const parts = places.flatMap(({ place }) => [...(Object.values(place) as Part[]), ...place.lotScenes]);
  return new Set([clock, ...parts.flatMap((p) => [p?.clock, p?.o?.clock, p?.stage?.clock].filter((c) => !!c))]);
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

/** the pictures that are there on the graphics card from now on, but for the single pixels that three.js has stand in for others */
function picturesOn(device: GPUDevice) {
  const there = new Set<string>();
  const { createTexture } = device;
  let n = 0;
  device.createTexture = (how) => {
    const picture = createTexture.call(device, how);
    const { width, height } = picture;
    const name = `${++n}: ${width} x ${height} ${how.format}`;
    if (width * height > 1) there.add(name);
    return Object.assign(picture, { destroy: () => there.delete(name) });
  };
  return there;
}

/** the shaders that are asked for from now on: the card itself still knows those of the worlds before */
function shadersOf(device: GPUDevice) {
  const texts: string[] = [];
  const { createShaderModule } = device;
  device.createShaderModule = (how) => {
    texts.push(how.code);
    return createShaderModule.call(device, how);
  };
  return texts;
}

/** Whatever is drawn anywhere but where it is: that's only worked out for what shows, before the first picture of a frame (whereabouts.ts). */
function misplaced(world: World) {
  const { renderer, scene } = world as unknown as { renderer: THREE.WebGPURenderer; scene: THREE.Scene };
  const { render } = renderer;
  const found = new Set<string>();
  const look = (o: THREE.Object3D, around: THREE.Matrix4) => {
    if (!o.visible) return;
    const own = o.matrixAutoUpdate ? new THREE.Matrix4().compose(o.position, o.quaternion, o.scale) : o.matrix;
    const at = o.matrixWorldAutoUpdate ? around.clone().multiply(own) : o.matrixWorld;
    if (at.elements.some((n, i) => Math.abs(n - o.matrixWorld.elements[i]) > 1e-3)) found.add(`${o.type} ${o.name} in a ${o.parent?.type} at ${o.getWorldPosition(new THREE.Vector3()).toArray().map(Math.round)}`);
    for (const c of o.children) look(c, at);
  };
  renderer.render = function (o, camera) {
    if (o === scene) look(scene, new THREE.Matrix4());
    return render.call(this, o, camera);
  };
  return found;
}

/** in one step of building a world there are at most so many strokes of a pen, and so many pixels read back: more of them hold up the page */
const MOST_STROKES = 14_000;
const MOST_READ = 300_000;

/** Build it, and say which steps paint too much in one go. */
function buildAll(world: World) {
  const heavy: string[] = [];
  let doing = '';
  const steps = world.build((_, now) => (doing = now));
  for (let i = 1; ; i++) {
    const before = { ...brushwork };
    const { done } = steps.next();
    const [strokes, read] = [brushwork.strokes - before.strokes, brushwork.read - before.read];
    if (strokes > MOST_STROKES || read > MOST_READ) heavy.push(`step ${i}, '${doing}': ${strokes} strokes of a pen and ${read} pixels read back, of ${MOST_STROKES} and ${MOST_READ} at the most`);
    if (done) return heavy;
  }
}

it.each<RouteId>([...ROUTE_IDS, 'world'])('draws %s, with nothing recorded that moves', async (id) => {
  // three.js only says so when a shader goes wrong
  const said = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')].map((s) => s.mockImplementation(() => {}));
  let shaders: string[] = [];
  await pretend(async (canvas) => {
    const world = new World(canvas, routeOf({ routeId: id }), { theme: 'dusk', look: lookOf(defaultCosmetics(), 14), quality: 'ultra' });
    await world.start();
    const { device } = await openCard();
    const pictures = picturesOn(device);
    shaders = shadersOf(device);
    let heavy: string[] = [];
    const found = takenBy(() => (heavy = buildAll(world)));
    // whatever takes long to paint goes in steps (steps.ts)
    expect(heavy).toEqual([]);
    const astray = watch(found);
    const still = found.map((f) => f.own);
    // only one of these is heeded for each thing (scenery.ts)
    expect(found.filter(({ own, above }) => [own, ...above].filter((o) => o.userData.near).length > 1)).toHaveLength(0);
    // now, as shapes are gone from here once the graphics card has them (slim.ts)
    expect(inTheWay(world, still)).toEqual([]);
    expect(peopleInTheWay(world)).toEqual([]);
    // or some water would stand still: see clockNode (water.ts)
    expect(clocksOf(world).size).toBe(1);
    if (id === 'world') {
      expect(surfaces(still)).toEqual({ missing: [], twice: [], uneven: [] });
      // there's room for all of them
      expect(mostLamps(world)).toBeGreaterThan(100);
      expect(mostLamps(world)).toBeLessThan(MOST_LAMPS);
    }
    world.resize(800, 500);
    const lost = misplaced(world);
    const steps = listOf(WORKOUTS[0].steps.map((s) => ({ ...s, durationSec: 12 })));
    const riding = (i: number) => {
      const d = (i / FRAMES) * world.route.lengthM;
      const way = wayAhead({ route: world.route, d, v: 8, turn: isTrip(world.route) ? world.route.turns[0] : null, attempt: null, workout: { steps, stepIndex: 0, stepElapsedSec: 2, ftp: 200, offsetW: 0, holds: 110, rider: { heightCm: 178, weightKg: 82 }, bike: REFERENCE_SETUP }, gap: null });
      return { d, v: 8, cadence: 88, way };
    };
    const ride = (i: number) => world.frame(0.7, riding(i));
    // the first as one that nobody sees: at each rest, what's been drawn has been handed over
    const { handover } = world as unknown as { handover: { open: boolean } };
    let rests = 0;
    for (const _ of world.frameInSteps(0.7, riding(0))) if (!handover.open) rests++;
    expect(rests).toBeGreaterThan(8);
    for (let i = 0; i < FRAMES; i++) {
      ride(i);
      // what the graphics card hadn't seen yet is only drawn once it's ready, and all kinds are rehearsed before the first
      for (let tries = 0; !world.ready && tries < 100; tries++) {
        await breathe();
        ride(i);
      }
      expect(world.ready).toBe(true);
    }
    expect(astray().map((o) => [o.name, o.position, o.visible])).toEqual([]);
    expect([...lost]).toEqual([]);
    for (const q of ['medium', 'low'] as const) {
      world.setDetail(detailFor(q));
      ride(0);
    }
    expect(pictures.size).toBeGreaterThan(20);
    world.dispose();
    await breathe();
    // the last frame may only have been on its way
    ride(0);
    expect([...pictures]).toEqual([]);
  });
  expect(said.flatMap((s) => s.mock.calls.map((c) => c.join(' ')))).toEqual([]);
  // Firefox can't work out sums of nothing but plain numbers, such as smoothstep( 780.0, 2080.0, 0.0 ), and draws nothing at all then
  const { texts } = (await openCard()).known.all;
  expect(texts.length).toBeGreaterThan(50);
  expect(texts.flatMap((code) => code.match(/(?<!@)\b(?!vec|[iuf]32)[a-z]\w*\( -?[\d.]+(, -?[\d.]+)* \)/g) ?? [])).toEqual([]);
  // three.js writes a shader for each number of copies of a thing that has more than seven attributes, of which most aren't there before a ride (warmUp.ts); a rider always has as many parts
  expect(texts.filter((code) => code.includes('@vertex') && /value : array< array<vec4<f32>, 4>/.test(code) && !/\bjoint : vec4/.test(code))).toEqual([]);
  // and all but the one with which three.js makes pictures smaller are quick to work out (texts.ts)
  expect(texts.filter((code) => /mat\dx\d/.test(code)).length).toBeLessThanOrEqual(1);
  // each would take a device half a second that's new to it
  expect(shaders.length).toBeGreaterThan(50);
  expect(twins(shaders)).toEqual([]);
  // the world takes 10 s on a Mac, and GitHub's computers, which have to pass this before anything goes live, are about 3 times slower
}, 120_000);
