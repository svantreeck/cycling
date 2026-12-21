import { getRoute, routeAt } from '../game/routes';
import { planLandmarks } from './landmarkPlan';
import { riverFor } from './river';
import { gridHeightAt, Terrain, terrainGrid } from './terrain';
import { GRID_HIGH_M, GRID_LOW_M } from './world';

const route = getRoute('valley');
const river = riverFor(route)!;
const terrain = new Terrain(route);
const along = (step: number) => Array.from({ length: Math.floor(river.lengthM / step) + 1 }, (_, i) => i * step);

it('only Willow Valley has a river', () => {
  expect(riverFor(getRoute('rolling'))).toBeNull();
  expect(riverFor(getRoute('emberwood'))).toBeNull();
});

it('keeps you company for about half the lap', () => {
  expect(river.lengthM / route.lengthM).toBeGreaterThan(0.4);
  expect(river.lengthM / route.lengthM).toBeLessThan(0.55);
});

it('never flows uphill, from the first lake to the second', () => {
  for (const s of along(10)) expect(river.at(s + 10).y, `at ${s} m`).toBeLessThanOrEqual(river.at(s).y + 1e-6);
  expect(river.lakes[0].level).toBeGreaterThan(river.lakes[1].level);
});

it('goes under the road at its three bridges, and keeps clear of it the rest of the way', () => {
  expect(river.crossings).toHaveLength(3);
  expect(terrain.bridges).toHaveLength(3);
  river.crossings.forEach((c, i) => {
    const [p, r] = [river.at(c.s), routeAt(route, c.d)];
    expect(Math.hypot(p.x - r.x, p.z - r.z)).toBeLessThan(2);
    expect(r.y - p.y).toBeGreaterThan(2);
    const [a, b] = terrain.bridges[i];
    expect(a).toBeLessThan(c.d - river.half(c.s));
    expect(b).toBeGreaterThan(c.d + river.half(c.s));
  });
  for (const s of along(10)) {
    if (river.crossings.some((c) => Math.abs(c.s - s) < 100)) continue;
    const p = river.at(s);
    expect(terrain.nearest(p.x, p.z).dist - river.half(s), `at ${s} m`).toBeGreaterThan(9);
  }
});

it.each([GRID_HIGH_M, GRID_LOW_M])('as drawn (a %i m mesh), the ground stays under the water and holds it in', (step) => {
  const grid = terrainGrid(terrain, step);
  for (const s of along(6)) {
    const p = river.at(s);
    const up = (l: number) => gridHeightAt(grid, p.x - p.dz * l, p.z + p.dx * l) - p.y;
    for (const u of [-0.6, 0, 0.6]) expect(up(u * river.half(s)), `bed at ${s} m`).toBeLessThan(-0.1);
    for (const side of [-1, 1]) {
      const l = side * (river.half(s) + 5);
      const w = river.water(p.x - p.dz * l, p.z + p.dx * l)!;
      // at the lakes, that's still water
      if (w.edge > 4) expect(up(l), `bank at ${s} m`).toBeGreaterThan(0);
    }
  }
});

it('has no landmark standing in it', () => {
  for (const p of planLandmarks(route, terrain)) expect(river.water(p.x, p.z)?.edge ?? Infinity, `${p.kind} at ${p.d} m`).toBeGreaterThan(0);
});
