import * as THREE from 'three/webgpu';
import { routeAt } from '../game/routes';
import { tripRoute } from '../game/world/trip';
import { Birds, Flight } from './birds';
import { spanOf, standsAt } from './birdShapes';
import { flocksBy, quiet, type Flock } from './flocks';
import { landsOf } from './lands';
import { offFrom } from './landmarkPlan';
import { ROAD_HALF, ROAD_UP_M } from './roadSurface';
import { finish } from './steps';
import { gridHeightAt } from './terrain';
import { GRID_HIGH_M } from './world';

const { along, grid } = finish(landsOf(tripRoute({ start: 'town', switched: [] }), GRID_HIGH_M));
const ground = (x: number, z: number) => gridHeightAt(grid, x, z);
const roads = along.map((a) => {
  const plan = [...a.plan, ...along.filter((o) => o !== a).flatMap((o) => o.plan)];
  return { ...a, plan, flocks: flocksBy({ route: a.route, terrain: a.terrain, plan, ground }, a.plan) };
});
const all = roads.flatMap(({ id, flocks }) => flocks.map((f) => ({ id, f })));
const where = ({ id, f }: { id?: string; f: Flock }) => `${id}'s ${f.kind} at ${f.loop.middle.map(Math.round)}`;
/** the points of a way, and those between them */
const pointsOf = ({ loop }: Flock) => Array.from({ length: loop.n * 3 }, (_, i) => loop.at((i / loop.n / 3) * loop.lengthM, new THREE.Vector3()));

it('there are birds all along every road, most over Hollowbrook', () => {
  for (const { id, route, flocks } of roads) {
    const up = flocks.filter((f) => !f.sits && f.kind !== 'swallow');
    const ds = up.map(({ loop: { middle: [x, z] } }) => {
      let [best, d] = [Infinity, 0];
      for (let at = 0; at < route.lengthM; at += 20) {
        const p = routeAt(route, at);
        const off = Math.hypot(p.x - x, p.z - z);
        if (off < best) [best, d] = [off, at];
      }
      return d;
    }).sort((a, b) => a - b);
    const gaps = [...ds, route.open ? route.lengthM : ds[0] + route.lengthM].map((d, i) => d - (i ? ds[i - 1] : 0)).slice(1);
    expect(Math.max(...gaps), id).toBeLessThan(id === 'hills' ? 700 : 1250);
  }
  const perKm = roads.map(({ id, route, flocks }) => ({ id, n: (flocks.length / route.lengthM) * 1000 })).filter(({ id }) => ['lake', 'mountain', 'valley', 'jade', 'hills'].includes(id!));
  expect(perKm.sort((a, b) => b.n - a.n)[0].id).toBe('hills');
});

it('none flies into a hill, a wind turbine or a windmill', () => {
  for (const one of all) {
    const low = one.f.kind === 'swallow';
    for (const p of pointsOf(one.f)) expect(p.y - ground(p.x, p.z), where(one)).toBeGreaterThan(low ? 1.6 : 9);
  }
  const REACH = { turbine: 32, windmill: 11 };
  for (const { id, plan, flocks } of roads) {
    const mills = plan.filter((p) => p.kind === 'turbine' || p.kind === 'windmill');
    for (const f of flocks.filter((o) => o.kind !== 'swallow')) {
      const near = mills.filter((p) => Math.hypot(p.x - f.loop.middle[0], p.z - f.loop.middle[1]) < f.loop.reach + 60);
      for (const p of pointsOf(f)) for (const m of near) if (p.y < m.y + (m.kind === 'turbine' ? 100 : 20)) expect(Math.hypot(p.x - m.x, p.z - m.z), where({ id, f })).toBeGreaterThan(REACH[m.kind as keyof typeof REACH] + 4);
    }
  }
});

it('swallows keep to their pond or pasture', () => {
  for (const { plan, flocks } of roads)
    for (const f of flocks.filter((o) => o.kind === 'swallow')) {
      const [x, z] = f.loop.middle;
      const home = plan.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b));
      for (const p of pointsOf(f)) expect(offFrom(home, p.x, p.z), home.kind).toBeLessThan(1);
    }
});

