/**
 * Where people cross the road: in Silvermere's town, round its square, and from the hotels and the water park to the beach, and
 * in Hollowbrook from the station to the airfield. The stripes are painted with the rest of the road's lines (place.ts);
 * what stands beside them is in lake/crossings.ts and airfield/scene.ts.
 */
import { LAKE_AT, lakeD } from '../game/lakeLoop';
import { perRoute, type Route } from '../game/routes';
import { airfieldFor } from './airfield/land';
import { PARK_GATE } from './lake/land';

export interface Crosswalk {
  /** its middle, by distance along the road (m) */
  d: number;
  at: 'town' | 'beach' | 'station';
}

/** how long its stripes are, along the road (m) */
export const CROSSWALK_M = 3.2;
/** its stripes: how many, how wide, and from the middle of one to the next (m) */
const STRIPES = { n: 7, wide: 0.5, every: 0.9 };

/** clear of the gates, and midway between two lamps: on the harbor street, at each side of the square, and on the promenade */
const TOWN: [x: number, z: number][] = [[1983, -560], [2139, -560], [2200, -585], [2250, -610], [2300, -560], [2250, -510], [2200, -441], [2200, -285], [2200, -155]];
/** from the middle of the beach: where steps go down to the sand (beach.ts) */
export const BEACH_CROSSWALKS = [-105, 75, PARK_GATE];

export const crosswalksOf = perRoute((route): Crosswalk[] => {
  const airfield = airfieldFor(route);
  if (airfield) return [{ d: airfield.d, at: 'station' }];
  if (route.land !== 'lake' || route.link) return [];
  return [...TOWN.map(([x, z]) => ({ d: lakeD(x, z), at: 'town' as const })), ...BEACH_CROSSWALKS.map((along) => ({ d: LAKE_AT.beach + along, at: 'beach' as const }))];
});

/** Is it at one of them, or within `margin` of it? */
export const onCrosswalk = (route: Route, d: number, margin = 0) => crosswalksOf(route).some((c) => Math.abs(c.d - d) < CROSSWALK_M / 2 + margin);

/** each stripe, from where to where along the road, and across it */
export const stripes = ({ d }: Pick<Crosswalk, 'd'>) =>
  Array.from({ length: STRIPES.n }, (_, i) => {
    const l = (i - (STRIPES.n - 1) / 2) * STRIPES.every;
    return { from: d - CROSSWALK_M / 2, to: d + CROSSWALK_M / 2, left: l - STRIPES.wide / 2, right: l + STRIPES.wide / 2 };
  });
