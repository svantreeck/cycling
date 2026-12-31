import * as THREE from 'three/webgpu';
import { getRoute, routeAt, ROUTE_IDS, type Route } from '../game/routes';
import { START_IDS, tripRoute } from '../game/world/trip';
import { between, follow, shotFor, startShot, STAYS, type Away, type Shot } from './chase';
import { ROOM, type Frame, type Room } from './screen';

const flat = () => -1000;
const DEG = 180 / Math.PI;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** an iPad and an iPhone, held either way */
const SCREENS: [string, number, Room][] = [
  ['iPad', 1180 / 820, ROOM],
  ['iPad, upright', 820 / 1180, { numbers: 0.84, between: 0.84 }],
  ['iPhone', 852 / 393, { numbers: 0.7, between: 0.8 }],
  ['iPhone, upright', 393 / 852, { numbers: 0.68, between: 0.68 }],
];

/** Where on the screen something `up` over the road at the rider, or `along` it from them, is seen: from its left (0) to its right, and its top (0) to its bottom. */
function seen(route: Route, d: number, up: number, aspect: number, room: Room, away: Away, along = 0): [number, number] {
  return seenBy(shotFor(route, flat, d, aspect, room, away), route, d, up, aspect, along);
}
function seenBy({ pos, look, fov, aside: [x, y] = [0, 0] }: Shot, route: Route, d: number, up: number, aspect: number, along = 0): [number, number] {
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 1000);
  camera.setViewOffset(aspect, 1, x * aspect, y, aspect, 1);
  camera.position.copy(pos);
  camera.lookAt(look);
  camera.updateMatrixWorld();
  const p = routeAt(route, d + along);
  const at = new THREE.Vector3(p.x, p.y + up, p.z).project(camera);
  return [(1 + at.x) / 2, (1 - at.y) / 2];
}

describe.each(ROUTE_IDS)('on %s', (id) => {
  const route = getRoute(id);

  it.each([0, 1])('it keeps the rider near the middle, and never swings round (risen: %d)', (rise) => {
    let last: number | null = null;
    for (let d = 0; d < route.lengthM; d += 1) {
      const { pos, look } = shotFor(route, flat, d, 1.4, ROOM, { ...STAYS, rise });
      const p = routeAt(route, d);
      const yaw = Math.atan2(look.x - pos.x, look.z - pos.z);
      expect(Math.abs(wrap(Math.atan2(p.x - pos.x, p.z - pos.z) - yaw)) * DEG, `at ${d} m`).toBeLessThan(10);
      if (last !== null) expect(Math.abs(wrap(yaw - last)) * DEG, `turning at ${d} m`).toBeLessThan(8);
      last = yaw;
    }
  });

  it('goes round the rider over the road, and looks at them', () => {
    for (let d = 0; d < route.lengthM; d += 137) {
      const p = routeAt(route, d);
      for (let round = 0; round < 2 * Math.PI; round += 0.2) {
        const { pos, look } = shotFor(route, flat, d, 1.4, ROOM, { rise: 0, close: 1, round });
        const [x, z] = [pos.x - p.x, pos.z - p.z];
        // never nearer to an edge than half a meter, in a bend it cuts a little
        expect(Math.abs(x * -p.dz + z * p.dx)).toBeLessThan(4);
        expect(Math.hypot(x, z)).toBeGreaterThan(2.9);
        expect(Math.abs(wrap(Math.atan2(-x, -z) - Math.atan2(look.x - pos.x, look.z - pos.z)))).toBeLessThan(1e-6);
      }
    }
  });
});

