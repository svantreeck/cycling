import { expect, it } from 'vitest';
import { getRoute, routeAt } from '../../game/routes';
import { planLandmarks } from '../landmarkPlan';
import { Terrain } from '../terrain';
import { BOATHOUSE_R, planBoathouses } from './boathouses';

const route = getRoute('lake');
const terrain = new Terrain(route);
const lake = terrain.lake!;
const marks = planLandmarks(route, terrain);
const houses = planBoathouses(route, terrain, marks);

it('has boathouses all round the lake, well apart, and none on the other maps', () => {
  expect(houses.length).toBeGreaterThan(7);
  for (const a of houses) for (const b of houses) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(200);
  expect(planBoathouses(getRoute('valley'), new Terrain(getRoute('valley')), [])).toEqual([]);
});

it('puts each with its back to the shore and its front over deep enough water', () => {
  for (const h of houses) {
    const [ox, oz] = [Math.sin(h.ry), Math.cos(h.ry)];
    expect(Math.abs(lake.edge(h.x, h.z))).toBeLessThan(1);
    for (const out of [4, 8, 14]) {
      expect(lake.edge(h.x + ox * out, h.z + oz * out)).toBeLessThan(0);
      expect(terrain.heightAt(h.x + ox * out, h.z + oz * out)).toBeLessThan(h.y);
    }
    expect(terrain.heightAt(h.x - ox * 4, h.z - oz * 4)).toBeGreaterThan(h.y);
  }
});

it('keeps them off the road, out of the town and off the beach, and away from the landmarks', () => {
  for (const h of houses) {
    expect(terrain.nearest(h.x, h.z).dist).toBeGreaterThan(20);
    expect(lake.town(h.x, h.z)).toBeGreaterThan(40);
    expect(lake.isResort(h.x, h.z)).toBe(false);
    for (const m of marks) expect(Math.hypot(m.x - h.x, m.z - h.z), m.kind).toBeGreaterThan(BOATHOUSE_R + 10);
  }
});

it('hides no more than the foot of one behind the ground, seen from the road', () => {
  for (const h of houses) {
    let [near, at] = [Infinity, 0];
    for (let d = 0; d < route.lengthM; d += 5) {
      const p = routeAt(route, d);
      const dist = Math.hypot(p.x - h.x, p.z - h.z);
      if (dist < near) [near, at] = [dist, d];
    }
    for (const back of [80, 40, 0]) {
      const eye = routeAt(route, at - back);
      const from = eye.y + 2.6;
      for (let u = 0.1; u < 0.94; u += 0.02) {
        const ground = terrain.heightAt(eye.x + (h.x - eye.x) * u, eye.z + (h.z - eye.z) * u);
        // how high up the house the line over the ground here comes out
        expect(from + (ground - from) / u - h.y, `at ${at - back} m`).toBeLessThan(1.6);
      }
    }
  }
});
