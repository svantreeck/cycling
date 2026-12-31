import { getRoute, routeAt } from '../game/routes';
import { worldRoads } from '../game/world/roads';
import { tripRoute } from '../game/world/trip';
import { landsOf } from './lands';
import { BRIDGE_M, railFor, RAIL_OFF_M, STATION_OFF_M } from './rail';
import { finish } from './steps';
import { gridHeightAt } from './terrain';
import { GRID_HIGH_M, GRID_LOW_M } from './world';
import { WorldTerrain } from './worldTerrain';

const { route } = worldRoads().roads.hills;
const rail = railFor(route)!;
const terrain = new WorldTerrain();
const along = (step: number) => Array.from({ length: Math.floor(rail.lengthM / step) }, (_, i) => i * step);
const onViaduct = (s: number, margin = 0) => terrain.viaducts.some(([a, b]) => s > a - margin && s < b + margin);

it("only the world's road through Hollowbrook has a railway", () => {
  expect(railFor(getRoute('rolling'))).toBeNull();
  expect(railFor(worldRoads().roads.valley.route)).toBeNull();
});

it('crosses high over the road three times, comes close to it at the stations, and keeps well away the rest of the way', () => {
  expect(rail.crossings).toHaveLength(3);
  for (const c of rail.crossings) {
    const [p, r] = [rail.at(c.s), routeAt(route, c.d)];
    expect(Math.hypot(p.x - r.x, p.z - r.z)).toBeLessThan(1);
    expect(p.y - r.y).toBeCloseTo(BRIDGE_M, 0);
  }
  const off = (s: number) => {
    const p = rail.at(s);
    return terrain.nearest(p.x, p.z).dist;
  };
  for (const at of rail.stations) expect(off(at.s), at.name).toBeCloseTo(STATION_OFF_M, 0);
  for (const s of along(10)) {
    if (rail.crossings.some((c) => Math.abs(c.s - s) < 160)) continue;
    expect(off(s), `at ${s} m`).toBeGreaterThan(rail.stations.some((at) => Math.abs(at.s - s) < 620) ? STATION_OFF_M - 1 : RAIL_OFF_M - 3);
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

it('is level beside every platform', () => {
  for (const { s } of rail.stations) for (let m = -36; m <= 36; m += 12) expect(rail.at(s + m).y).toBeCloseTo(rail.at(s).y, 1);
});

describe.each([GRID_HIGH_M, GRID_LOW_M])('as drawn (a %i m mesh), with all that stands beside it', (step) => {
  const { grid, along: roads } = finish(landsOf(tripRoute({ start: 'town', switched: [] }), step));

  it('has the ground under its track all the way, and not far under', () => {
    for (const s of along(4)) {
      const p = rail.at(s);
      for (const l of [-3, 0, 3]) {
        const above = p.y - gridHeightAt(grid, p.x - p.dz * l, p.z + p.dx * l);
        expect(above, `at ${s} m`).toBeGreaterThan(0.6);
        if (!onViaduct(s, 30)) expect(above, `at ${s} m`).toBeLessThan(4);
      }
    }
  });

  it('leaves the ground of a landmark next to it level', () => {
    const near = roads.flatMap((a) => a.plan).filter((o) => o.terrace && (rail.nearest(o.x, o.z)?.dist ?? Infinity) < o.r + 30);
    expect(near.length).toBeGreaterThan(2);
    for (const o of near)
      for (let a = 0; a < 16; a++) {
        const [x, z] = [o.x + Math.cos((a / 8) * Math.PI) * o.r * 0.7, o.z + Math.sin((a / 8) * Math.PI) * o.r * 0.7];
        expect(Math.abs(gridHeightAt(grid, x, z) - o.y), `${o.kind} at ${o.d} m`).toBeLessThan(1);
      }
  });
});
