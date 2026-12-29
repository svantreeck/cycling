import { routeAt } from '../../game/routes';
import { ROAD_IDS, worldRoads } from '../../game/world/roads';
import { WorldTerrain } from '../../ride3d/worldTerrain';
import { circleRound, drawnAt, mapLines, mapRail, type Spot } from './mapLines';

const GAP = 160;
const { roads } = worldRoads();
const terrain = new WorldTerrain();
const lines = mapLines(GAP);
const off = (p: Spot) => terrain.nearest(p.x, p.z).dist;

it('the railway is drawn clear of the road but where it crosses that, on the side it runs on', () => {
  const rail = mapRail();
  const { route } = roads.hills;
  for (let s = 0; s <= rail.lengthM; s += 100) {
    const d = rail.dAt(s);
    const [p, road] = [drawnAt(rail, s, GAP), routeAt(route, d)];
    const right = (p.z - road.z) * road.dx - (p.x - road.x) * road.dz;
    if (rail.crossings.some((c) => Math.abs(c.d - d) < 320)) continue;
    expect(right * rail.sideAt(d), `${s} m`).toBeGreaterThan(GAP * 0.95);
  }
  // so that it's over the road at its bridges
  for (const c of rail.crossings) expect(off(drawnAt(rail, c.s, GAP))).toBeLessThan(GAP * 0.3);
  for (const station of lines.stations) expect(off(station)).toBeGreaterThan(GAP * 0.6);
});

it('the rivers run from the lakes they come from into Silvermere', () => {
  const [valley, falls] = lines.rivers;
  const [silvermere, spring, tarn] = lines.lakes;
  const apart = (p: Spot, shore: Spot[]) => Math.min(...shore.map((o) => Math.hypot(o.x - p.x, o.z - p.z)));
  expect(apart(valley[0], spring)).toBeLessThan(GAP);
  expect(apart(valley[valley.length - 1], silvermere)).toBeLessThan(GAP);
  expect(apart(falls[0], silvermere)).toBeLessThan(60);
  expect(apart(falls[falls.length - 1], tarn)).toBeLessThan(60);
  // but for the bridges it keeps beside the road
  expect(valley.filter((p) => off(p) > GAP * 0.9).length / valley.length).toBeGreaterThan(0.6);
});

it('has a circle round all the roads that is no bigger than it must be', () => {
  const pts = ROAD_IDS.flatMap((id) => Array.from({ length: Math.ceil(roads[id].route.lengthM / 40) }, (_, i) => routeAt(roads[id].route, i * 40))).map((p) => [p.x, p.z] as const);
  const { x, y, r } = circleRound(pts);
  const away = pts.map((p) => Math.hypot(p[0] - x, p[1] - y));
  expect(Math.max(...away)).toBeCloseTo(r, 6);
  // no other middle does better by more than a hair
  for (let a = 0; a < 12; a++) {
    const [ox, oy] = [x + Math.cos(a / 2) * 60, y + Math.sin(a / 2) * 60];
    expect(Math.max(...pts.map((p) => Math.hypot(p[0] - ox, p[1] - oy)))).toBeGreaterThan(r * 0.995);
  }
});
