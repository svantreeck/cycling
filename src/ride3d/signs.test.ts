import { getRoute, routeAt, ROUTE_IDS } from '../game/routes';
import { ROAD_IDS, VALLEY_LINE_M, worldRoads } from '../game/world/roads';
import { junctionSigns } from './junctions';
import { gatesFor, stonesOn } from './signs';

describe.each(ROUTE_IDS)('%s', (id) => {
  const route = getRoute(id);
  const gates = gatesFor(route);

  it('has a gate at the start line and at both ends of every climb and sprint', () => {
    expect(gates.map((g) => g.d).sort((a, b) => a - b)).toEqual([0, ...route.segments.flatMap((s) => [s.startM, s.endM])].sort((a, b) => a - b));
    expect(gates.filter((g) => g.kind === 'lap').map((g) => g.d)).toEqual([0]);
  });

  it('says what each climb or sprint is called at both ends', () => {
    for (const s of route.segments)
      for (const d of [s.startM, s.endM]) {
        const g = gates.find((x) => x.d === d)!;
        expect(`${g.title} ${g.sub}`).toContain(s.name);
      }
  });
});

it("has the valley's start line where its laps begin, and no stone in the way of a gate", () => {
  const { route } = worldRoads().roads.valley;
  expect(gatesFor(route).filter((g) => g.kind === 'lap').map((g) => g.d)).toEqual([VALLEY_LINE_M]);
  for (const id of ROAD_IDS) {
    const { route } = worldRoads().roads[id];
    for (const d of stonesOn(route)) for (const g of gatesFor(route)) expect(Math.abs(d - g.d), `${id} ${d}: ${g.title}`).toBeGreaterThan(4);
  }
});

it('gives the length and gradient at the foot of a climb, and the height at the top', () => {
  const [foot, top] = gatesFor(getRoute('emberwood')).filter((g) => g.kind === 'climb' || g.kind === 'summit');
  expect(foot).toMatchObject({ title: 'Emberpeak' });
  expect(foot.sub).toMatch(/^6\.0 km at 5\.0%$/);
  expect(top.sub).toMatch(/^Emberpeak · \d+ m$/);
});

it('has a small signpost on the verge before each of the world\'s junctions, with an arm for each road, and none anywhere else', () => {
  for (const id of ROUTE_IDS) expect(junctionSigns(getRoute(id))).toEqual([]);
  const { roads, exits } = worldRoads();
  expect(ROAD_IDS.flatMap((id) => junctionSigns(roads[id].route))).toHaveLength(exits.length);
  for (const e of exits) {
    const sign = junctionSigns(roads[e.from].route).find((s) => s.d < e.d && s.d > e.d - 60)!;
    expect(sign.arms.map((a) => a.side)).toEqual([-e.side, e.side]);
    expect(sign.arms[0].name).not.toBe(sign.arms[1].name);
    for (const id of ROAD_IDS) {
      const { route } = roads[id];
      let nearest = Infinity;
      for (let d = 0; d < route.lengthM; d += 2.5) {
        const p = routeAt(route, d);
        nearest = Math.min(nearest, Math.hypot(p.x - sign.x, p.z - sign.z));
      }
      expect(nearest, `${e.from} to ${e.to}, by ${id}`).toBeGreaterThan(4.5);
    }
  }
});
