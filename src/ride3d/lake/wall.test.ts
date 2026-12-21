import { getRoute, routeAt, segmentsOf } from '../../game/routes';
import { Terrain } from '../terrain';
import { WALL_FROM, WALL_TO, wallSide } from './wall';

const terrain = new Terrain(getRoute('lake'));

it('has a wall all the way up the hairpins and nowhere else', () => {
  for (let d = Math.ceil(WALL_FROM); d < WALL_TO; d += 5) expect(wallSide(terrain, d), `at ${d} m`).not.toBe(0);
  for (const d of [0, WALL_FROM - 5, WALL_TO + 5, 9875]) expect(wallSide(terrain, d)).toBe(0);
  expect(wallSide(new Terrain(getRoute('emberwood')), 5300)).toBe(0);
});

it('is on the side that falls away, along the last of the climb where the crowd stands', () => {
  const [climb] = segmentsOf(terrain.route, 'climb');
  for (let d = climb.endM - 100; d < WALL_TO; d += 5) {
    const p = routeAt(terrain.route, d);
    const at = (l: number) => terrain.heightAt(p.x - p.dz * l, p.z + p.dx * l);
    const side = wallSide(terrain, d);
    expect(at(side * 13), `at ${d} m`).toBeLessThan(at(-side * 13));
  }
});
