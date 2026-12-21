import { getRoute, routeAt } from '../game/routes';
import { BRIDGE_M, railFor, RAIL_OFF_M } from './rail';
import { gridHeightAt, Terrain, terrainGrid } from './terrain';
import { GRID_HIGH_M, GRID_LOW_M } from './world';

const route = getRoute('rolling');
const rail = railFor(route)!;
const [from, to] = rail.mouths;
const terrain = new Terrain(route);
const along = (step: number) => Array.from({ length: Math.floor((to - from) / step) }, (_, i) => from + i * step);
const onViaduct = (s: number, margin = 0) => terrain.viaducts.some(([a, b]) => s > a - margin && s < b + margin);

it('only Hollowbrook has a railway', () => {
  expect(railFor(getRoute('valley'))).toBeNull();
  expect(railFor(getRoute('emberwood'))).toBeNull();
});

it('crosses high over the road three times, and keeps well away from it the rest of the way', () => {
  expect(rail.crossings).toHaveLength(3);
  for (const c of rail.crossings) {
    const [p, r] = [rail.at(c.s), routeAt(route, c.d)];
    expect(Math.hypot(p.x - r.x, p.z - r.z)).toBeLessThan(1);
    expect(p.y - r.y).toBeCloseTo(BRIDGE_M, 0);
  }
  for (const s of along(10)) {
    if (rail.crossings.some((c) => Math.abs(c.s - s) < 160)) continue;
    const p = rail.at(s);
    expect(terrain.nearest(p.x, p.z).dist, `at ${s} m`).toBeGreaterThan(RAIL_OFF_M - 3);
  }
});

it('clears the road by a good height wherever it is above it', () => {
  for (const c of rail.crossings)
    for (let s = c.s - 40; s <= c.s + 40; s += 1) {
      const p = rail.at(s);
      const n = terrain.nearest(p.x, p.z);
      if (n.dist < 7) expect(p.y - n.roadY).toBeGreaterThan(6.6);
    }
});

it('climbs and bends gently enough for a train', () => {
  for (const s of along(12)) {
    const [a, b] = [rail.at(s), rail.at(s + 12)];
    expect(Math.abs(b.y - a.y) / 12, `slope at ${s} m`).toBeLessThan(0.045);
    // at least a 60 m radius
    expect(Math.acos(Math.min(1, a.dx * b.dx + a.dz * b.dz)), `bend at ${s} m`).toBeLessThan(12 / 60);
  }
});

it('finds its way between distances along the road and the line', () => {
  for (const c of rail.crossings) expect(rail.beside(c.d + 2 * route.lengthM)).toBeCloseTo(c.s, 0);
  // the last of the lap is beside the start of the line, and Thornback Hill is over the tunnel
  expect(rail.beside(route.lengthM - 100)).toBeGreaterThan(from);
  expect(rail.beside(route.lengthM - 100)).toBeLessThan(from + 500);
  expect(rail.beside(12_500)).toBeNull();
});

it.each([GRID_HIGH_M, GRID_LOW_M])('as drawn (a %i m mesh), the ground never covers the track, nor leaves it hanging', (step) => {
  const grid = terrainGrid(terrain, step);
  for (const s of along(6)) {
    const p = rail.at(s);
    for (const l of [-3, 0, 3]) {
      const above = p.y - gridHeightAt(grid, p.x - p.dz * l, p.z + p.dx * l);
      expect(above, `at ${s} m`).toBeGreaterThan(0.3);
      if (!onViaduct(s, 30)) expect(above, `at ${s} m`).toBeLessThan(4);
    }
  }
});

it('goes into a hill at both ends', () => {
  for (const s of [from - 45, to + 45]) {
    const p = rail.at(s);
    expect(terrain.heightAt(p.x, p.z) - p.y).toBeGreaterThan(8);
  }
});
