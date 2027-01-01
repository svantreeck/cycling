import * as THREE from 'three/webgpu';
import { linesOf, routeAt } from '../../game/routes';
import { worldRoads } from '../../game/world/roads';
import type { Person } from '../folk';
import { Kit } from '../kit';
import { makeRoom, offFrom, planLandmarks } from '../landmarkPlan';
import { gridHeightAt, terrainGrid } from '../terrain';
import { GRID_HIGH_M, GRID_LOW_M } from '../world';
import { alongRoad, WorldTerrain } from '../worldTerrain';
import { BASKET, basket, ENVELOPE_M, envelope, PATTERNS, ropes, WIDEST } from './envelope';
import { blown, burning, climbed, drifted, LAUNCH as WAY, TETHER, tetheredUp } from './flight';
import { FEATHERS, grounds, lineOf, STAKES_M, type FiestaKits, type Put } from './grounds';
import { ALOFT, ARCH, BLANKETS, BOARD, FILLING, GROUNDS, LAUNCH, LINE, PICKUPS, STALLS, STANDING, TETHERED, VAN } from './land';
import { peopleAt } from './people';

// the cloth has its folds painted on a canvas: one that takes any call will do here
const pen: unknown = new Proxy(() => pen, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

const { route } = worldRoads().roads.valley;
const world = new WorldTerrain();
const terrain = alongRoad(world, 'valley');
const fiesta = terrain.fiesta!;
const plan = planLandmarks(route, terrain);
makeRoom(terrain, plan);
const own = plan.find((p) => p.kind === 'fiesta')!;
const grid = terrainGrid(terrain, GRID_HIGH_M);
const ground = (x: number, z: number) => gridHeightAt(grid, x, z);
const R = WIDEST[0] * 1.05;
/** how high a balloon is, with its basket (m) */
const TALL = BASKET.mouth + ENVELOPE_M;

const kits: FiestaKits = { k: new Kit(), c: new Kit(), fine: new Kit(), lit: new Kit(), signs: new Kit() };
const put: Put = (a, l, way, draw) => {
  const { x, z } = fiesta.at(a, l);
  for (const kit of Object.values(kits)) kit.push(x, ground(x, z), z, fiesta.turn(way));
  draw();
  for (const kit of Object.values(kits)) kit.pop();
};
grounds(kits, fiesta, ground, put, true);
const people = peopleAt(fiesta, ground);
const walk = (p: Person) => {
  const n = p.to ? 40 : 0;
  return Array.from({ length: n + 1 }, (_, i) => fiesta.on(p.x + ((p.to?.x ?? p.x) - p.x) * (i / (n || 1)), p.z + ((p.to?.z ?? p.z) - p.z) * (i / (n || 1))));
};

it('is the only one, clear of all else, and what a ride from the valley comes to in its first half mile', () => {
  expect(plan.filter((p) => p.kind === 'fiesta')).toHaveLength(1);
  for (const p of plan) if (p !== own) expect(offFrom(own, p.x, p.z), p.kind).toBeGreaterThan(p.r);
  const [line] = linesOf(route);
  expect(fiesta.d - line).toBeGreaterThan(600);
  expect(fiesta.d - line).toBeLessThan(810);
  // beside a straight: no part of its frame leaves the road
  for (let a = -150; a <= GROUNDS.to; a += 10) {
    const p = routeAt(route, fiesta.d + a);
    expect(Math.abs(fiesta.on(p.x, p.z).l), `${a}`).toBeLessThan(1.5);
  }
});

// the coarse one cuts a corner by the hill, where nothing stands
it.each([[GRID_HIGH_M, 0.09], [GRID_LOW_M, 0.16]])('lies on ground that hardly slopes, and goes over into the land round it (a %i m mesh)', (step, most) => {
  const drawn = terrainGrid(terrain, step);
  const at = (a: number, l: number) => {
    const { x, z } = fiesta.at(a, l);
    return gridHeightAt(drawn, x, z);
  };
  for (let a = 4; a < GROUNDS.to; a += 6)
    for (let l = 16; l < GROUNDS.far; l += 6) {
      expect(Math.abs(at(a + 2, l) - at(a - 2, l)) / 4, `${a} ${l}`).toBeLessThan(most);
      expect(Math.abs(at(a, l + 2) - at(a, l - 2)) / 4, `${a} ${l}`).toBeLessThan(most);
    }
  for (let a = -30; a < GROUNDS.to + 30; a += 6) for (let l = 12; l < GROUNDS.far + 30; l += 4) expect(Math.abs(at(a, l + 2) - at(a, l - 2)) / 4, `${a} ${l}`).toBeLessThan(0.7);
});

it('has no balloon touch another, or what is on the ground', () => {
  const up = [...STANDING, ...TETHERED, LAUNCH];
  up.forEach((o, i) => {
    for (const p of up.slice(i + 1)) expect(Math.hypot(o.a - p.a, o.l - p.l), `${o.a} ${p.a}`).toBeGreaterThan(R * 2 + 3);
    // they stay behind the line, and over the ground that's theirs
    expect(o.l - R).toBeGreaterThan(LINE.l + 1);
    expect(o.l + R).toBeLessThan(GROUNDS.far);
    expect(o.a - R > GROUNDS.from && o.a + R < GROUNDS.to).toBe(true);
    for (const p of PICKUPS) expect(Math.hypot(o.a - p.a, o.l - p.l), `${o.a} ${p.a}`).toBeGreaterThan(5);
    // the one that lies there is as long as the others are high
    const long = Math.max(0, FILLING.a - o.a, o.a - (FILLING.a + TALL));
    expect(Math.hypot(long, o.l - FILLING.l)).toBeGreaterThan(R * 1.5);
  });
});

it('has the ropes lift their baskets, rest them at the top and on the ground, and never jerk', () => {
  let [least, most] = [Infinity, 0];
  for (let t = 0; t < TETHER.every; t += 0.1) {
    const h = tetheredUp(t, 5);
    [least, most] = [Math.min(least, h), Math.max(most, h)];
    expect(Math.abs(tetheredUp(t + 0.1, 5) - h)).toBeLessThan(0.15);
  }
  expect(least).toBe(0);
  expect(most).toBeCloseTo(TETHER.high);
});

it('has the burners lit now and then, never brighter than full', () => {
  const lit = Array.from({ length: 3000 }, (_, i) => burning(i * 0.05, 3));
  for (const b of lit) expect(b >= 0 && b <= 1).toBe(true);
  const share = lit.filter((b) => b > 0.5).length / lit.length;
  expect(share).toBeGreaterThan(0.2);
  expect(share).toBeLessThan(0.5);
});

it('has one take off, clear of the others, and come back to where it stood', () => {
  let up = 0;
  let t = 0;
  for (; up < WAY.high - 0.01 && t < 200; t += 1 / 30) {
    const next = climbed(up, true, 1 / 30);
    expect(next).toBeGreaterThan(up);
    up = next;
    const [ex, ez] = blown(up);
    const from = fiesta.at(LAUNCH.a, LAUNCH.l);
    const at = fiesta.on(from.x + ex, from.z + ez);
    for (const o of STANDING) if (up < TALL + 1) expect(Math.hypot(at.a - o.a, at.l - o.l), `${up}`).toBeGreaterThan(R * 2);
    for (const o of TETHERED) if (up < TALL + TETHER.high + 1) expect(Math.hypot(at.a - o.a, at.l - o.l), `${up}`).toBeGreaterThan(R * 2);
    for (const o of ALOFT) expect(Math.hypot(at.a - o.a, at.l - o.l, up - o.up), `${up}`).toBeGreaterThan(R * 2 + 15);
    // high over the road by the time it's there
    if (Math.abs(at.l) < 20) expect(up).toBeGreaterThan(50);
  }
  expect(t).toBeLessThan(90);
  for (t = 0; up > 0 && t < 200; t += 1 / 30) up = climbed(up, false, 1 / 30);
  expect(up).toBe(0);
  expect(drifted(up)).toBe(0);
  // however long a frame takes
  expect(climbed(0, true, 1000)).toBe(WAY.high);
  expect(climbed(WAY.high, false, 1000)).toBe(0);
});

it('has those on their way high over the land', () => {
  for (const { a, l, up } of ALOFT) {
    const { x, z } = fiesta.at(a, l);
    for (const [dx, dz] of [[0, 0], [24, 0], [-24, 0], [0, 24], [0, -24]]) expect(fiesta.levelAt() + up - world.heightAt(x + dx, z + dz), `${a}`).toBeGreaterThan(45);
  }
});

it('has everyone on the ground, off the road, and out of what stands there', () => {
  expect(people.length).toBeGreaterThan(45);
  const solid = [
    ...STALLS.map((s) => ({ ...s, wide: 2, deep: 0.35, out: -0.95 })),
    { ...VAN, wide: 2.4, deep: 1.1, out: 0 },
    ...[...STANDING, ...TETHERED, LAUNCH].map((s) => ({ ...s, wide: 0.95, deep: 0.95, out: 0 })),
    ...[-1, 1].map((e) => ({ a: ARCH.a + (e * ARCH.w) / 2, l: ARCH.l, wide: 0.2, deep: 0.2, out: 0 })),
    ...FEATHERS.map(([a, l]) => ({ a, l, wide: 0.5, deep: 0.5, out: 0 })),
    ...PICKUPS.map((s) => ({ ...s, wide: 2, deep: 2, out: 0 })),
  ];
  for (const p of people) {
    expect(Math.abs(p.y - ground(p.x, p.z)), p.wears ?? '').toBeLessThan(0.1);
    for (const { a, l } of walk(p)) {
      const where = `${p.wears ?? ''} ${a.toFixed(1)} ${l.toFixed(1)}`;
      expect(a > GROUNDS.from && a < GROUNDS.to && l > 8 && l < GROUNDS.far, where).toBe(true);
      for (const s of solid) expect(Math.abs(a - s.a) > s.wide + 0.25 || Math.abs(l - s.l - s.out) > s.deep + 0.25, `${where} at ${s.a} ${s.l}`).toBe(true);
    }
  }
  // nobody walks over someone's lunch
  for (const p of people) if (p.to) for (const { a, l } of walk(p)) for (const b of BLANKETS) expect(Math.hypot(a - b.a, l - b.l)).toBeGreaterThan(2);
});

it('keeps its things on its own ground, with a gap in the line for the crews', () => {
  for (const { a, l } of [...STALLS, VAN, ...BLANKETS, ...PICKUPS, BOARD, ARCH, FILLING]) expect(a > GROUNDS.from && a < GROUNDS.to && l > 8 && l < GROUNDS.far, `${a} ${l}`).toBe(true);
  const [before, after] = lineOf();
  expect(after[0] - before[before.length - 1]).toBeGreaterThan(4);
  for (const { l } of TETHERED) expect(l - STAKES_M).toBeGreaterThan(LINE.l);
});

it('is built of sound shapes, and not too many', () => {
  basket(kits.k);
  ropes(kits.k);
  let tris = 0;
  const count = (g: THREE.BufferGeometry) => {
    for (const { array } of Object.values(g.attributes)) expect(array.every(Number.isFinite)).toBe(true);
    tris += (g.index?.count ?? g.attributes.position.count) / 3;
  };
  for (const kit of Object.values(kits)) {
    expect(kit.frame.equals(new THREE.Matrix4())).toBe(true);
    kit.build(new THREE.MeshLambertMaterial({ vertexColors: true }))!.traverse((o: THREE.Object3D) => count((o as THREE.Mesh).geometry));
  }
  expect(tris).toBeGreaterThan(5000);
  expect(tris).toBeLessThan(45_000);
  for (const p of PATTERNS) {
    const g = envelope(p);
    count(g);
    const uv = g.getAttribute('uv');
    // each in its own row of the picture
    const row = PATTERNS.indexOf(p);
    for (let i = 0; i < uv.count; i++) expect(Math.floor((1 - uv.getY(i)) * PATTERNS.length)).toBe(row);
  }
});
