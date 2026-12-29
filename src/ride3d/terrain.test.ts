import { getRoute, routeAt, ROUTE_IDS } from '../game/routes';
import { DIP_FULL_M, gridHeightAt, ROAD_DIP_M, Terrain, terrainGrid, VERGE_UP_M } from './terrain';
import { GRID_HIGH_M, GRID_LOW_M } from './world';

describe.each(ROUTE_IDS)('%s terrain', (id) => {
  const route = getRoute(id);
  const terrain = new Terrain(route);
  const side = (d: number, l: number) => {
    const p = routeAt(route, d);
    return { x: p.x - p.dz * l, z: p.z + p.dx * l, y: p.y };
  };

  it('never rises through the road, anywhere on the loop', () => {
    let worst = -Infinity;
    for (let d = 0; d < route.lengthM; d += 2.5) {
      for (const l of [-3.5, -2, 0, 2, 3.5]) {
        const s = side(d, l);
        worst = Math.max(worst, terrain.heightAt(s.x, s.z) - s.y);
      }
    }
    // the road surface is drawn 5 cm above the route line
    expect(worst).toBeLessThan(0.04);
  });

  it('sits a little below the road beside it, where the verge slopes down to meet it', () => {
    for (let d = 0; d < route.lengthM; d += 25) {
      for (const l of [-DIP_FULL_M, DIP_FULL_M]) {
        const s = side(d, l);
        // the ground falls away to the river by its bridges, and below the falls
        if (terrain.river && terrain.river.bridgeDist(s.x, s.z) < 75) continue;
        if (terrain.bridges.some(([a, b]) => d > a - 20 && d < b + 20)) continue;
        // and in a zigzag, the next leg is higher or lower
        if (terrain.isZigzag(s.x, s.z)) continue;
        const gap = terrain.heightAt(s.x, s.z) - s.y;
        expect(gap).toBeGreaterThan(-ROAD_DIP_M - 0.6);
        expect(gap).toBeLessThan(0);
      }
    }
  });

  it('knows how high the verge is, from the edge of the road down to the ground', () => {
    const ground = ({ x, z }: { x: number; z: number }) => terrain.heightAt(x, z);
    for (let d = 0; d < route.lengthM; d += 250) {
      for (const s of [-1, 1]) {
        const end = terrain.vergeEnd(d, s);
        const [edge, middle, foot] = [3.5, (3.5 + end.l) / 2, end.l].map((l) => ({ ...side(d, s * l), is: terrain.vergeAt(d, s * l) }));
        expect(edge.is).toBeCloseTo(edge.y + VERGE_UP_M);
        expect(middle.is).toBeCloseTo(Math.max((edge.is + end.y) / 2, ground(middle)));
        // it goes in under the ground there
        expect(end.y).toBeLessThan(ground(foot) - 0.2);
        expect(foot.is).toBeCloseTo(ground(foot));
      }
    }
  });

  it.each([GRID_HIGH_M, GRID_LOW_M])('as drawn (a %i m mesh), no triangle crosses above the road', (step) => {
    const grid = terrainGrid(terrain, step);
    let worst = -Infinity;
    let at = 0;
    for (let d = 0; d < route.lengthM; d += 2) {
      for (const l of [-3.5, -1.75, 0, 1.75, 3.5]) {
        const s = side(d, l);
        const above = gridHeightAt(grid, s.x, s.z) - s.y;
        if (above > worst) {
          worst = above;
          at = d;
        }
      }
    }
    // the road surface is drawn 5 cm above the route line
    expect(worst, `worst at ${at} m`).toBeLessThan(0.03);
  });

  it('has no cliffs near the road (no sudden steps in the ground)', () => {
    let steepest = 0;
    for (let d = 0; d < route.lengthM; d += 40) {
      for (let l = -300; l < 300; l += 10) {
        const a = side(d, l);
        const b = side(d, l + 10);
        // the walls of a tunnel's mouth are meant to be steep
        const line = terrain.rail?.nearest(a.x, a.z);
        if (line && Math.max(terrain.rail!.mouths[0] - line.s, line.s - terrain.rail!.mouths[1]) > -60) continue;
        // so are the cliffs by the falls, and the walls between the legs of a zigzag
        if (terrain.lake?.isCliff(a.x, a.z) || terrain.isZigzag(a.x, a.z) || terrain.ember?.isGorge(a.x, a.z, 10)) continue;
        steepest = Math.max(steepest, Math.abs(terrain.heightAt(b.x, b.z) - terrain.heightAt(a.x, a.z)));
      }
    }
    // 10 m apart: hillsides rise to ~38°; a hand-over between the near and far ground once made 9 m terraces
    // and Emberpeak drops away to the valley more steeply than that
    expect(steepest).toBeLessThan(terrain.ember ? 10.5 : 7.8);
  });

  it('lines up across the start line: the end of a lap meets the start of the next', () => {
    for (const l of [-120, -30, -6, 0, 6, 30, 120]) {
      const end = side(route.lengthM - 0.5, l);
      const start = side(0.5, l);
      expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeLessThan(1.5);
      expect(Math.abs(terrain.heightAt(end.x, end.z) - terrain.heightAt(start.x, start.z))).toBeLessThan(0.5);
    }
    // heading and gradient carry straight on through the seam
    const a = routeAt(route, route.lengthM - 1);
    const b = routeAt(route, route.lengthM + 1);
    expect(a.dx * b.dx + a.dz * b.dz).toBeGreaterThan(0.999);
    expect(Math.abs(a.grade - b.grade)).toBeLessThan(0.3);
    expect(Math.abs(a.y - b.y)).toBeLessThan(0.2);
  });
});

it('is as high as it was made last, also where that was asked before', () => {
  const route = getRoute(ROUTE_IDS[0]);
  const terrain = new Terrain(route);
  const p = routeAt(route, 400);
  const [x, z] = [p.x - p.dz * 60, p.z + p.dx * 60];
  const was = terrain.heightAt(x, z);
  expect(terrain.heightAt(x, z)).toBe(was);
  terrain.addTerrace({ x, z, r: 20, y: p.y + 40 });
  const now = terrain.heightAt(x, z);
  expect(now).toBeGreaterThan(was + 5);
  terrain.addBasin({ x, z, r: 15, level: p.y - 10, bank: 6 });
  expect(terrain.heightAt(x, z)).toBeLessThan(p.y - 10);
});
