import { EMBER_AT } from '../../game/emberLoop';
import { getRoute, routeAt, ROUTE_IDS } from '../../game/routes';
import { planLandmarks } from '../landmarkPlan';
import { gridHeightAt, Terrain, terrainGrid } from '../terrain';
import { GRID_HIGH_M, GRID_LOW_M } from '../world';
import { emberFor, FALL_HIGH_M, FALL_UP_M, GORGE_DEEP_M, PISTE, VILLAGE_HALF_M } from './land';

const route = getRoute('emberwood');
const terrain = new Terrain(route);
const ember = emberFor(route)!;
const side = (d: number, l: number) => {
  const p = routeAt(route, d);
  return { x: p.x - p.dz * l, z: p.z + p.dx * l, y: p.y };
};

it('only Emberwood has this mountain', () => {
  expect(ROUTE_IDS.filter((id) => emberFor(getRoute(id)))).toEqual(['emberwood']);
});

it('opens out below the climb: the valley is far down on your right, and the mountain goes up on your left', () => {
  for (const d of [5700, 6400, 8400, 8600]) {
    const at = (l: number) => terrain.heightAt(side(d, l).x, side(d, l).z) - side(d, 0).y;
    expect(at(90), `right at ${d} m`).toBeLessThan(-12);
    expect(at(300), `right at ${d} m`).toBeLessThan(-35);
    expect(at(-300), `left at ${d} m`).toBeGreaterThan(5);
  }
});

it('has a gorge under the bridge, and a waterfall you can see from it', () => {
  const [[a, b]] = terrain.bridges;
  expect(a).toBeLessThan(ember.gorgeD - 15);
  expect(b).toBeGreaterThan(ember.gorgeD + 15);
  expect(b - a).toBeLessThan(70);
  const road = routeAt(route, ember.gorgeD);
  expect(road.y - terrain.heightAt(road.x, road.z)).toBeGreaterThan(GORGE_DEEP_M - 1);
  // on the left, falling most of the way down
  const fall = ember.fromGorge(0, FALL_UP_M);
  expect((fall.z - road.z) * road.dx - (fall.x - road.x) * road.dz).toBeLessThan(0);
  expect(ember.streamBed(FALL_UP_M + 1) - ember.streamBed(FALL_UP_M)).toBeGreaterThan(FALL_HIGH_M - 1);
});

it.each([GRID_HIGH_M, GRID_LOW_M])('as drawn (a %i m mesh), the stream runs in a bed all the way, and never in the air', (step) => {
  const grid = terrainGrid(terrain, step);
  for (let up = -140; up < 125; up += 5) {
    if (Math.abs(up - FALL_UP_M) < 10) continue;
    const { x, z } = ember.fromGorge(ember.streamBend(up), up);
    const below = ember.streamBed(up) + 0.7 - gridHeightAt(grid, x, z);
    expect(below, `${up} m up`).toBeGreaterThan(0);
    expect(below, `${up} m up`).toBeLessThan(3.5);
  }
});

it('has level ground for the village, and an even slope up from it to ski down', () => {
  for (let along = -100; along < VILLAGE_HALF_M - 20; along += 30)
    for (const out of [-35, 35, 60]) {
      const { x, z } = ember.fromVillage(along, out);
      expect(Math.abs(terrain.heightAt(x, z) - ember.villageY), `${along} m along, ${out} m out`).toBeLessThan(1.6);
    }
  const slope = (up: number) => terrain.heightAt(ember.fromVillage(-50, -up).x, ember.fromVillage(-50, -up).z);
  for (let up = PISTE.foot + 20; up < PISTE.top - 40; up += 20) {
    const rise = slope(up + 20) - slope(up);
    expect(rise, `${up} m up`).toBeGreaterThan(0);
    expect(rise, `${up} m up`).toBeLessThan(7);
  }
});

it('keeps trees and landmarks out of the stream, the village and the ski slope', () => {
  for (const p of planLandmarks(route, terrain)) {
    expect(ember.piste(p.x, p.z)).toBeGreaterThan(p.r);
    expect(ember.fromTown(p.x, p.z)).toBeGreaterThan(p.r);
    expect(ember.isZigzag(p.x, p.z)).toBe(false);
  }
  const { x, z } = side(EMBER_AT.top + 250, 30);
  expect(ember.noTrees(x, z, 0.99)).toBe(true);
  const slope = ember.fromVillage(0, -300);
  expect(ember.noTrees(slope.x, slope.z, 0.99)).toBe(true);
  expect(ember.noTrees(side(3300, 20).x, side(3300, 20).z, 0)).toBe(false);
});

it('has no farm animals up in the snow', () => {
  const high = (y: number) => (y - route.minY) / (route.maxY - route.minY);
  for (const p of planLandmarks(route, terrain)) if (['sheep', 'cows', 'horses'].includes(p.kind)) expect(high(routeAt(route, p.d).y)).toBeLessThan(0.3);
});
