import { ROAD_IDS, worldRoads } from '../game/world/roads';
import { STARTS } from '../game/world/trip';
import { planLandmarks } from './landmarkPlan';
import { inStation } from './rail';
import { gatesFor } from './signs';
import { polesFor } from './station';
import { alongRoad, WorldTerrain } from './worldTerrain';

const { roads } = worldRoads();
const terrain = new WorldTerrain();
const rail = terrain.rail!;
const landmarks = ROAD_IDS.flatMap((id) => planLandmarks(roads[id].route, alongRoad(terrain, id)));
const beside = (s: number, l: number) => {
  const p = rail.at(s);
  return { x: p.x - p.dz * l, z: p.z + p.dx * l };
};

describe.each(rail.stations.map((at) => [at.name, at] as const))('the station of %s', (_name, { s, side, end }) => {
  it('is across the line from the road, away from the landmarks and the viaducts', () => {
    const [front, back] = [beside(s, side * 2), beside(s, side * 14)];
    expect(terrain.nearest(back.x, back.z).dist).toBeGreaterThan(terrain.nearest(front.x, front.z).dist);
    for (const at of [-52, 0, 52]) for (const p of landmarks) {
      const b = beside(s + at, side * 8);
      expect(Math.hypot(b.x - p.x, b.z - p.z), p.kind).toBeGreaterThan(25);
    }
    expect(terrain.viaducts.every(([a, b]) => s + 70 < a || s - 70 > b)).toBe(true);
  });

  it('stands on ground that is close to level', () => {
    for (const at of [-40, 0, 40]) for (const l of [3, 14]) {
      const b = beside(s + at, side * l);
      const up = terrain.heightAt(b.x, b.z) - rail.at(s + at).y;
      expect(up).toBeLessThan(0.6);
      expect(up).toBeGreaterThan(-4);
    }
  });

  it('is kept clear of trees, but the ground in front of it is not its own', () => {
    const [on, front, past] = [beside(s, side * 11), beside(s, side * -11), beside(s - (end || -1) * 90, side * 11)];
    expect(inStation(rail, on.x, on.z, 2)).toBe(true);
    expect(inStation(rail, front.x, front.z, 2)).toBe(false);
    expect(inStation(rail, past.x, past.z, 2)).toBe(false);
  });
});

it('has a start line by the platform halfway, where rides through the hills begin', () => {
  const lines = gatesFor(roads.hills.route).filter((g) => g.kind === 'lap').map((g) => g.d);
  expect(lines).toEqual([STARTS.hills.d]);
  expect(Math.abs(rail.stations[1].d - STARTS.hills.d)).toBeLessThan(60);
});

it('has telegraph poles all along the line, off the road, the viaducts and the platforms', () => {
  const poles = polesFor(rail, terrain.viaducts);
  expect(poles.length).toBeGreaterThan(180);
  for (const { s, l } of poles) {
    const p = beside(s, l);
    expect(terrain.nearest(p.x, p.z).dist, `at ${s} m`).toBeGreaterThan(12);
    expect(terrain.viaducts.some(([a, b]) => s > a && s < b)).toBe(false);
    if (rail.stations.some((at) => Math.abs(s - at.s) < 46)) expect(Math.abs(l)).toBeGreaterThan(15);
    expect(Math.abs(l)).toBeGreaterThan(5);
  }
});
