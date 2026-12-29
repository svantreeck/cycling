import { getRoute, routeAt, type SoloId } from '../game/routes';
import { tripRoute } from '../game/world/trip';
import type { SiteId } from './jade/land';
import { planBoathouses } from './lake/boathouses';
import { makeRoom, planLandmarks } from './landmarkPlan';
import { FARM_GATE, SCALE } from './landmarks';
import { landsOf } from './lands';
import { onPath, type DoorPath } from './pathPlan';
import { layOn, pathsFor } from './paths';
import { finish } from './steps';
import { Terrain } from './terrain';
import { GRID_LOW_M } from './world';

const planned = (id: SoloId | 'jade') => {
  if (id === 'jade') {
    // it's only there in the world
    const { route, terrain, plan } = finish(landsOf(tripRoute({ start: 'jade', switched: [] }), GRID_LOW_M)).along.find((a) => a.id === id)!;
    return { route, terrain, plan, boathouses: [], paths: finish(pathsFor(route, terrain, plan, [])) };
  }
  const route = getRoute(id);
  const terrain = new Terrain(route);
  const plan = planLandmarks(route, terrain);
  makeRoom(terrain, plan);
  const boathouses = planBoathouses(route, terrain, plan);
  return { route, terrain, plan, boathouses, paths: finish(pathsFor(route, terrain, plan, boathouses)) };
};
const near = (paths: DoorPath[], d: number) => paths.filter((p) => !p.inner && Math.abs(p.d - d) < 60);

describe.each(['valley', 'rolling', 'emberwood', 'lake', 'jade'] as const)('%s paths', (id) => {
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

  it('lie on the ground, leaning with it, and begin under the gravel of the road', () => {
    const over = (x: number, z: number) => terrain.heightAt(x, z);
    const half = 1;
    for (const path of paths.filter((p) => p.paving !== 'track')) {
      const at = layOn(path, over)(half);
      const long = (path.line.length - 1) * path.stepM;
      const [starts, stops] = path.open ?? [!path.inner, false];
      if (starts) expect(at(0).y - over(at(0).x, at(0).z), `${path.d} m`).toBeLessThan(-0.05);
      // at every spot of its line, where it isn't still coming up out of the ground
      for (let s = starts ? 1 : 0; s <= long - (stops ? 1 : 0); s += path.stepM * 2) {
        const p = at(s);
        for (const l of [-half, 0, half]) {
          const up = p.y + l * p.tilt - over(p.x - p.dz * l, p.z + p.dx * l);
          expect(up, `${path.d} m, ${s} m on`).toBeGreaterThan(-0.05);
          expect(up, `${path.d} m, ${s} m on`).toBeLessThan(0.3);
        }
      }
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
      const tracks = paths.filter((p) => p.paving === 'track' && Math.hypot(p.line[p.line.length - 1].x - farm.x, p.line[p.line.length - 1].z - farm.z) < farm.r);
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

  it('go on to all the homes of a village, but for one far down in the valley', () => {
    for (const village of plan.filter((p) => p.kind === 'village' && terrain.nearest(p.x, p.z).dist < 200)) {
      const inside = paths.filter(({ inner, round, line }) => inner && !round && Math.hypot(line[line.length - 1].x - village.x, line[line.length - 1].z - village.z) < village.r);
      for (const [paving, homes] of [['lane', 4], ['steps', 2]] as const) expect(inside.filter((path) => path.paving === paving), `${village.d} m`).toHaveLength(homes);
      expect(paths.filter(({ round }) => round && Math.hypot(round.x - village.x, round.z - village.z) < village.r), `${village.d} m`).toHaveLength(1);
    }
  });

  it('know what is on them', () => {
    const [{ line }] = paths;
    const mid = line[line.length >> 1];
    expect(onPath(paths, mid.x, mid.z)).toBe(true);
    expect(onPath([paths[0]], mid.x - mid.dz * 4, mid.z + mid.dx * 4)).toBe(false);
    expect(onPath([paths[0]], mid.x - mid.dz * 4, mid.z + mid.dx * 4, 2)).toBe(true);
    // the same as if every spot of theirs were looked at
    for (const path of paths) {
      for (let i = 1; i < path.line.length; i++) expect(Math.hypot(path.line[i].x - path.line[i - 1].x, path.line[i].z - path.line[i - 1].z)).toBeLessThan(0.65);
      const spots = Array.from({ length: 40 }, (_, i) => ({ x: path.line[0].x + ((i * 37) % 101) - 50, z: path.line[0].z + ((i * 53) % 97) - 48 }));
      for (const { x, z } of spots) {
        const near = path.line.some((p) => Math.hypot(p.x - x, p.z - z) < Math.max(2.2, (path.half ?? 0) + 0.7)) || (!!path.round && Math.hypot(x - path.round.x, z - path.round.z) < path.round.r + 0.4);
        expect(onPath([path], x, z)).toBe(near);
      }
    }
  });
});

it('lead to all there is to see in Jadewater but the street and the palace, which are paved up to the road', () => {
  const { terrain, paths } = planned('jade');
  const { sites } = terrain.jade!;
  const outer = paths.filter((p) => !p.inner);
  for (const id of (Object.keys(sites) as SiteId[]).filter((id) => id !== 'street' && id !== 'palace')) {
    const ends = outer.map(({ line }) => line[line.length - 1]).filter((p) => terrain.jade!.off(id, p.x, p.z) < 8);
    expect(ends, id).toHaveLength(1);
  }
  // and what runs along a fence, or on round a corner, begins or goes on from the end of one
  for (const { line } of paths.filter((p) => p.inner)) {
    const gaps = outer.map((o) => Math.min(...line.map((p) => Math.hypot(p.x - o.line[o.line.length - 1].x, p.z - o.line[o.line.length - 1].z))));
    expect(Math.min(...gaps)).toBeLessThan(1.6);
  }
});

it('are dug through the snow where the plows left banks, and nowhere else', () => {
  const { paths } = planned('emberwood');
  expect(paths.filter((p) => p.snow).map((p) => Math.round(p.d / 100))).toEqual(expect.arrayContaining([99]));
  for (const d of [8060, 8180, 8420, 9900, 10_050, 10_450]) expect(near(paths, d).some((p) => p.snow), `at ${d} m`).toBe(true);
  for (const p of paths) if (p.d < 5000 || p.d > 13_000) expect(p.snow, `at ${p.d} m`).toBe(false);
});
