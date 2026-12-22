import { getRoute, routeAt } from '../game/routes';
import { towardsRoad } from './landmarks';

it('has the crowds on both sides face the road, not the fields', () => {
  const route = getRoute('valley');
  for (const d of [0, 900, 2500])
    for (const side of [-1, 1]) {
      const p = routeAt(route, d);
      // someone 5 m to that side takes a step the way they face
      const [x, z] = [p.x - p.dz * side * 5, p.z + p.dx * side * 5];
      const ry = towardsRoad(Math.atan2(p.dx, p.dz), side);
      expect(Math.hypot(x + Math.sin(ry) - p.x, z + Math.cos(ry) - p.z)).toBeLessThan(4.1);
    }
});
