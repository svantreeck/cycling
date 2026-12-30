import { getRoute, routeAt, ROUTE_IDS } from '../game/routes';
import { avenueRows, avenueSpots, blocked, crowdZones, hidesLandmark, makeRoom, planBalloons, planLandmarks, ROAD_CLEAR_M, ROW_STEP_M, SCENERY } from './landmarkPlan';
import { snowiness } from './looks';
import { outlineOf } from './pondShape';
import { gridHeightAt, Terrain, terrainGrid } from './terrain';
import { GRID_HIGH_M, GRID_LOW_M } from './world';

describe.each(ROUTE_IDS)('%s landmarks', (id) => {
  const route = getRoute(id);
  const terrain = new Terrain(route);
  const plan = planLandmarks(route, terrain);
  // only the whole world has a railway, and so an airfield by its station, a castle with its faire, and a stone circle and a balloon festival (airfield.test.ts, faire.test.ts, henge.test.ts, fiesta.test.ts)
  const listed = SCENERY[id].points.filter((s) => !['airfield', 'faire', 'castle', 'henge', 'fiesta'].includes(s.kind));

  it('finds a place for every landmark the route lists', () => {
    expect(plan.map((p) => p.kind)).toEqual(listed.map((s) => s.kind));
  });

  it('keeps every landmark clear of the road, on every stretch of the loop', () => {
    // a pond is a few circles, with a bank round them
    for (const p of plan) for (const o of p.water?.rounds.map((c) => ({ ...c, r: c.r + p.water!.bank })) ?? [p]) expect(terrain.nearest(o.x, o.z).dist).toBeGreaterThan(o.r + ROAD_CLEAR_M);
  });

  it('keeps a row clear for every poplar of an avenue, and between them', () => {
    const rows = avenueRows(route);
    for (const { d, l } of avenueSpots(route)) for (const at of [d - 1, d, d + 1]) expect(rows.some((o) => o.l === l && Math.abs(o.d - at) <= ROW_STEP_M)).toBe(true);
  });

  it('has a balloon or two, high over the ground and every road you see them from', () => {
    const balloons = planBalloons(route);
    expect(balloons.length).toBeLessThanOrEqual(2);
    for (const b of balloons) {
      expect(b.y - terrain.heightAt(b.x, b.z)).toBeGreaterThan(90);
      for (let d = 0; d < route.lengthM; d += 20) {
        const p = routeAt(route, d);
        const [x, z] = [b.x - p.x, b.z - p.z];
        const away = Math.hypot(x, z);
        const ahead = (x * p.dx + z * p.dz) / away;
        if (ahead > 0.7 && away < 2000) expect(b.y - p.y, `from ${d} m`).toBeGreaterThan(120);
      }
    }
  });

  it('never puts two landmarks on the same ground', () => {
    for (const a of plan) for (const b of plan) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(a.r + b.r);
  });

  it('stands each one near where the route lists it, so they stay spread round the loop', () => {
    listed.forEach((s, i) => expect(Math.abs(plan[i].d - s.d)).toBeLessThanOrEqual(100));
  });

  it('has something new to look at every couple of hundred meters, and plenty of kinds', () => {
    const L = route.lengthM;
    // over two laps, so the gap across the start line counts too
    const sights = [0, L].flatMap((lap) => [...plan.map((p) => [p.d, p.d]), ...(SCENERY[id].sights ?? [])].map(([a, b]) => [a + lap, b + lap])).sort((a, b) => a[0] - b[0]);
    let seen = sights[0][1];
    const gaps = sights.slice(1).map(([a, b]) => {
      const gap = a - seen;
      seen = Math.max(seen, b);
      return gap;
    });
    expect(Math.max(...gaps)).toBeLessThanOrEqual(450);
    expect(new Set(plan.map((p) => p.kind)).size).toBeGreaterThanOrEqual(10);
  });

  it('keeps trees off them', () => {
    for (const p of plan) expect(blocked(plan, p.x, p.z)).toBe(true);
    const road = routeAt(route, 0);
    expect(blocked(plan, road.x, road.z)).toBe(false);
  });

  it('keeps trees from hiding a landmark, but only on its own side and as you come up to it', () => {
    const [first] = plan;
    const side = SCENERY[id].points[0].side;
    expect(hidesLandmark(route, [first], first.d - 40, side * 16)).toBe(true);
    expect(hidesLandmark(route, [first], first.d - 40, -side * 16)).toBe(false);
    expect(hidesLandmark(route, [first], first.d - 200, side * 16)).toBe(false);
    expect(hidesLandmark(route, [first], first.d + 200, side * 16)).toBe(false);
    // well behind it is fine
    expect(hidesLandmark(route, [first], first.d - 40, side * 200)).toBe(false);
  });

  it.each([GRID_HIGH_M, GRID_LOW_M])('stands what is near the road up where you can see it, on ground that holds it (a %i m mesh)', (step) => {
    const ready = new Terrain(route);
    makeRoom(ready, plan);
    const grid = terrainGrid(ready, step);
    for (const p of plan) {
      const road = routeAt(route, p.d);
      if (p.kind === 'pond' || Math.hypot(p.x - road.x, p.z - road.z) > 75) continue;
      expect(road.y - p.y, `${p.kind} at ${p.d} m`).toBeLessThan(2.6);
      if (!p.terrace) continue;
      for (let a = 0; a < 16; a++)
        for (const k of [0, 0.5, 0.8]) {
          const gap = gridHeightAt(grid, p.x + Math.cos((a / 8) * Math.PI) * p.r * k, p.z + Math.sin((a / 8) * Math.PI) * p.r * k) - p.y;
          expect(Math.abs(gap), `${p.kind} at ${p.d} m, ${k} of the way out`).toBeLessThan(1.6);
        }
    }
    // and it goes down from there no steeper than a mountain's own banks
    for (const p of plan.filter((q) => q.terrace))
      for (let a = 0; a < 16; a++)
        for (let out = 0; out < 150; out += 10) {
          const at = (r: number) => ready.heightAt(p.x + Math.cos((a / 8) * Math.PI) * r, p.z + Math.sin((a / 8) * Math.PI) * r);
          expect(Math.abs(at(out + 10) - at(out)), `${p.kind} at ${p.d} m, ${out} m out`).toBeLessThan(11.5);
        }
  });

  it('digs each pond below its water, with a bank that never reaches over the road', () => {
    const dug = new Terrain(route);
    const ponds = plan.filter((p) => p.kind === 'pond');
    makeRoom(dug, plan);
    for (const p of ponds) {
      const { rounds, level } = p.water!;
      const { reach } = outlineOf(rounds, 0);
      expect(dug.heightAt(p.x, p.z)).toBeLessThan(level - 1);
      // the water's edge meets ground at or above it all round
      for (let a = 0; a < 24; a++) {
        const ang = (a / 24) * Math.PI * 2;
        const at = (r: number) => dug.heightAt(p.x + Math.cos(ang) * r, p.z + Math.sin(ang) * r);
        expect(at(reach(ang) + 3)).toBeGreaterThan(level);
      }
    }
    // as drawn, at the coarsest mesh: no triangle lifted by a bank reaches over the road
    const grid = terrainGrid(dug, GRID_LOW_M);
    for (let d = 0; d < route.lengthM; d += 4)
      for (const l of [-3.5, 0, 3.5]) {
        const r = routeAt(route, d);
        expect(gridHeightAt(grid, r.x - r.dz * l, r.z + r.dx * l) - r.y).toBeLessThan(0.03);
      }
  });
});

