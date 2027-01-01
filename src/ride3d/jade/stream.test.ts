import { expect, it } from 'vitest';
import { worldRoads } from '../../game/world/roads';
import { WorldTerrain } from '../worldTerrain';
import { jadeFor } from './land';

const jade = jadeFor(worldRoads().roads.jade.route)!;
const { points } = jade.stream;
const terrain = new WorldTerrain();

it('only ever runs downhill, from far up the mountain into the river by the road', () => {
  points.slice(1).forEach((p, i) => expect(p.y, `${p.s} m`).toBeLessThanOrEqual(points[i].y));
  expect(points[0].y - jade.level).toBeGreaterThan(90);
  const end = points[points.length - 1];
  expect(end.y).toBeCloseTo(jade.level, 1);
  expect(jade.inValley(end.x, end.z)!.edge).toBeLessThan(0);
});

it('lies in its bed, between banks that are higher than it', () => {
  for (const p of points.slice(2, -4)) {
    expect(terrain.heightAt(p.x, p.z), `${p.s} m`).toBeLessThan(p.y - 0.8);
    for (const side of [-1, 1]) {
      const l = side * (p.half + 2.5);
      expect(terrain.heightAt(p.x - p.dz * l, p.z + p.dx * l), `${p.s} m, ${l} m to the right`).toBeGreaterThan(p.y - 0.1);
    }
  }
});

it('keeps well clear of every road', () => {
  for (const p of points) expect(terrain.nearest(p.x, p.z).dist, `${p.s} m`).toBeGreaterThan(95);
});

it('is found at its nearest from anywhere, though most of it is passed over', () => {
  const { x0, x1, z0, z1 } = jade.stream.box;
  for (let i = 0; i < 40; i++)
    for (let j = 0; j < 40; j++) {
      const [x, z] = [x0 + ((x1 - x0) * (i + 0.5)) / 40, z0 + ((z1 - z0) * (j + 0.5)) / 40];
      const nearest = Math.min(...points.map((p) => Math.hypot(x - p.x, z - p.z) - p.half));
      const edge = jade.stream.water(x, z)?.edge ?? Infinity;
      // it narrows between two points, so the nearest of its middle may be a hair further from the water
      if (nearest < 60) expect(edge, `${Math.round(x)}, ${Math.round(z)}`).toBeLessThan(nearest + 0.1);
    }
});
