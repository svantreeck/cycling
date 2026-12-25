import { getRoute, routeAt } from '../../game/routes';
import { doorOf } from '../landmarks';
import { makeRoom, planLandmarks } from '../landmarkPlan';
import { Terrain } from '../terrain';
import { hutDoors } from './heights';
import { emberFor } from './land';
import { onPath, planPaths } from './pathPlan';
import { bankShare } from './snow';

const route = getRoute('emberwood');
const terrain = new Terrain(route);
const plan = planLandmarks(route, terrain);
makeRoom(terrain, plan);
const doors = [...plan.flatMap((p) => (doorOf(p) ? [{ ...doorOf(p)!, d: p.d }] : [])), ...hutDoors(route)];
const paths = planPaths(route, doors, bankShare(route, emberFor(route)!));

it('digs a way to each building behind the banks of snow, and to no others', () => {
  const by = [8060, 8180, 8420, 9900, 10_050, 10_450];
  expect(paths).toHaveLength(by.length);
  for (const d of by) expect(paths.some((p) => Math.abs(p.d - d) < 45), `at ${d} m`).toBe(true);
});

it('leaves the road at its edge, square to it, and ends facing the door', () => {
  for (const { d, side, line } of paths) {
    const road = routeAt(route, d);
    const [a, b] = [line[0], line[line.length - 1]];
    expect(terrain.nearest(a.x, a.z).dist).toBeCloseTo(3.9, 0);
    expect((-a.dx * road.dz + a.dz * road.dx) * side).toBeGreaterThan(0.95);
    const door = doors.find((o) => Math.hypot(o.x - b.x, o.z - b.z) < 0.1)!;
    expect(b.dx * door.dx + b.dz * door.dz).toBeLessThan(-0.95);
    // and never comes back to the road
    for (const p of line) expect(terrain.nearest(p.x, p.z).dist).toBeGreaterThan(3.7);
  }
});

it('is easy to walk', () => {
  for (const { d, line, stepM } of paths)
    for (let i = 8; i < line.length; i++) {
      const rise = terrain.heightAt(line[i].x, line[i].z) - terrain.heightAt(line[i - 8].x, line[i - 8].z);
      expect(Math.abs(rise) / (8 * stepM), `${d} m, ${i * stepM} m along`).toBeLessThan(0.45);
    }
});

it('knows what is on it', () => {
  const [{ line }] = paths;
  const mid = line[line.length >> 1];
  expect(onPath(paths, mid.x, mid.z)).toBe(true);
  expect(onPath(paths, mid.x - mid.dz * 4, mid.z + mid.dx * 4)).toBe(false);
  expect(onPath(paths, mid.x - mid.dz * 4, mid.z + mid.dx * 4, 2)).toBe(true);
});
