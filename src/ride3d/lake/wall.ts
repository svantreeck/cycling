/**
 * The stone wall up the climb's hairpins, along the side the ground falls away on. The crowd at the summit stands in
 * front of it, so where it runs is worked out here, without drawing it.
 */
import { FOOT, lakeD, TOP } from '../../game/lakeLoop';
import { downhill } from '../downhill';
import type { Terrain } from '../terrain';

/** from the middle of the road to the middle of the wall, and how thick it is (m) */
export const WALL_L = 5.7;
export const WALL_THICK_M = 0.6;
/** where along the road it starts and ends */
export const WALL_FROM = lakeD(FOOT[0] - 30, FOOT[1] + 21);
export const WALL_TO = lakeD(TOP[0] + 10, TOP[1] - 1);

/** The side of the road the wall is on: 1 right, -1 left, 0 where there is none. */
export function wallSide(terrain: Terrain, d: number): -1 | 0 | 1 {
  if (!terrain.lake || d < WALL_FROM || d >= WALL_TO) return 0;
  return downhill(terrain, d);
}