it('those on the road sit on it, away from people and junctions; and those on the wires sit in a row', () => {
  let [onRoad, onWires] = [0, 0];
  for (const { id, route, flocks } of roads)
    for (const f of flocks) {
      if (!f.sits) continue;
      let d = 0;
      for (let at = 0; at < route.lengthM; at += 2) if (Math.hypot(routeAt(route, at).x - f.sits.x, routeAt(route, at).z - f.sits.z) < Math.hypot(routeAt(route, d).x - f.sits.x, routeAt(route, d).z - f.sits.z)) d = at;
      const p = routeAt(route, d);
      if (Math.hypot(p.x - f.sits.x, p.z - f.sits.z) > 10) {
        onWires++;
        for (const [x, y, z] of f.sits.at) expect(y - ground(x, z), id).toBeGreaterThan(4);
        continue;
      }
      onRoad++;
      expect(quiet(route, d), id).toBe(true);
      for (const [x, y, z] of f.sits.at) {
        const near = Array.from({ length: 81 }, (_, i) => routeAt(route, d - 10 + i * 0.25)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
        expect(Math.hypot(near.x - x, near.z - z), id).toBeLessThan(ROAD_HALF);
        expect(Math.abs(y - standsAt(f.kind) * f.sits.size - near.y - ROAD_UP_M), id).toBeLessThan(0.03);
      }
    }
  expect(onRoad).toBeGreaterThan(20);
  expect(onWires).toBeGreaterThan(2);
});

it('they are gone before you get there, however fast you go, without ever jumping, and are back when you are far off', () => {
  const camera = new THREE.PerspectiveCamera(64, 1.4, 0.3, 4000);
  const [rider, at, was] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const { id, route, flocks } of roads)
    for (const f of flocks.filter((o) => o.sits && o.sits.perPace)) {
      let d = 0;
      for (let k = 0; k < route.lengthM; k += 2) if (Math.hypot(routeAt(route, k).x - f.sits!.x, routeAt(route, k).z - f.sits!.z) < Math.hypot(routeAt(route, d).x - f.sits!.x, routeAt(route, d).z - f.sits!.z)) d = k;
      for (const v of [3, 9, 17]) {
        const birds = new Birds([f]);
        const [flight] = birds.flights as [Flight];
        const dt = 1 / 20;
        let nearest = Infinity;
        for (let time = 0, s = d - 75; s < d + 75; time += dt, s += v * dt) {
          const p = routeAt(route, s);
          birds.update(dt, time, rider.set(p.x, p.y, p.z), v, camera);
          f.birds.forEach((_, i) => {
            flight.spot(i, time, 0, at);
            flight.spot(i, time, -dt, was);
            expect(at.distanceTo(was) / dt, `${id} at ${d}`).toBeLessThan(26);
            // from their feet to over their head, and the bars to either side
            const up = at.y - p.y;
            if (up < 2.6) nearest = Math.min(nearest, Math.hypot(at.x - p.x, at.z - p.z));
          });
        }
        expect(nearest, `${id} at ${d}, at ${v} m/s`).toBeGreaterThan(1.3);
        expect(flight.up).not.toBeNull();
        birds.update(dt, 100, rider.set(f.sits!.x + 400, 0, f.sits!.z), v, camera);
        expect(flight.up).toBeNull();
      }
    }
});

it('geese and cranes come over the road when you are a good way before it', () => {
  const camera = new THREE.PerspectiveCamera(64, 1.4, 0.3, 4000);
  const [rider, lead] = [new THREE.Vector3(), new THREE.Vector3()];
  for (const { id, route, flocks } of roads.filter((r) => ['hills', 'jade'].includes(r.id!)))
    for (const f of flocks.filter((o) => o.kind === 'goose' || o.kind === 'crane')) {
      const birds = new Birds([f]);
      const [flight] = birds.flights;
      const dt = 1 / 10;
      let d = 0;
      for (let k = 0; k < route.lengthM; k += 5) if (Math.hypot(routeAt(route, k).x - f.crosses!.x, routeAt(route, k).z - f.crosses!.z) < Math.hypot(routeAt(route, d).x - f.crosses!.x, routeAt(route, d).z - f.crosses!.z)) d = k;
      let [best, when] = [Infinity, 0];
      for (let time = 0, s = d - 900; s < d; time += dt, s += 9 * dt) {
        const p = routeAt(route, s);
        birds.update(dt, time, rider.set(p.x, p.y, p.z), 9, camera);
        flight.spot(0, time, 0, lead);
        const off = Math.hypot(lead.x - f.crosses!.x, lead.z - f.crosses!.z);
        if (off < best) [best, when] = [off, d - s];
      }
      expect(best, `${id} at ${d}`).toBeLessThan(6);
      expect(when, `${id} at ${d}`).toBeGreaterThan(70);
      expect(when, `${id} at ${d}`).toBeLessThan(190);
      // as high as a house or two, not specks in the sky
      expect(f.loop.at(f.crosses!.s, lead).y - routeAt(route, d).y).toBeLessThan(60);
      expect(spanOf(f.kind)).toBeGreaterThan(2);
    }
});