describe.each(SCREENS)('on an %s', (_, aspect, room) => {
  const everywhere = [...START_IDS.map((start) => tripRoute({ start, switched: [] })), ...ROUTE_IDS.map(getRoute)];

  it('the wheels stand just above the numbers, uphill, downhill and in every bend', () => {
    for (const route of everywhere)
      for (let d = 0; d < Math.min(16000, route.lengthM); d += 7) {
        const [, y] = seen(route, d, 0, aspect, room, STAYS, -0.5);
        expect(y, `${route.id} at ${d} m`).toBeLessThan(room.numbers + 0.004);
        expect(y, `${route.id} at ${d} m`).toBeGreaterThan(room.numbers - 0.075);
      }
  });

  it('risen over a junction they come between the numbers, and no lower', () => {
    for (const route of everywhere)
      for (const { at } of 'turns' in route ? (route as ReturnType<typeof tripRoute>).turns.slice(0, 5) : [])
        for (let d = at - 60; d < at + 140; d += 5) {
          const [, y] = seen(route, d, 0, aspect, room, { ...STAYS, rise: 1 }, -0.5);
          expect(y).toBeLessThan(room.between + 0.014);
          expect(y).toBeGreaterThan(room.numbers - 0.075);
        }
  });

  it('all of the rider is on it, from every side', () => {
    const route = tripRoute({ start: 'town', switched: [] });
    for (let round = 0; round < 2 * Math.PI; round += 0.2) {
      const away = { rise: 0, close: 1, round };
      const [, wheels] = seen(route, 3000, 0, aspect, room, away, -0.5 * Math.cos(round));
      const [middle, head] = seen(route, 3000, 1.75, aspect, room, away);
      expect(wheels).toBeCloseTo(room.numbers - 0.01, 2);
      expect(head).toBeGreaterThan(0.03);
      expect(middle).toBeCloseTo(0.5, 5);
    }
  });
});

describe('the first view of a ride', () => {
  /** the picture of the start as Home has it, 2.2 times as wide as it's tall: over the edges of an iPad, and over half of a phone held upright */
  const PICTURE = 2.2;
  const PLACES: [string, number, Frame][] = [
    ['iPad', 1180 / 820, { x: -0.264, y: -0.088, w: 1804 / 1180, h: 1 }],
    ['iPhone, upright', 393 / 852, { x: -1.1, y: -0.04, w: (0.6 * PICTURE * 852) / 393, h: 0.6 }],
  ];

  it.each(PLACES)('is the picture, where that is on an %s, with more round it', (_, aspect, at) => {
    for (const start of START_IDS) {
      const route = tripRoute({ start, switched: [] });
      const shot = startShot(routeAt(route, -15), at);
      for (const [up, along] of [[0, 0], [1.75, 0], [0, 15], [5, 30]]) {
        // where it is in the picture itself, and where that is on the screen
        const [x, y] = seenBy(startShot(routeAt(route, -15)), route, -15, up, PICTURE, along);
        const [sx, sy] = seenBy(shot, route, -15, up, aspect, along);
        expect(sx).toBeCloseTo(at.x + x * at.w, 4);
        expect(sy).toBeCloseTo(at.y + y * at.h, 4);
      }
    }
  });

  it('becomes that of the ride without a jump, and never goes through the rider', () => {
    const route = tripRoute({ start: 'town', switched: [] });
    const [, aspect, at] = PLACES[0];
    const [from, to] = [startShot(routeAt(route, -15), at), shotFor(route, flat, -15, aspect)];
    const p = routeAt(route, -15);
    let last = seenBy(from, route, -15, 0, aspect);
    expect(last).toEqual(seenBy(between(from, to, 0), route, -15, 0, aspect));
    for (let k = 0.02; k <= 1.001; k += 0.02) {
      const now = between(from, to, k);
      const on = seenBy(now, route, -15, 0, aspect);
      expect(Math.hypot(on[0] - last[0], on[1] - last[1])).toBeLessThan(0.02);
      expect(Math.hypot(now.pos.x - p.x, now.pos.z - p.z)).toBeGreaterThan(4);
      last = on;
    }
    expect(last[0]).toBeCloseTo(seenBy(to, route, -15, 0, aspect)[0], 3);
  });
});

it('never sits inside a hill', () => {
  const route = getRoute('rolling');
  const hill = () => routeAt(route, 500).y + 20;
  for (const away of [STAYS, { ...STAYS, rise: 1 }, { rise: 0, close: 1, round: 2 }]) expect(shotFor(route, hill, 500, 1.4, ROOM, away).pos.y).toBeGreaterThan(hill() + 0.5);
});

it('looks where the road goes on a gentle bend, and stays with the rider in a tight one', () => {
  const v = (x: number, z: number) => new THREE.Vector3(x, 0, z);
  const turned = (ahead: THREE.Vector3) => follow(v(0, 0), v(0, 10), ahead) * DEG;
  expect(turned(v(0, 40))).toBe(0);
  expect(turned(v(1.4, 40))).toBeCloseTo(2, 0);
  expect(turned(v(30, 20))).toBeLessThan(6);
  expect(turned(v(-30, 20))).toBeGreaterThan(-6);
});
