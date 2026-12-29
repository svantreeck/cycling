import { getRoute, routeAt, ROUTE_IDS } from '../game/routes';
import { makeRoom, planLandmarks } from './landmarkPlan';
import { moraineFor } from './moraine';
import { outlineOf } from './pondShape';
import { gridHeightAt, Terrain, terrainGrid } from './terrain';
import { GRID_HIGH_M } from './world';

it('only Hollowbrook was left by a glacier', () => {
  expect(ROUTE_IDS.filter((id) => moraineFor(getRoute(id)))).toEqual(['rolling']);
});

it('is covered in low hills, longer the way the ice went than across it', () => {
  const m = moraineFor(getRoute('rolling'))!;
  // how much the ground changes over 60 m, along each way
  const change = (dx: number, dz: number) => {
    let sum = 0;
    for (let x = -3000; x < 3000; x += 97) for (let z = -3000; z < 3000; z += 89) sum += Math.abs(m.drumlins(x + dx * 60, z + dz * 60) - m.drumlins(x, z));
    return sum;
  };
  expect(change(-Math.sin(0.62), Math.cos(0.62))).toBeGreaterThan(change(Math.cos(0.62), Math.sin(0.62)) * 1.8);
  let most = 0;
  for (let x = -3000; x < 3000; x += 23) for (let z = -3000; z < 3000; z += 29) most = Math.max(most, m.drumlins(x, z));
  expect(most).toBeGreaterThan(15);
  expect(most).toBeLessThan(35);
});

it('has ponds you can see from the road, below it in their hollows', () => {
  const route = getRoute('rolling');
  const ponds = planLandmarks(route, new Terrain(route)).filter((p) => p.kind === 'pond');
  expect(ponds.length).toBeGreaterThanOrEqual(9);
  const terrain = new Terrain(route);
  makeRoom(terrain, ponds);
  const grid = terrainGrid(terrain, GRID_HIGH_M);
  for (const p of ponds) {
    const { rounds, level } = p.water!;
    const { reach } = outlineOf(rounds, 0);
    expect(level).toBeLessThan(routeAt(route, p.d).y - 3);
    // from behind the rider, 70 m before it, to spots all over the water
    const eye = routeAt(route, p.d - 70);
    let seen = 0;
    for (let a = 0; a < 12; a++) {
      const [turn, far] = [(a / 6) * Math.PI, reach((a / 6) * Math.PI) * 0.6];
      const [x, z] = [p.x + Math.cos(turn) * far, p.z + Math.sin(turn) * far];
      let clear = true;
      for (let s = 0.05; s < 0.97; s += 0.03) if (gridHeightAt(grid, eye.x + (x - eye.x) * s, eye.z + (z - eye.z) * s) > eye.y + 3 + (level - eye.y - 3) * s) clear = false;
      if (clear) seen++;
    }
    expect(seen, `the pond at ${p.d} m`).toBeGreaterThanOrEqual(8);
  }
});
