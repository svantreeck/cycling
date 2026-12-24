import { BENDS, KM_BOARDS } from '../../game/emberLoop';
import { getRoute, routeAt } from '../../game/routes';
import { facing } from './boards';
import type { EmberStage } from './stage';

const route = getRoute('emberwood');

/** just enough of a stage, on ground this far above (+) or below the road */
const stageOn = (rise: number) =>
  ({
    o: { route, ground: () => routeAt(route, at).y + rise },
    side: (d: number, l: number) => {
      const p = routeAt(route, d);
      return { x: p.x - p.dz * l, y: p.y, z: p.z + p.dx * l };
    },
  }) as unknown as EmberStage;
let at = 0;

describe('the boards up the climb', () => {
  // the walls are 0.8 m high, and the snowbanks up to 1.45 m
  it.each([-4, -2, 0, 1.5, 3])('stand clear of the walls and the snow, on ground %d m from the height of the road', (rise) => {
    for (at of [...BENDS, ...KM_BOARDS.map((b) => b.d)]) {
      const { y, up } = facing(stageOn(rise), at, 8.4);
      expect(y + up - routeAt(route, at).y).toBeGreaterThan(1.8);
      expect(up).toBeGreaterThanOrEqual(1);
    }
  });
});
