import * as THREE from 'three/webgpu';
import { getRoute, routeAt, ROUTE_IDS } from '../game/routes';
import { follow, shotFor } from './chase';

const flat = () => -1000;
const DEG = 180 / Math.PI;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

describe.each(ROUTE_IDS)('on %s', (id) => {
  const route = getRoute(id);

  it.each(['flow', 'low'] as const)('the %s camera keeps the rider near the middle, and never swings round', (mode) => {
    let last: number | null = null;
    for (let d = 0; d < route.lengthM; d += 1) {
      const { pos, look } = shotFor(mode, route, flat, d);
      const p = routeAt(route, d);
      const yaw = Math.atan2(look.x - pos.x, look.z - pos.z);
      expect(Math.abs(wrap(Math.atan2(p.x - pos.x, p.z - pos.z) - yaw)) * DEG, `at ${d} m`).toBeLessThan(10);
      if (last !== null) expect(Math.abs(wrap(yaw - last)) * DEG, `turning at ${d} m`).toBeLessThan(8);
      last = yaw;
    }
  });
});

it('looks where the road goes on a gentle bend, and stays with the rider in a tight one', () => {
  const v = (x: number, z: number) => new THREE.Vector3(x, 0, z);
  const turned = (ahead: THREE.Vector3) => {
    const l = follow(v(0, 0), v(0, 10), ahead);
    return Math.atan2(l.x, l.z) * DEG;
  };
  expect(turned(v(0, 40))).toBe(0);
  expect(turned(v(1.4, 40))).toBeCloseTo(2, 0);
  expect(turned(v(30, 20))).toBeLessThan(6);
  expect(turned(v(-30, 20))).toBeGreaterThan(-6);
});
