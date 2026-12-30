import { LAKE_AT } from '../../game/lakeLoop';
import { getRoute, routeAt, ROUTE_IDS } from '../../game/routes';
import { planLandmarks } from '../landmarkPlan';
import { gridHeightAt, Terrain, terrainGrid } from '../terrain';
import { GRID_HIGH_M, GRID_LOW_M } from '../world';
import { FRONT } from './falls';
import { BOARDWALK, FALLS_HALF_M, HARBOR, lakeFor, PROMENADE, QUAY_OUT_M } from './land';

const route = getRoute('lake');
const terrain = new Terrain(route);
const lake = lakeFor(route)!;
const side = (d: number, l: number) => {
  const p = routeAt(route, d);
  return { x: p.x - p.dz * l, z: p.z + p.dx * l, y: p.y };
};
const loop = (step: number) => Array.from({ length: Math.floor(route.lengthM / step) }, (_, i) => i * step);

it('only the lake route goes round one', () => {
  expect(ROUTE_IDS.filter((id) => lakeFor(getRoute(id)))).toEqual(['lake']);
});

it('is on your right all the way round, and never under the road but at the falls', () => {
  for (const d of loop(10)) {
    if (Math.abs(d - LAKE_AT.falls) < 60) continue;
    const p = side(d, 0);
    expect(lake.edge(p.x, p.z), `at ${d} m`).toBeGreaterThan(13);
    expect(lake.level).toBeLessThan(p.y - (lake.town(p.x, p.z) ? 0.8 : 0.7));
  }
  // open water in the middle
  expect(lake.edge(0, 80)).toBeLessThan(-150);
});

it('lies just under the edge of the quay, near enough to look down on to the boats there from a bike', () => {
  const eye = 2.3;
  for (const d of [route.lengthM - 300, route.lengthM - 60, 500, 800]) {
    const p = side(d, 0);
    let l = 0;
    while (lake.edge(side(d, l).x, side(d, l).z) > 0) l += 0.25;
    expect(l).toBeCloseTo(QUAY_OUT_M, 0);
    // where the water comes into view behind it
    expect((l * (eye + p.y - lake.level)) / eye - l).toBeLessThan(10);
  }
});

it('has dry land beside the road where that comes down into the town', () => {
  for (const [a, b] of [[LAKE_AT.town.from - 330, LAKE_AT.town.from], [LAKE_AT.town.to, LAKE_AT.town.to + 330]])
    for (let d = a; d <= b; d += 5)
      for (const l of [-20, -14, -8, 8, 14, 20]) {
        const p = side(d, l);
        if (lake.edge(p.x, p.z) < 3) continue;
        expect(terrain.heightAt(p.x, p.z) - lake.level, `at ${d} m, ${l}`).toBeGreaterThan(0.5);
        expect(terrain.heightAt(p.x, p.z) - p.y, `at ${d} m, ${l}`).toBeLessThan(-0.2);
      }
});

it('is close enough to see: within 100 m of the road nearly everywhere but on the climb', () => {
  const far = loop(20).filter((d) => {
    const p = side(d, 0);
    return lake.edge(p.x, p.z) > 100;
  });
  expect((far.length * 20) / route.lengthM).toBeLessThan(0.16);
});

it('has a river over the falls, a long way down, under the bridge', () => {
  const p = side(LAKE_AT.falls, 0);
  expect(p.y - lake.riverY).toBeGreaterThan(3);
  expect(lake.riverY - lake.level).toBeGreaterThan(50);
  expect(lake.water(p.x, p.z)).toMatchObject({ level: lake.riverY });
  const [[a, b]] = terrain.bridges;
  expect(a).toBeLessThan(LAKE_AT.falls - FALLS_HALF_M);
  expect(b).toBeGreaterThan(LAKE_AT.falls + FALLS_HALF_M);
});

it.each([GRID_HIGH_M, GRID_LOW_M])('as drawn (a %i m mesh), the ground stays under the water, and above it on the shore', (step) => {
  const grid = terrainGrid(terrain, step);
  const { shoreline } = lake;
  shoreline.forEach(([x, z], i) => {
    const [[ax, az], [bx, bz]] = [shoreline[(i + shoreline.length - 1) % shoreline.length], shoreline[(i + 1) % shoreline.length]];
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const out = (m: number) => {
      const [px, pz] = [x + ((bz - az) / len) * m, z - ((bx - ax) / len) * m];
      return { edge: lake.edge(px, pz), up: gridHeightAt(grid, px, pz) - lake.level, falls: lake.atFalls(px, pz) };
    };
    for (const m of [-12, 12]) {
      const p = out(m);
      if (p.edge < -10) expect(p.up, `bed at ${x}, ${z}`).toBeLessThan(0);
      // the falls come down there
      else if (p.edge > 10 && Math.abs(p.falls.along) > 40) expect(p.up, `shore at ${x}, ${z}`).toBeGreaterThan(0);
    }
  });
});

it.each([GRID_HIGH_M, GRID_LOW_M])('as drawn (a %i m mesh), the harbor is deep right up to the walls of its quay', (step) => {
  const grid = terrainGrid(terrain, step);
  const deep = (x: number, z: number) => lake.level - gridHeightAt(grid, x, z);
  for (let out = 0; out < 15; out++) {
    for (let x = HARBOR.x0 + 16; x <= PROMENADE.x0 - out; x += 3) expect(deep(x, HARBOR.z1 + out), `${out} m out at x ${x}`).toBeGreaterThan(2);
    for (let z = HARBOR.z1 + out; z <= PROMENADE.z1 - 16; z += 3) expect(deep(PROMENADE.x0 - out, z), `${out} m out at z ${z}`).toBeGreaterThan(2);
  }
});

