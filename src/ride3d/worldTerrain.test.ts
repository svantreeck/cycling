import { describe, expect, it } from 'vitest';
import { routeAt } from '../game/routes';
import { ROAD_IDS, worldRoads } from '../game/world/roads';
import { tripRoute } from '../game/world/trip';
import { edgeOf } from './airfield/land';
import { forks } from './forks';
import { landsOf } from './lands';
import { LOOK } from './looks';
import { nearestAlong } from './pathPlan';
import { pathsFor } from './paths';
import { inStation } from './rail';
import { skyDir, SUN_R } from './sky';
import { finish } from './steps';
import { DIP_FULL_M, gridHeightAt } from './terrain';
import { GRID_LOW_M } from './world';
import { PARTED_M } from './worldTerrain';

const { terrain, along, grid } = finish(landsOf(tripRoute({ start: 'town', switched: [] }), GRID_LOW_M));
const lake = terrain.lake!;

describe("the world's ground", () => {
  it.each(ROAD_IDS)('never pokes up through %s, nor does water lie over it', (id) => {
    const { route } = worldRoads().roads[id];
    for (let d = 0; d < route.lengthM; d += 7) {
      const p = routeAt(route, d);
      for (const l of [-3.4, 0, 3.4]) {
        const [x, z] = [p.x - p.dz * l, p.z + p.dx * l];
        expect(gridHeightAt(grid, x, z), `${d} m`).toBeLessThan(p.y);
        const w = terrain.water(x, z);
        if (w && w.edge < 0) expect(w.level, `${d} m`).toBeLessThan(p.y - 1);
      }
    }
  });

  it('meets the verge of every road as it is drawn: nowhere does that hang over a river bank, nor fall away steeply on an even one', () => {
    for (const { id, route, terrain: own } of along)
      for (let d = 0; d < route.lengthM; d += 5) {
        if (own.bridges.some(([a, b]) => d > a - 15 && d < b + 15)) continue;
        const p = routeAt(route, d);
        for (const s of [-1, 1]) {
          const drawn = (l: number) => gridHeightAt(grid, p.x - p.dz * l * s, p.z + p.dx * l * s);
          const { l, y, between } = own.vergeEnd(d, s);
          const what = `${id} at ${d} m, ${s < 0 ? 'left' : 'right'}`;
          if (between) continue;
          expect(y, what).toBeLessThan(drawn(l) - 0.2);
          // a little steeper inside a hairpin, where there's less room
          if (drawn(5.5) - drawn(14) < 1.5 && p.y - drawn(14) < 2.9) expect((p.y - y) / (l - 3.5), what).toBeLessThan(l < 13.9 ? 0.45 : 0.35);
        }
      }
  });

  it('has the verges of two roads that part meet halfway, with no step between them and no ground coming through', () => {
    for (const { arms } of forks()) {
      const [a, b] = arms.map((arm) => ({ ...arm, id: along.find((o) => o.route === arm.route)!.id, own: along.find((o) => o.route === arm.route)!.terrain }));
      const way = Math.sign(a.nose - a.tip);
      let far = 0;
      // until they're so far apart that each goes down to the ground by itself
      for (; ; far += 2.5) {
        const end = a.own.vergeEnd(a.nose + way * far, a.sgn);
        if (!end.between || end.l > 12) break;
        const p = routeAt(a.route, a.nose + way * far);
        const [x, z] = [p.x - p.dz * end.l * a.sgn, p.z + p.dx * end.l * a.sgn];
        const what = `${a.id} and ${b.id}, ${far} m on`;
        // a town has none
        if (a.own.paved(x, z)) continue;
        const other = nearestAlong(b.route, x, z, b.nose + way * far);
        const its = b.own.vergeEnd(other.d, b.sgn);
        expect(other.l * b.sgn, what).toBeCloseTo(end.l, 1);
        expect(its.l, what).toBeCloseTo(end.l, 1);
        expect(Math.abs(its.y - end.y), what).toBeLessThan(0.02);
        expect(gridHeightAt(grid, x, z), what).toBeLessThan(end.y);
      }
      expect(far).toBeGreaterThan(5);
      // and further on they're well apart
      for (const { route, start, tip, own } of [a, b]) {
        const { x, z } = routeAt(route, start + Math.sign(tip - start) * PARTED_M);
        expect(own.linked(x, z).off, `${a.id} and ${b.id}`).toBeGreaterThan(2 * DIP_FULL_M);
      }
    }
  });

  it('has what grows and stands beside a road on the ground, even where that falls away past the verge', () => {
    for (const { id, route, terrain: own } of along)
      for (let d = 0; d < route.lengthM; d += 5) {
        const p = routeAt(route, d);
        for (const s of [-1, 1]) {
          const end = own.vergeEnd(d, s);
          if (end.between) continue;
          for (let l = end.l + 0.1; l < DIP_FULL_M; l += 1.5)
            expect(own.vergeAt(d, s * l), `${id} at ${d} m, ${(s * l).toFixed(1)} m to the right`).toBe(gridHeightAt(grid, p.x - p.dz * l * s, p.z + p.dx * l * s));
        }
      }
  });

  it('has a verge on both sides where two roads lie on the same line', () => {
    let seen = 0;
    for (const { id, route, terrain: own } of along)
      for (const [from, to] of own.meets)
        for (let d = from; d <= to; d += route.stepM) {
          const { x, z } = routeAt(route, d);
          if (own.linked(x, z).off > 0.01) continue;
          seen++;
          for (const s of [-1, 1]) expect(own.vergeEnd(d, s).l, `${id} at ${d} m, ${s < 0 ? 'left' : 'right'}`).toBeGreaterThan(5);
        }
    expect(seen).toBeGreaterThan(20);
  });

  it('has verges that never fold over themselves inside a tight bend', () => {
    for (const { id, route, terrain: own } of along)
      for (const s of [-1, 1]) {
        const end = (d: number) => {
          const p = routeAt(route, d);
          const { l } = own.vergeEnd(d, s);
          return { x: p.x - p.dz * l * s, z: p.z + p.dx * l * s, dx: p.dx, dz: p.dz };
        };
        let last = end(0);
        for (let d = route.stepM; d < route.lengthM; d += route.stepM) {
          const now = end(d);
          expect((now.x - last.x) * last.dx + (now.z - last.z) * last.dz, `${id} at ${d} m, ${s < 0 ? 'left' : 'right'}`).toBeGreaterThan(0);
          last = now;
        }
      }
  });

  it('has every landmark clear of the stations, the railway and the water', () => {
    const rail = terrain.rail!;
    for (const { plan } of along)
      for (const p of plan) {
        const what = `${p.kind} at ${p.d} m`;
        // one that isn't round, all along its edge
        for (const { x, z, r } of p.outline ? edgeOf(p.outline).map((o) => ({ ...o, r: 0 })) : [p]) {
          expect(inStation(rail, x, z, r), what).toBe(false);
          expect(rail.nearest(x, z)?.dist ?? Infinity, what).toBeGreaterThan(r);
          expect(terrain.water(x, z)?.edge ?? Infinity, what).toBeGreaterThan(0);
        }
      }
  });
});

