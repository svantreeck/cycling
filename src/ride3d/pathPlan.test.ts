import { getRoute, routeAt, type RouteId } from '../game/routes';
import { planBoathouses } from './lake/boathouses';
import { makeRoom, planLandmarks } from './landmarkPlan';
import { FARM_GATE, SCALE } from './landmarks';
import { onPath, type DoorPath } from './pathPlan';
import { pathsFor } from './paths';
import { Terrain } from './terrain';

const planned = (id: RouteId) => {
  const route = getRoute(id);
  const terrain = new Terrain(route);
  const plan = planLandmarks(route, terrain);
  makeRoom(terrain, plan);
  const boathouses = planBoathouses(route, terrain, plan);
  return { route, terrain, plan, boathouses, paths: pathsFor(route, terrain, plan, boathouses) };
};
const near = (paths: DoorPath[], d: number) => paths.filter((p) => !p.inner && Math.abs(p.d - d) < 60);

describe.each(['valley', 'rolling', 'emberwood', 'lake'] as const)('%s paths', (id) => {
  const { route, terrain, plan, boathouses, paths } = planned(id);
  const outer = paths.filter((p) => !p.inner);

  it('lead to the churches, cafés, farms and so on beside the road', () => {
    const wanted = plan.filter((p) => ['chapel', 'cafe', 'village', 'farm', 'windmill', 'observatory', 'cabins'].includes(p.kind) && terrain.nearest(p.x, p.z).dist < 62);
    const without = wanted.filter((p) => !near(paths, p.d).length).map((p) => `${p.kind} at ${p.d}`);
    expect(without).toEqual([]);
    for (const b of boathouses) expect(near(paths, b.d), `boathouse at ${b.d}`).not.toHaveLength(0);
  });

  it('leave the road at its edge, square to it, and never come back to it', () => {
    for (const { d, side, line } of outer) {
      const road = routeAt(route, d);
      const [a] = line;
      expect(terrain.nearest(a.x, a.z).dist).toBeCloseTo(3.9, 0);
      expect((-a.dx * road.dz + a.dz * road.dx) * side).toBeGreaterThan(0.95);
      for (const p of line) expect(terrain.nearest(p.x, p.z).dist).toBeGreaterThan(3.7);
    }
  });

  it('stay out of the water, off the railway, and off what else stands there', () => {
    for (const { d, line } of paths) {
      const end = line[line.length - 1];
      for (const p of line) {
        expect(terrain.water(p.x, p.z)?.edge ?? Infinity, `${d} m`).toBeGreaterThan(0);
        expect(terrain.rail?.nearest(p.x, p.z)?.dist ?? Infinity, `${d} m`).toBeGreaterThan(8);
        for (const o of plan) if (Math.hypot(o.x - end.x, o.z - end.z) > o.r + 8) expect(Math.hypot(o.x - p.x, o.z - p.z), `${d} m, by the ${o.kind}`).toBeGreaterThan(o.r);
      }
    }
  });

  it('go square through the middle of a farm\'s gate', () => {
    for (const farm of plan.filter((p) => p.kind === 'farm')) {
      const tracks = near(paths, farm.d).filter((p) => p.paving === 'track');
      if (!tracks.length) continue;
      const [c, s] = [Math.cos(farm.rot), Math.sin(farm.rot)];
      const [gx, gz] = [FARM_GATE.x * SCALE.farm, FARM_GATE.z * SCALE.farm];
      const gate = { x: farm.x + gx * c + gz * s, z: farm.z - gx * s + gz * c };
      const by = tracks.flatMap((p) => p.line).reduce((a, b) => (Math.hypot(b.x - gate.x, b.z - gate.z) < Math.hypot(a.x - gate.x, a.z - gate.z) ? b : a));
      expect(Math.hypot(by.x - gate.x, by.z - gate.z), `farm at ${farm.d}`).toBeLessThan(0.3);
      expect(by.dx * s + by.dz * c, `farm at ${farm.d}`).toBeLessThan(-0.99);
    }
  });

  it('are easy to walk', () => {
    for (const { d, line, stepM } of paths)
      for (let i = 8; i < line.length; i++) {
        const rise = terrain.heightAt(line[i].x, line[i].z) - terrain.heightAt(line[i - 8].x, line[i - 8].z);
        expect(Math.abs(rise) / (8 * stepM), `${d} m, ${i * stepM} m along`).toBeLessThan(0.5);
      }
  });

  it('know what is on them', () => {
    const [{ line }] = paths;
    const mid = line[line.length >> 1];
    expect(onPath(paths, mid.x, mid.z)).toBe(true);
    expect(onPath([paths[0]], mid.x - mid.dz * 4, mid.z + mid.dx * 4)).toBe(false);
    expect(onPath([paths[0]], mid.x - mid.dz * 4, mid.z + mid.dx * 4, 2)).toBe(true);
  });
});

it('are dug through the snow where the plows left banks, and nowhere else', () => {
  const { paths } = planned('emberwood');
  expect(paths.filter((p) => p.snow).map((p) => Math.round(p.d / 100))).toEqual(expect.arrayContaining([99]));
  for (const d of [8060, 8180, 8420, 9900, 10_050, 10_450]) expect(near(paths, d).some((p) => p.snow), `at ${d} m`).toBe(true);
  for (const p of paths) if (p.d < 5000 || p.d > 13_000) expect(p.snow, `at ${p.d} m`).toBe(false);
});