it.each([GRID_HIGH_M, GRID_LOW_M])('as drawn (a %i m mesh), no rock sticks out through the falls or the river above them', (step) => {
  const grid = terrainGrid(terrain, step);
  const p = side(LAKE_AT.falls, 0);
  const { dx, dz } = routeAt(route, LAKE_AT.falls);
  const drop = lake.riverY - lake.level;
  for (let along = 4 - FALLS_HALF_M; along <= FALLS_HALF_M - 4; along += 1) {
    const up = (out: number) => gridHeightAt(grid, p.x + dx * along - dz * out, p.z + dz * along + dx * out) - lake.riverY;
    for (let out = -30; out < FRONT[0][0]; out += 1) expect(up(out), `${along} m along, ${out} m out`).toBeLessThan(0);
    for (const [out, down] of FRONT) expect(up(out), `${along} m along, ${out} m out`).toBeLessThan(-down * drop + 0.01);
  }
});

it('has a beach of sand sloping gently to the water, level with the road', () => {
  for (let along = -180; along <= 180; along += 20) {
    const at = (out: number) => side(LAKE_AT.beach + along, out);
    for (const out of [12, 30, 50]) expect(lake.isSand(at(out).x, at(out).z)).toBe(true);
    const [top, edge] = [at(14), at(61)];
    const drop = terrain.heightAt(top.x, top.z) - terrain.heightAt(edge.x, edge.z);
    expect(drop).toBeGreaterThan(0);
    expect(drop).toBeLessThan(5);
    // never up again on the way, which would hide the sand behind it
    for (let out = 14; out < 60; out += 2) expect(terrain.heightAt(at(out + 2).x, at(out + 2).z), `${along} m along, ${out} m out`).toBeLessThan(terrain.heightAt(at(out).x, at(out).z));
  }
  expect(lake.isSand(side(LAKE_AT.beach + 300, 20).x, side(LAKE_AT.beach + 300, 20).z)).toBe(false);
});

it('has the edge of the sand run on from one corner of the ground to the next, not to and fro between them', () => {
  const inside = (along: number, out: number) => {
    const { x, z } = side(LAKE_AT.beach + along, out);
    return lake.sand(x, z);
  };
  for (const end of [-1, 1]) {
    const edges = Array.from({ length: 13 }, (_, i) => {
      let along = 180;
      while (inside(end * along, 12 + i * 4) > 0) along += 0.5;
      // all of it on the finer ground, which alone has sand, and clear of the trees
      expect(along).toBeGreaterThan(205);
      expect(along).toBeLessThan(256);
      return along;
    });
    for (let i = 1; i < edges.length; i++) expect(Math.abs(edges[i] - edges[i - 1]), `${end}: ${edges}`).toBeLessThan(10);
  }
});

it('has nothing but sand from the boardwalk on, where the roadside grass stops at it', () => {
  let beside = 0;
  for (let along = -260; along <= 260; along += 5) {
    const by = (l: number) => lake.byBoardwalk(side(LAKE_AT.beach + along, l).x, side(LAKE_AT.beach + along, l).z);
    expect(by(-3.5)).toBe(false);
    if (!by(3.5)) continue;
    beside++;
    expect(Math.abs(along)).toBeLessThan(BOARDWALK.half);
    for (const out of [BOARDWALK.to, 14]) {
      const p = side(LAKE_AT.beach + along, out);
      expect(lake.isSand(p.x, p.z), `${along} m along, ${out} m out`).toBe(true);
    }
  }
  expect(beside).toBeGreaterThan(80);
});

it('has crowds stand on the boards or the paving beside the road, where there are any', () => {
  const at = (d: number, l: number) => lake.crowdAt(side(d, l).x, side(d, l).z);
  for (const l of [-5, 5]) {
    const { from, to } = at(LAKE_AT.beach + 40, l)!;
    // clear of the curb and the beam along the boards, and of those who walk there
    expect(from).toBeGreaterThan(BOARDWALK.from + 0.5);
    expect(to).toBeLessThan(8.6);
    expect(at(LAKE_AT.beach + 300, l)).toBeNull();
    expect(at(5640, l)).toBeNull();
    expect(at(11_580, l)!.down).toBeLessThan(0.1);
  }
});

it('has level ground for the town, just under its paving', () => {
  for (let d = 11_300; d < route.lengthM + 900; d += 20)
    for (const l of [-14, -8]) {
      const p = side(d, l);
      const down = p.y - terrain.heightAt(p.x, p.z);
      expect(down, `at ${d} m`).toBeGreaterThan(0.1);
      expect(down, `at ${d} m`).toBeLessThan(0.6);
    }
});

it('has no landmark in the water, the town or the resort', () => {
  for (const p of planLandmarks(route, terrain)) {
    expect(lake.edge(p.x, p.z)).toBeGreaterThan(p.r);
    expect(lake.town(p.x, p.z)).toBeGreaterThan(p.r);
    expect(lake.isResort(p.x, p.z)).toBe(false);
  }
});

it('keeps trees and grass off the sand and the streets, and the zigzag open', () => {
  const at = (d: number, l: number) => [side(d, l).x, side(d, l).z] as const;
  expect(lake.noGrass(...at(LAKE_AT.beach, 30))).toBe(true);
  expect(lake.noGrass(...at(route.lengthM - 100, -12))).toBe(true);
  expect(lake.noTrees(...at(LAKE_AT.foot + 300, 8), 0.99)).toBe(true);
  expect(lake.noGrass(...at(3000, 10))).toBe(false);
  expect(lake.noTrees(...at(3000, -20), 0)).toBe(false);
});