it('cheers at the start line, the top of each climb and the end of each sprint', () => {
  // the valley: the start line and its three sprint finishes
  expect(crowdZones(getRoute('valley'))).toHaveLength(4);
  const ember = getRoute('emberwood');
  const [climb, sprint] = ember.segments;
  const zones = crowdZones(ember);
  expect(zones).toHaveLength(3);
  expect(zones[1][0]).toBeLessThan(climb.endM);
  expect(zones[1][1]).toBeGreaterThan(climb.endM);
  expect(zones[2][0]).toBeLessThan(sprint.endM);
  expect(zones[2][1]).toBeGreaterThan(sprint.endM);
});

it('keeps the balloons on Emberwood away from the snow, and out of sight from it', () => {
  const route = getRoute('emberwood');
  const snowy = (y: number) => snowiness((y - route.minY) / (route.maxY - route.minY)) > 0;
  const terrain = new Terrain(route);
  for (const b of planBalloons(route)) {
    expect(snowy(terrain.heightAt(b.x, b.z))).toBe(false);
    for (let d = 0; d < route.lengthM; d += 20) {
      const p = routeAt(route, d);
      if (!snowy(p.y)) continue;
      const [x, z] = [b.x - p.x, b.z - p.z];
      const away = Math.hypot(x, z);
      // behind you, or lost in the haze
      expect((x * p.dx + z * p.dz) / away < 0.6 || away > 2400, `from ${d} m`).toBe(true);
    }
  }
});
