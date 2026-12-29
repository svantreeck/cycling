import { tripRoute } from '../../game/world/trip';
import { landsOf } from '../lands';
import { finish } from '../steps';
import { gridHeightAt } from '../terrain';
import { GRID_HIGH_M, GRID_LOW_M } from '../world';
import { COURT, FLOOR_M, WAY_IN } from './camp';

it.each([GRID_HIGH_M, GRID_LOW_M])('as drawn (a %i m mesh), no grass comes up through the court of the camp', (step) => {
  const { along, grid } = finish(landsOf(tripRoute({ start: 'town', switched: [] }), step));
  const jade = along.find((a) => a.id === 'jade')!.terrain.jade!;
  const { half, back, front, cut } = COURT;
  let high = -Infinity;
  for (let z = back; z <= WAY_IN.to; z++) {
    const wide = z > front ? WAY_IN.half : Math.min(half, half - (z - front + cut));
    for (let x = -wide; x <= wide; x++) {
      // the camp is left of the road, and its front looks at that
      const p = jade.from('camp', x, z);
      high = Math.max(high, gridHeightAt(grid, p.x, p.z) - jade.sites.camp.y);
    }
  }
  expect(high).toBeLessThan(FLOOR_M - 0.04);
});