it('its paths come out clear of the bridges, go through no water, over no rails but on boards, and are easy to walk', () => {
  for (const { id, route, terrain: own, plan } of along)
    for (const { d, line, stepM, over, up } of finish(pathsFor(route, own, plan, []))) {
      const what = `${id} at ${d.toFixed()} m`;
      expect(Math.min(...own.bridges.map(([a, b]) => Math.max(a - d, d - b))), what).toBeGreaterThan(15);
      for (const { x, z } of line) {
        expect(terrain.water(x, z)?.edge ?? Infinity, what).toBeGreaterThan(0);
        if (!over) expect(terrain.rail!.nearest(x, z)?.dist ?? Infinity, what).toBeGreaterThan(8);
      }
      // a bank evens out the rest of them
      if (up) continue;
      const ys = line.map((p) => own.heightAt(p.x, p.z));
      for (let i = 8; i < ys.length; i++) expect(Math.abs(ys[i] - ys[i - 8]) / (8 * stepM), what).toBeLessThan(0.5);
    }
});

describe('its water', () => {
  it("comes down the falls from a lake with higher ground all round, but for where it leaves", () => {
    const { x, z, r, level } = lake.tarn!;
    let low = 0;
    for (let a = 0; a < 36; a++) if (gridHeightAt(grid, x + Math.cos((a / 18) * Math.PI) * r * 1.7, z + Math.sin((a / 18) * Math.PI) * r * 1.7) < level) low++;
    expect(low).toBeLessThan(9);
    for (let up = 0; up < lake.riverM; up += 20) expect(lake.riverHeight(up + 20)).toBeGreaterThanOrEqual(lake.riverHeight(up));
    // which the river leaves without a step
    expect(level).toBeCloseTo(lake.riverHeight(lake.riverM));
    expect(terrain.water(x, z)!.level).toBeCloseTo(level);
  });

  it("runs from the valley into Silvermere, downhill all the way", () => {
    const river = terrain.river!;
    for (let s = 0; s < river.lengthM; s += 50) expect(river.at(s + 50).y).toBeLessThanOrEqual(river.at(s).y + 1e-6);
    const end = river.at(river.lengthM);
    expect(lake.edge(end.x, end.z)).toBeLessThan(0);
    expect(end.y).toBeCloseTo(lake.level, 1);
  });
});

it("its railway is high enough over the road at each bridge, and level enough for a train", () => {
  const rail = terrain.rail!;
  const { route } = worldRoads().roads.hills;
  for (const c of rail.crossings) expect(rail.at(c.s).y - routeAt(route, c.d).y).toBeGreaterThan(5);
  for (let s = 0; s < rail.lengthM - 100; s += 50) expect(Math.abs(rail.at(s + 100).y - rail.at(s).y), `${s} m`).toBeLessThan(3.2);
});

it.each(['day', 'dusk'] as const)('its one sun stands clear of the hills by %s, from every road', (sky) => {
  const { sunAz, sunEl } = LOOK.lake[sky];
  const { x: ux, z: uz } = skyDir(sunAz, 0);
  for (const id of ROAD_IDS) {
    const { route } = worldRoads().roads[id];
    for (let d = 0; d < route.lengthM; d += 200) {
      const p = routeAt(route, d);
      for (let m = 150; ; m += 80) {
        const [x, z] = [p.x + ux * m, p.z + uz * m];
        if (x < terrain.minX || x > terrain.maxX || z < terrain.minZ || z > terrain.maxZ) break;
        const high = (Math.atan2(gridHeightAt(grid, x, z) - p.y - 2, m) * 180) / Math.PI;
        if (high > sunEl - SUN_R) expect.fail(`${id} at ${d} m`);
      }
    }
  }
});
