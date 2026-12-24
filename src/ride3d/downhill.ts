import { routeAt } from '../game/routes';
import type { Terrain } from './terrain';

/** The side of the road the ground falls away on, by a zigzag's walls: 1 right, -1 left. In a hairpin it's the outside. */
export function downhill(terrain: Terrain, d: number): -1 | 1 {
  const at = (dd: number) => routeAt(terrain.route, dd);
  const [a, b] = [at(d - 8), at(d + 8)];
  const turn = a.dx * b.dz - a.dz * b.dx;
  if (Math.abs(turn) > 0.35) return turn > 0 ? -1 : 1;
  const p = at(d);
  const ground = (l: number) => terrain.heightAt(p.x - p.dz * l, p.z + p.dx * l);
  return ground(-13) < ground(13) ? -1 : 1;
}
