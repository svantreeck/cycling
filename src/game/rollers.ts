/**
 * Hollowbrook's hills: rollers like the ones glaciers leave behind, in three runs with level road between them.
 *
 * They're as steep going down as up, and one follows straight after another, so each descent carries you into the next
 * climb and runs out about halfway up it. ride3d/moraine.ts shapes the land around them, and the railway crosses in
 * the dips (ride3d/rail.ts).
 */
import { plateau } from './ease';

export interface Roller {
  /** by distance along the loop (m) */
  foot: number;
  top: number;
  dip: number;
  /** how far it climbs, and how far it then falls (m) */
  gainM: number;
  fallM: number;
  /** its gradient on the way up and on the way down (%) */
  up: number;
  down: number;
}

/** how long the road through them is (m) */
export const HILLS_M = 11_500;
/** each run: where it starts, and its hills in order: climb (m), at (%), then fall (m), at (%) */
const RUNS: { from: number; hills: [number, number, number, number][] }[] = [
  { from: 1440, hills: [[8, 3.5, 7, 3.6], [7, 3.4, 8, 3.8], [10, 4, 9, 3.8], [8, 3.6, 9, 3.6]] },
  { from: 5000, hills: [[9, 3.8, 9, 3.8], [8, 3.5, 9, 4], [12, 4, 11, 3.8], [7, 3.4, 8, 3.4]] },
  // and Thornback Rise, twice the height of most of them
  { from: 8150, hills: [[9, 3.8, 8, 3.6], [7, 3.4, 8, 3.8], [10, 4, 11, 4], [16, 4.7, 15, 3.8]] },
];
/** the bottom of a dip is level for this long (m) */
const DIP_M = 40;
/** tops and bottoms are rounded off over this distance (m) */
const ROUND_M = 80;

/** how long a slope of `gradePct` is that climbs or falls `m` in all, with its rounded ends */
const lengthOf = (m: number, gradePct: number) => (100 * m) / gradePct + ROUND_M;

function laidOut({ from, hills }: (typeof RUNS)[number]): Roller[] {
  let foot = from;
  return hills.map(([gainM, up, fallM, down]) => {
    const top = Math.round(foot + lengthOf(gainM, up));
    const dip = Math.round(top + lengthOf(fallM, down));
    const h = { foot, top, dip, gainM, fallM, up, down };
    foot = dip + DIP_M;
    return h;
  });
}
export const ROLLERS: Roller[] = RUNS.flatMap(laidOut);

/** In the world the road comes out of Silvermere, and starts to roll right after it: small ones, the second a little bigger, before the first sprint. */
export const FIRST_ROLLERS = laidOut({ from: 170, hills: [[2.5, 2.6, 2.5, 2.6], [5, 3.4, 5, 3.4]] });

/** the highest of each run, which are the ones that are timed */
export const BIGGEST = RUNS.map(({ hills }, i) => {
  const from = RUNS.slice(0, i).reduce((n, r) => n + r.hills.length, 0);
  return ROLLERS.slice(from, from + hills.length).reduce((a, b) => (b.gainM > a.gainM ? b : a));
});

const over = (hills: Roller[], d: number) => hills.reduce((sum, h) => sum + h.up * plateau(d, h.foot, h.top, ROUND_M) - h.down * plateau(d, h.top, h.dip, ROUND_M), 0);

/** the gradient at d (%) */
export const rollerGrade = (d: number) =>
  // hardly a ripple on the level stretches
  0.2 * Math.sin((d / HILLS_M) * Math.PI * 2 * 16) + over(ROLLERS, d);
export const firstRollerGrade = (d: number) => over(FIRST_ROLLERS, d);
