import type * as THREE from 'three/webgpu';
import { getRoute, routeAt, ROUTE_IDS } from '../game/routes';
import { ROAD_IDS, VALLEY_LINE_M, worldRoads } from '../game/world/roads';
import { isNear, type Near } from './far';
import { junctionSigns } from './junctions';
import { pen } from './pretend';
import { gatesFor, Signs, stonesOn } from './signs';
import { finish } from './steps';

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

it('has what a gate says painted when it is asked for, forgotten once you are far off, and then painted again', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });
  const signs = new Signs({ route: getRoute('valley'), terrain: {} as never, dusk: false, low: false, snowy: () => false });
  finish(signs.build());
  const [{ map, x, z }] = signs['far'];
  let near!: Near;
  signs.group.traverse((o) => {
    if (((o as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined)?.map === (map as THREE.Texture)) near = o.userData.near as Near;
  });
  const shows = (off: number) => isNear(near, { x: x + off, z });
  const ride = (off: number) => {
    for (let i = 0; i < 100; i++) signs.see(x + off, z);
  };
  const forgotten = vi.fn();
  map.addEventListener('dispose', forgotten);
  /** as three.js does, once the graphics card has it */
  const handOver = () => map.onUpdate!(map as unknown as THREE.Texture);
  const painted = () => 'getContext' in (map.image as object);
  expect([map.userData.comesAndGoes, painted()]).toEqual([true, true]);
  handOver();
  ride(0);
  expect([shows(0), painted(), forgotten.mock.calls.length]).toEqual([true, false, 0]);
  ride(1100);
  expect([shows(1100), painted(), forgotten.mock.calls.length]).toEqual([false, false, 0]);
  ride(1300);
  expect([shows(1300), painted(), forgotten.mock.calls.length]).toEqual([false, true, 1]);
  // handed over after all, while you're still far off: that's forgotten too
  handOver();
  ride(1300);
  expect(forgotten).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});
