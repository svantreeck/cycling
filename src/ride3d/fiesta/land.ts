/**
 * The balloon festival in Willow Valley: where all of it is, and the ground shaped for it. It's on the left of the long
 * straight before the start line, where whoever comes from Hollowbrook sees the balloons over the road from far off. `a` is
 * counted along the road from where its ground begins, and `l` out to the left of that (lot.ts). No three.js here, so that
 * where it lies can be tested.
 */
import { smooth } from '../../game/ease';
import { perRoute, type Route } from '../../game/routes';
import { worldRoads } from '../../game/world/roads';
import { Lot, offOblong, type Area } from '../lot';

/** where along the valley's road `a` begins to count (m): the crowd at the start line begins just after its ground */
const FROM_D = 9800;
/** the ground it keeps to itself */
export const GROUNDS: Area = { from: 0, to: 146, near: 10, far: 100 };

/** a spot on it: so far along, and so far out from the road (m) */
export interface Spot {
  a: number;
  l: number;
}
/** balloons that stand ready, held down by their crews */
export const STANDING: Spot[] = [{ a: 51, l: 46 }, { a: 77, l: 51 }, { a: 128, l: 46 }];
/** those that take people up on ropes, and down again */
export const TETHERED: Spot[] = [{ a: 102, l: 54 }, { a: 62, l: 80 }];
/** the one that takes off as you come by */
export const LAUNCH: Spot = { a: 92, l: 84 };
/** the one that's being filled: its basket lies here, and the rest of it on from there */
export const FILLING: Spot = { a: 11, l: 50 };
/** those already on their way: where over the ground, and how high over the road */
export const ALOFT: (Spot & { up: number })[] = [
  { a: -75, l: 150, up: 88 },
  { a: 190, l: 170, up: 122 },
  { a: 40, l: 245, up: 150 },
  { a: 105, l: -150, up: 104 },
];

/** the way in from the road */
export const ARCH = { a: 61, l: 14.5, w: 7, h: 4.6 };
/** what it's called, for who comes along the road, turned toward them */
export const BOARD = { a: 3, l: 9.4, way: -1.15 };
/** what's for sale, in a row along the road */
export const STALLS: Spot[] = [{ a: 76, l: 19 }, { a: 83, l: 19 }, { a: 90, l: 19 }];
export const VAN: Spot = { a: 100, l: 19 };
/** nobody goes past this line but the crews */
export const LINE = { l: 33, from: 30, to: 140, gate: [84, 89] };
/** where people have spread their blankets, and which way those lie */
export const BLANKETS: (Spot & { way: number })[] = [{ a: 21, l: 25, way: 0.3 }, { a: 31, l: 29, way: -0.4 }, { a: 43, l: 24.5, way: 0.15 }, { a: 113, l: 27, way: -0.2 }, { a: 124, l: 24, way: 0.5 }];
/** the crews' pickups, and which way they look */
export const PICKUPS: (Spot & { way: number })[] = [{ a: 5, l: 61, way: 0.4 }, { a: 39, l: 58, way: 2.2 }, { a: 85, l: 66, way: -0.7 }, { a: 137, l: 60, way: 1.2 }];

/** you see it from so far before its ground, and what's nearer to the road than a line from there, so far out for each meter on, is left free of trees (m) */
const SEEN = { from: -190, out: 0.3 };

/** its ground is so much higher than the road, and keeps this share of the land's own ups and downs */
const UP_M = 0.1;
const KEPT = 0.2;
/** it goes over into the land round it in this much (m), and in the verge's grass between these */
const EASE_M = 24;
const FRONT_M = [9, 14];

export class Fiesta extends Lot {
  constructor(route: Route) {
    super(route, FROM_D, -1, GROUNDS);
  }

  levelAt() {
    return this.roadY + UP_M;
  }

  keeps(x: number, z: number, margin = 0) {
    if (super.keeps(x, z, margin)) return true;
    const { a, l } = this.on(x, z);
    return a > SEEN.from && a <= GROUNDS.from && l > 6 - margin && l < 6 + (a - SEEN.from) * SEEN.out + margin;
  }

  ground(x: number, z: number, h: number) {
    const { l } = this.on(x, z);
    const off = offOblong(this.outline, x, z);
    if (l < FRONT_M[0] || off > EASE_M) return h;
    const own = this.levelAt() + (h - this.levelAt()) * KEPT;
    return h + (own - h) * (1 - smooth(off / EASE_M)) * smooth((l - FRONT_M[0]) / (FRONT_M[1] - FRONT_M[0]));
  }
}

/** The route's balloon festival: only the valley has one. */
export const fiestaFor = perRoute((route) => (route === worldRoads().roads.valley.route ? new Fiesta(route) : null));
