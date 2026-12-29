import * as THREE from 'three/webgpu';
import { getRoute, routeAt, type Route } from '../../game/routes';
import { worldRoads } from '../../game/world/roads';
import { Folk } from '../folk';
import { HEADROOM_M } from '../gates';
import { rng } from '../kit';
import { gatesFor } from '../signs';
import { CROSSING_M, onTee, tees } from '../tee';
import type { Weebles } from '../weeble';
import { CROSSED_M, SET_OUT_M } from './crossings';
import { CROSSWALK_M, crosswalksOf, stripes } from '../crosswalks';
import { DECK, deckAt, LEGS, STAIRS } from './footbridge';
import { BOARDWALK, lakeFor } from './land';
import { peopleAlong, STREETS } from './streetLife';

const route = getRoute('lake');
const lake = lakeFor(route)!;
const beside = (route: Route) => (d: number, l: number, up = 0) => {
  const p = routeAt(route, d);
  return new THREE.Vector3(p.x - p.dz * l, p.y + up, p.z + p.dx * l);
};
const side = beside(route);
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
  const people = peopleAlong({ side, o: { route, lake } } as never, street, rng(907 + i * 13));
  expect(people.length).toBeGreaterThan(30);
  for (const p of people) for (const at of [p, ...(p.to ? [p.to] : [])]) expect(nearest(at.x, at.z)).toBeGreaterThan(4.6);
  const still = people.filter((p) => !p.to);
  still.forEach((p, a) => {
    for (const q of still.slice(a + 1)) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.5);
  });
});

describe('at the street to the hills', () => {
  const [tee] = tees();
  const { main } = tee;
  const people = STREETS.flatMap((street, i) => peopleAlong({ side: beside(main), o: { route: main, lake } } as never, street, rng(907 + i * 13)));
  const over = people.filter((p) => p.yields);

  it('has people go over the crosswalk, and nobody stand or turn round on the street', () => {
    expect(over.length).toBeGreaterThan(3);
    for (const { x, z, to, yields } of people) {
      const long = to ? Math.hypot(to.x - x, to.z - z) : 0;
      for (let m = 0; m <= long; m += 0.2) {
        const p = { x: x + ((to?.x ?? x) - x) * (m / (long || 1)), z: z + ((to?.z ?? z) - z) * (m / (long || 1)) };
        if (!onTee(tee, p.x, p.z, 0.4)) continue;
        expect(m > yields!.from && m < yields!.to).toBe(true);
        expect(Math.abs(Math.abs(p.x - routeAt(main, tee.from).x) - CROSSING_M)).toBeLessThan(CROSSWALK_M / 2);
      }
    }
  });

  it.each([3, 9, 15])('has them wait at the curb for a rider who comes round the corner at %i m/s, and then go on', (v) => {
    const { d: leaves } = worldRoads().exits.find((e) => e.corner)!;
    const rider = (d: number) => (d < 0 ? routeAt(main, leaves + d) : routeAt(tee.side, d));
    const middle = tee.street(CROSSING_M);
    let [waited, walked] = [0, 0];
    // each starts anywhere along their way
    for (let phase = 0; phase < 70; phase += 7) {
      const folk = new Folk(over.map((p) => ({ ...p, phase })), 1);
      const weebles = folk.group.userData.weebles as Weebles;
      const feet = () => folk.people.map((_, i) => weebles.feet(i).clone());
      folk.update(0, rider(-300).x, rider(-300).z);
      let was = feet();
      for (let t = 0.1; v * t < 420; t += 0.1) {
        const { x, z } = rider(v * t - 300);
        folk.update(t, x, z);
        const now = feet();
        const still = now.filter((p, i) => Math.hypot(p.x - was[i].x, p.z - was[i].z) < 0.001);
        const on = now.filter((p) => onTee(tee, p.x, p.z));
        was = now;
        if (Math.hypot(x - middle.x, z - middle.z) < 12) expect(on.length).toBe(0);
        waited += still.length;
        // those who wait stand behind the curb, and once you're gone nobody does
        for (const p of still) expect(onTee(tee, p.x, p.z, 0.5)).toBe(false);
        if (v * t > 390) expect(still.length).toBe(0);
        walked += on.length;
      }
    }
    expect(waited).toBeGreaterThan(50);
    expect(walked).toBeGreaterThan(50);
  });
});
