/**
 * The castle in Willow Valley and the Renaissance faire on the meadow under it: where all of it is, and the ground shaped for
 * it. The castle stands on a crag that comes out of the hillside. `a` is counted along the road from where the meadow begins, and
 * `l` to the left of it, where all of this lies (lot.ts). No three.js here, so that where it lies can be tested.
 */
import { smooth } from '../../game/ease';
import { perRoute, type Route } from '../../game/routes';
import { worldRoads } from '../../game/world/roads';
import { Lot, type Area } from '../lot';

/** where along the valley's road `a` begins to count: it's straight from before there to this far on (m) */
const FROM_D = 4500;
const STRAIGHT_M = 160;

/** the ground the faire keeps to itself */
export const MEADOW: Area = { from: -22, to: 222, near: 12, far: 57 };
/** the top of the crag: its middle, half its length and depth, how round its corners are, and how high it is over the road where `a` begins (m) */
export const CRAG = { a: 92, l: 87, long: 28, deep: 20, round: 13, up: 17 };

/** where two knights ride at each other, to either side of a barrier along the middle */
export const LISTS: Area = { from: 58, to: 128, near: 14.5, far: 27.5 };
/** archers shoot along the road, away from who comes up it: from the first at targets this far on, so many side by side */
export const RANGE = { from: 172, to: 206, near: 19, far: 41 };
/** the way in from the road, under an arch: the middle of that */
export const ARCH = { a: 38, l: 14.5 };
/** the gift shop: its middle, and which way its front looks: 0 is to the road, less is toward who comes along that, and more the way they ride (rad) */
export const SHOP = { a: 9, l: 31, way: -0.95 };
/** the castle's gate, and the way that leads up to it: along the hillside, and back above that */
export const GATE = { a: 64.5, l: 85 };
export const WAY_UP: [a: number, l: number][] = [[33, 43], [2, 74], [-16, 81.5], [20, 83], [52, 85.5], [GATE.a, GATE.l]];

/** the meadow is this much below the road so far from it, rises by so much for each meter further out, as if it were a stage, and as the road does along it */
const LEVEL = { at: 20, down: 0.9, rise: 0.025, along: 0.0065 };
/** it comes to that between these, beyond where the verge ends, and goes back into the land over so much past its ends, and behind it (m) */
const FRONT_M = [9, 14.5];
const [ENDS_M, BACK_M] = [18, 30];
/** the crag falls off over so much toward the meadow, and goes over into the hill behind over so much (m) */
const CLIFF_M = 10;
const HILL_M = 24;
/** nothing grows so near its gate, so that you see it from the road (m) */
const OPEN_M = 26;
/** the ground's drawn finer round it, this far from its top (m) */
const FINE_M = 14;

export class Faire extends Lot {
  constructor(route: Route) {
    super(route, FROM_D, -1, MEADOW, STRAIGHT_M);
  }

  levelAt(l: number, a = 0) {
    return this.roadY - LEVEL.down + (l - LEVEL.at) * LEVEL.rise + a * LEVEL.along;
  }

  /** how high the castle stands */
  get top() {
    return this.roadY + CRAG.up;
  }

  /** how far a spot is from the top of the crag: less than 0 is on it (m) */
  offCrag(a: number, l: number) {
    const u = Math.abs(a - CRAG.a) - CRAG.long + CRAG.round;
    const v = Math.abs(l - CRAG.l) - CRAG.deep + CRAG.round;
    return Math.sqrt(Math.max(0, u) ** 2 + Math.max(0, v) ** 2) + Math.min(0, Math.max(u, v)) - CRAG.round;
  }

  /** the castle as a landmark (landmarkPlan.ts) */
  castle() {
    return { ...this.at(CRAG.a, CRAG.l), y: this.top, rot: this.facing, r: Math.hypot(CRAG.long, CRAG.deep), d: this.d + CRAG.a };
  }

  keeps(x: number, z: number, margin = 0) {
    const { a, l } = this.on(x, z);
    return super.keeps(x, z, margin) || this.offCrag(a, l) < CLIFF_M / 2 + margin || Math.hypot(a - GATE.a, l - GATE.l) < OPEN_M + margin;
  }

  ground(x: number, z: number, h: number) {
    const { a, l } = this.on(x, z);
    if (l < FRONT_M[0] || l > CRAG.l + CRAG.deep + HILL_M || a < MEADOW.from - ENDS_M || a > MEADOW.to + ENDS_M) return h;
    const [u, v] = [Math.max(MEADOW.from - a, 0, a - MEADOW.to) / ENDS_M, Math.max(0, l - MEADOW.far) / BACK_M];
    h += (this.levelAt(l, a) - h) * (1 - smooth(Math.sqrt(u * u + v * v))) * smooth((l - FRONT_M[0]) / (FRONT_M[1] - FRONT_M[0]));
    const over = CLIFF_M + (HILL_M - CLIFF_M) * smooth((l - CRAG.l) / CRAG.deep);
    return h + (this.top - h) * (1 - smooth(this.offCrag(a, l) / over));
  }

  /** Is the ground to be drawn finer there? */
  isFine(x: number, z: number, margin: number) {
    const { a, l } = this.on(x, z);
    return this.offCrag(a, l) < FINE_M + margin;
  }
}

/** The route's faire: only the valley has one. */
export const faireFor = perRoute((route) => (route === worldRoads().roads.valley.route ? new Faire(route) : null));
