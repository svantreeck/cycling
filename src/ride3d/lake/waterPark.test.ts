import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { LAKE_AT } from '../../game/lakeLoop';
import { getRoute } from '../../game/routes';
import { planLandmarks } from '../landmarkPlan';
import { gridHeightAt, Terrain, terrainGrid } from '../terrain';
import { GRID_HIGH_M, GRID_LOW_M } from '../world';
import { crosswalksOf } from '../crosswalks';
import { BEACH_HALF_M, HOTELS_HALF_M, PARK, lakeFor } from './land';
import { GATE, POOL, SLIDES } from './waterPark';

const route = getRoute('lake');
const terrain = new Terrain(route);
const park = planLandmarks(route, terrain).find((p) => p.kind === 'waterpark')!;

/** x along its front, z toward the road */
const spot = (x: number, z: number) => [park.x + x * Math.cos(park.rot) + z * Math.sin(park.rot), park.z - x * Math.sin(park.rot) + z * Math.cos(park.rot)] as const;

it('stands on level ground, nearer the road than the hills behind', () => {
  const at = (x: number, z: number) => terrain.heightAt(...spot(x, z));
  for (let x = -22; x <= 22; x += 4) for (let z = -17; z <= 17; z += 3.4) expect(Math.abs(at(x, z) - park.y)).toBeLessThan(0.35);
  expect(terrain.nearest(park.x, park.z).dist).toBeLessThan(50);
});

it('stands between the hotels and the end of the beach, its front square to the road', () => {
  const lake = lakeFor(route)!;
  for (const x of [-PARK.wide / 2, PARK.wide / 2]) {
    const { along, out } = lake.atBeach(...spot(x, PARK.deep / 2));
    expect(along).toBeGreaterThan(HOTELS_HALF_M);
    expect(along).toBeLessThan(BEACH_HALF_M);
    expect(out).toBeCloseTo(PARK.deep / 2 - PARK.out, 1);
  }
});

it('has a crosswalk from its gate to the beach', () => {
  const { along } = lakeFor(route)!.atBeach(...spot(GATE.x, PARK.deep / 2));
  expect(crosswalksOf(route).some((c) => Math.abs(c.d - LAKE_AT.beach - along) < 0.5)).toBe(true);
});

it.each([GRID_HIGH_M, GRID_LOW_M])('as drawn (a %i m mesh), no ground comes up through its paving or the way to its gate', (step) => {
  const grid = terrainGrid(terrain, step);
  const paved = [[-PARK.wide / 2, PARK.wide / 2, -PARK.deep / 2, PARK.deep / 2], [GATE.x - 3, GATE.x + 3, PARK.deep / 2, PARK.out - 6]];
  for (const [x0, x1, z0, z1] of paved) for (let x = x0; x <= x1; x += 1) for (let z = z0; z <= z1; z += 1) expect(gridHeightAt(grid, ...spot(x, z)) - park.y, `${x}, ${z}`).toBeLessThan(0.33);
});

it('has the hill behind it ease up from there, no steeper than a bank', () => {
  for (let x = -90; x <= 90; x += 10) for (let z = 0; z > -110; z -= 5) expect(Math.abs(terrain.heightAt(...spot(x, z)) - terrain.heightAt(...spot(x, z - 5))), `${x}, ${z}`).toBeLessThan(3.5);
});

it('has slides that run downhill all the way, into the pool', () => {
  for (const { path } of SLIDES) {
    const curve = new THREE.CatmullRomCurve3(path, false, 'centripetal');
    const heights = curve.getSpacedPoints(60).map((p) => p.y);
    heights.forEach((y, i) => i && expect(y).toBeLessThan(heights[i - 1] + 0.05));
    const end = curve.getPointAt(1);
    expect(end.x).toBeGreaterThan(POOL.x0 + 0.5);
    expect(end.x).toBeLessThan(POOL.x1 - 0.5);
    expect(end.z).toBeGreaterThan(POOL.z0 + 0.5);
    expect(end.z).toBeLessThan(POOL.z1 - 0.5);
  }
});
