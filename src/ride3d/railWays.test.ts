import { worldRoads } from '../game/world/roads';
import { planLandmarks } from './landmarkPlan';
import { doorOf } from './landmarks';
import { nearestAlong, type DoorPath } from './pathPlan';
import { layOn, pathsFor } from './paths';
import { inStation, PLATFORM } from './rail';
import { BOARDS_M } from './railWays';
import { gatesFor } from './signs';
import { polesFor, signalsFor } from './station';
import { finish } from './steps';
import { alongRoad, WorldTerrain } from './worldTerrain';

const world = new WorldTerrain();
const { route } = worldRoads().roads.hills;
const terrain = alongRoad(world, 'hills');
const rail = terrain.rail!;
const plan = planLandmarks(route, terrain);
const paths = finish(pathsFor(route, terrain, plan, []));
const over = paths.filter((p) => p.over);
const long = ({ line, stepM }: DoorPath) => (line.length - 1) * stepM;
const last = ({ line }: DoorPath) => line[line.length - 1];
/** how far right of the line a spot is */
const offLine = (x: number, z: number) => {
  const p = rail.at(rail.nearest(x, z)!.s);
  return (z - p.z) * p.dx - (x - p.x) * p.dz;
};
const lying = (path: DoorPath) => layOn(path, (x, z) => terrain.heightAt(x, z))(1);

describe.each(rail.stations.map((at) => [at.name, at] as const))('the way to the station of %s', (_name, o) => {
  const by = paths.filter((p) => p.up && Math.abs(p.d - (o.d + o.way - o.s)) < 3);
  const [path] = by;

  it('begins at the edge of the road, away from what stands over that', () => {
    expect(by).toHaveLength(1);
    expect(terrain.nearest(path.line[0].x, path.line[0].z).dist).toBeCloseTo(3.9, 1);
    for (const { route: r } of Object.values(worldRoads().roads))
      for (const g of gatesFor(r)) {
        const near = nearestAlong(r, path.line[0].x, path.line[0].z, g.d);
        if (Math.abs(near.l) < 5) expect(Math.abs(near.d - g.d)).toBeGreaterThan(7);
      }
  });

  it('goes up to the platform, or level to the rails by the end of it', () => {
    const at = lying(path)(long(path));
    const { x, z } = last(path);
    if (o.end) {
      expect(at.y - rail.at(o.s).y).toBeCloseTo(PLATFORM.top, 0);
      expect(Math.abs(offLine(x, z))).toBeLessThan(PLATFORM.back);
      expect(Math.abs(offLine(x, z))).toBeGreaterThan(PLATFORM.edge + 6);
      expect(Math.abs(rail.nearest(x, z)!.s - o.s)).toBeCloseTo(PLATFORM.half, 0);
    } else {
      expect(Math.abs(at.y - rail.at(o.way).y)).toBeLessThan(0.15);
      expect(Math.abs(offLine(x, z))).toBeCloseTo(BOARDS_M, 1);
      expect(Math.abs(o.way - o.s)).toBeGreaterThan(PLATFORM.half + 8);
    }
  });

  it('is kept free of what grows by other roads', () => {
    for (const { x, z } of path.line) expect(inStation(rail, x, z, 1.5), `${x} ${z}`).toBe(true);
  });
});

it('nothing behind the line is out of reach: the grain elevator and the chapel there have a way over it', () => {
  const doors = plan.flatMap((p) => doorOf(p) ?? []);
  const behind = doors.filter((door) => {
    const { d, l } = nearestAlong(route, door.x, door.z, plan.find((p) => Math.hypot(p.x - door.x, p.z - door.z) < p.r + 1)!.d);
    return l * offLine(door.x, door.z) > 0 && l * rail.sideAt(d) > 0;
  });
  expect(behind.length).toBeGreaterThan(1);
  for (const door of behind) expect(over.filter((p) => Math.hypot(last(p).x - door.x, last(p).z - door.z) < 0.5)).toHaveLength(1);
});

it('they go square over the rails, as high as those, clear of the posts beside the line and of its bridges', () => {
  const posts = [...polesFor(rail, terrain.viaducts), ...signalsFor(rail)];
  for (const path of over) {
    const { s, at } = path.over!;
    const what = `${path.d.toFixed()} m`;
    const track = rail.at(s);
    const by = path.line[Math.min(path.line.length - 1, Math.round(at / path.stepM))];
    expect(Math.abs(by.dx * track.dx + by.dz * track.dz), what).toBeLessThan(0.05);
    expect(Math.hypot(by.x - track.x, by.z - track.z), what).toBeLessThan(BOARDS_M + 0.4);
    const lies = lying(path);
    for (const end of [at - BOARDS_M, at + BOARDS_M]) if (end < long(path) + 0.1) expect(Math.abs(lies(end).y - track.y), what).toBeLessThan(0.15);
    for (const o of posts) expect(Math.abs(o.s - s), what).toBeGreaterThan(3);
    expect(terrain.viaducts.every(([a, b]) => s < a || s > b), what).toBe(true);
  }
});

it('they are easy to walk, up their banks too', () => {
  for (const path of paths.filter((p) => p.up)) {
    const at = lying(path);
    for (let s = 1; s + 4 < long(path); s += 1) expect(Math.abs(at(s + 4).y - at(s).y) / 4, `${path.d.toFixed()} m, ${s} m on`).toBeLessThan(0.2);
  }
});
