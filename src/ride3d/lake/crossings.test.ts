import * as THREE from 'three/webgpu';
import { getRoute, routeAt } from '../../game/routes';
import { Folk } from '../folk';
import { HEADROOM_M } from '../gates';
import { rng } from '../kit';
import { gatesFor } from '../signs';
import type { Weebles } from '../weeble';
import { CROSSED_M, SET_OUT_M } from './crossings';
import { CROSSWALK_M, crosswalksOf, stripes } from './crosswalks';
import { DECK, deckAt, LEGS, STAIRS } from './footbridge';
import { BOARDWALK, lakeFor } from './land';
import { peopleAlong, STREETS } from './streetLife';

const route = getRoute('lake');
const lake = lakeFor(route)!;
const side = (d: number, l: number, up = 0) => {
  const p = routeAt(route, d);
  return new THREE.Vector3(p.x - p.dz * l, p.y + up, p.z + p.dx * l);
};
const nearest = (x: number, z: number) => {
  let best = Infinity;
  for (let d = -520; d < 920; d += 1) best = Math.min(best, Math.hypot(routeAt(route, d).x - x, routeAt(route, d).z - z));
  return best;
};

it('has crosswalks on straight road, in the town and at the beach, clear of the gates', () => {
  const all = crosswalksOf(route);
  expect(all.filter((c) => c.at === 'town').length).toBeGreaterThan(5);
  expect(all.filter((c) => c.at === 'beach').length).toBeGreaterThan(1);
  for (const c of all) {
    const [a, b] = [routeAt(route, c.d - 6), routeAt(route, c.d + 6)];
    expect(a.dx * b.dx + a.dz * b.dz, `${c.d}`).toBeGreaterThan(0.999);
    for (const g of gatesFor(route)) expect(Math.abs(g.d - c.d)).toBeGreaterThan(CROSSWALK_M + 2);
    expect(stripes(c).every((s) => s.left > -3.1 && s.right < 3.1)).toBe(true);
  }
  for (const id of ['valley', 'rolling', 'emberwood'] as const) expect(crosswalksOf(getRoute(id))).toEqual([]);
});

it('has nobody on the road by the time you get there, whichever way you come', () => {
  const folk = new Folk([{ x: 0, y: 0, z: -4.6, ry: 0, over: { x: 0, y: 0, z: 4.6, from: SET_OUT_M[1], long: CROSSED_M } }, { x: 1, y: 0, z: 4.6, ry: 0, over: { x: 1, y: 0, z: -4.6, from: SET_OUT_M[0], long: CROSSED_M } }], 1);
  const weebles = folk.group.userData.weebles as Weebles;
  const seen: number[] = [];
  for (let x = -200; x <= 200; x += 1) {
    folk.update(x / 8, x, 0);
    for (const i of [0, 1]) {
      const on = Math.abs(weebles.feet(i).z) < 4;
      if (on) seen.push(Math.abs(x));
    }
  }
  expect(seen.length).toBeGreaterThan(50);
  expect(Math.min(...seen)).toBeGreaterThan(50);
  // and they're back where they began
  expect(weebles.feet(0).z).toBeCloseTo(-4.6, 3);
});

it('has a footbridge with room for riders under it, its legs off the road and the boardwalk', () => {
  for (let z = -3.5; z <= 3.5; z += 0.25) expect(deckAt(z) - DECK.thick).toBeGreaterThan(HEADROOM_M);
  expect(-LEGS.left - 0.13).toBeGreaterThan(4.6);
  expect(LEGS.right - 0.13).toBeGreaterThan(4.6);
  expect(LEGS.right + 0.13).toBeLessThan(BOARDWALK.from);
  expect(STAIRS.sand.z - STAIRS.sand.wide / 2).toBeGreaterThan(BOARDWALK.to);
  expect(-STAIRS.paved.z - STAIRS.paved.wide / 2).toBeGreaterThan(5.4);
});

it.each(STREETS.map((s, i) => [i, s] as const))('has people on the sidewalks of street %i, off the road and not in one another', (i, street) => {
  const people = peopleAlong({ side, o: { route, lake, terrain: { offBranches: () => Infinity } } } as never, street, rng(907 + i * 13));
  expect(people.length).toBeGreaterThan(30);
  for (const p of people) for (const at of [p, ...(p.to ? [p.to] : [])]) expect(nearest(at.x, at.z)).toBeGreaterThan(4.6);
  const still = people.filter((p) => !p.to);
  still.forEach((p, a) => {
    for (const q of still.slice(a + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.5);
  });
});
