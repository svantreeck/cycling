import { expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import { getRoute } from '../../game/routes';
import { planLandmarks } from '../landmarkPlan';
import { Terrain } from '../terrain';
import { POOL, SLIDES } from './waterPark';

const route = getRoute('lake');
const terrain = new Terrain(route);
const park = planLandmarks(route, terrain).find((p) => p.kind === 'waterpark')!;

it('stands on level ground, nearer the road than the hills behind', () => {
  const at = (x: number, z: number) => terrain.heightAt(park.x + x * Math.cos(park.rot) + z * Math.sin(park.rot), park.z - x * Math.sin(park.rot) + z * Math.cos(park.rot));
  for (let x = -22; x <= 22; x += 4) for (let z = -17; z <= 17; z += 3.4) expect(Math.abs(at(x, z) - park.y)).toBeLessThan(0.35);
  expect(terrain.nearest(park.x, park.z).dist).toBeLessThan(50);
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
