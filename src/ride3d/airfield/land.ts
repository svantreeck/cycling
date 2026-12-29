/**
 * The airfield by Hollowbrook's middle station: where everything on it is, and the ground leveled for it. The road is dead
 * straight there, so it has a frame of its own: `a` meters on along the road from where the way to the station comes out, and
 * `l` to the right of it. No three.js here, so that where it lies can be tested.
 */
import { smooth } from '../../game/ease';
import { perRoute, type Route } from '../../game/routes';
import { Lot, type Area } from '../lot';
import { railFor } from '../rail';

/** the ground it keeps to itself: a lawn, but for the rest of what's here */
export const FIELD: Area = { from: -129, to: 303, near: 12, far: 122 };
export const RUNWAY: Area = { from: -122, to: 288, near: 85, far: 105 };
/** where planes stand, and the ways from there to the runway */
export const APRON: Area = { from: 27, to: 158, near: 27, far: 74 };
export const TAXIWAYS: Area[] = [
  { from: 40, to: 51, near: 74, far: 85 },
  { from: 134, to: 145, near: 74, far: 85 },
];
/** the middle of the terminal's front, with its door, and what's paved beside it, on the way to the planes */
export const TERMINAL = { a: 0, l: 27 };
export const TERMINAL_SIDE: Area = { from: -20, to: 27, near: 24, far: 40 };
/** the hangar is open to the apron, and to who comes along the road: the middle of its front, its width, depth, and the height of its walls and of the roof over those (m) */
export const HANGAR = { a: 160, l: 37, w: 24, d: 32, h: 3.6, rise: 5.2 };

/** where planes stand: the foot of their front wheels, and which way their nose points, as on their circuit: 0 is along the road, and to its left is more (rad) */
export const STANDS = {
  airliner: { a: 60, l: 44, way: 2 },
  biplane: { a: 97, l: 37, way: 2.35 },
  blue: { a: 115, l: 38, way: 2.35 },
  green: { a: 132, l: 39, way: 2.35 },
  glider: { a: -72, l: 52, way: 0.5 },
};
export type Stand = keyof typeof STANDS;

/** the ground is this much below the road so far from it, and rises by so much for each meter further out: enough to look down on to all of it from a bike */
const LEVEL = { at: 22, down: 0.35, rise: 0.03 };
/** it comes to that between these, beyond where the verge ends, and goes back into the hills over so much past the field (m) */
const FRONT_M = [15, 24];
const EASE_M = 78;

export class Airfield extends Lot {
  constructor(route: Route, d: number) {
    super(route, d, 1, FIELD);
  }

  /** how high its level ground is, so far from the road */
  levelAt(l: number) {
    return this.roadY - LEVEL.down + (l - LEVEL.at) * LEVEL.rise;
  }

  ground(x: number, z: number, h: number) {
    const { a, l } = this.on(x, z);
    if (a < FIELD.from - EASE_M || a > FIELD.to + EASE_M || l < FRONT_M[0] || l > FIELD.far + EASE_M) return h;
    const [u, v] = [Math.max(FIELD.from - a, 0, a - FIELD.to), Math.max(0, l - FIELD.far)];
    const w = (1 - smooth(Math.sqrt(u * u + v * v) / EASE_M)) * smooth((l - FRONT_M[0]) / (FRONT_M[1] - FRONT_M[0]));
    return h + (this.levelAt(l) - h) * w;
  }
}

/** The route's airfield: across the road from the station its railway has halfway. */
export const airfieldFor = perRoute((route) => {
  const rail = railFor(route);
  const at = rail?.stations.find((o) => !o.end);
  return rail && at ? new Airfield(route, rail.dAt(at.way)) : null;
});
