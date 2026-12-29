/**
 * The stone circle in Willow Valley: where all of it is, and the ground shaped for it. It stands on a low mound by a bend, where
 * you ride straight at it before the road turns away. `a` is counted along the road from beside it, and `l` to the right of
 * that (lot.ts). No three.js here, so that where it lies can be tested.
 */
import { smooth } from '../../game/ease';
import { perRoute, type Route } from '../../game/routes';
import { worldRoads } from '../../game/world/roads';
import { Lot, type Area } from '../lot';

/** where along the valley's road `a` begins to count, and how far on from there it's straight (m) */
const FROM_D = 5500;
const STRAIGHT_M = 140;

/** the ground it keeps to itself */
export const GROUNDS: Area = { from: -45, to: 80, near: 10, far: 78 };
/** the middle of the ring, and how far round that the outer stones stand (m) */
export const RING = { a: 22, l: 38, r: 12.4 };
/** it opens toward who comes along the road: a step that way, along the road and out from it. The avenue leads there */
export const OPENS = { a: -0.9, l: -0.436 };
/** the stones along the avenue: from so far from the middle to so far, in pairs this far apart, this far to each side (m) */
export const AVENUE = { from: 19, to: 47, every: 5.5, half: 3.5 };
/** burial mounds: their middles, how wide they are round that, and how high (m) */
export const BARROWS = [
  { a: 64, l: 55, r: 10, up: 3.7 },
  { a: -19, l: 60, r: 9, up: 3.3 },
];
/** a tomb older still: a great flat stone on three others */
export const DOLMEN = { a: 56, l: 24 };

/** its mound is so much higher than the road, level this far round the middle, and goes over into the land in so much more (m) */
const UP_M = 1.3;
const LEVEL_M = 15.5;
const EASE_M = 14;
/** the land's own again between these, where the verge ends (m) */
const FRONT_M = [9, 14.5];
/** where the ground's drawn finer, this far round the ring and the mounds (m) */
const FINE_M = 6;
/** no tall grass inside of the ring, nor this near the avenue's middle (m) */
const MOWN = { ring: 17, way: 1.6 };
/** you see it from here on, before the bend, and nothing's to stand before it by so much to the right of that line (m) */
const SEEN_FROM = { a: -120, l: -22 };
const OPEN_M = 9;
/** how far left of the frame's own line the road is before the bend, for each meter back, squared */
const BEND = 0.00155;

export class Henge extends Lot {
  constructor(route: Route) {
    super(route, FROM_D, 1, GROUNDS, STRAIGHT_M);
  }

  levelAt() {
    return this.roadY + UP_M;
  }

  /** a spot so far out from the middle of the ring, toward its open side, and so far to the right of that as you go out */
  out(far: number, right = 0) {
    return { a: RING.a + OPENS.a * far + OPENS.l * right, l: RING.l + OPENS.l * far - OPENS.a * right };
  }

  /** how far a spot is from the middle of the ring (m) */
  offRing(a: number, l: number) {
    return Math.hypot(a - RING.a, l - RING.l);
  }

  keeps(x: number, z: number, margin = 0) {
    return super.keeps(x, z, margin) || this.isBefore(x, z, margin);
  }

  /** Is a spot between the road and the ring, for who comes up to the bend? */
  private isBefore(x: number, z: number, margin: number) {
    const { a, l } = this.on(x, z);
    if (a < SEEN_FROM.a - margin || a > GROUNDS.from) return false;
    const sight = SEEN_FROM.l + ((a - SEEN_FROM.a) * (RING.l - SEEN_FROM.l)) / (RING.a - SEEN_FROM.a);
    return l > 6 - BEND * a * a - margin && l < sight + OPEN_M + margin;
  }

  isMown(x: number, z: number) {
    const { a, l } = this.on(x, z);
    if (this.offRing(a, l) < MOWN.ring) return true;
    const [ea, el] = [a - RING.a, l - RING.l];
    return ea * OPENS.a + el * OPENS.l > 0 && Math.abs(ea * OPENS.l - el * OPENS.a) < MOWN.way;
  }

  ground(x: number, z: number, h: number) {
    const { a, l } = this.on(x, z);
    if (l < FRONT_M[0] || l > GROUNDS.far + EASE_M || a < GROUNDS.from - EASE_M || a > GROUNDS.to + EASE_M) return h;
    const raised = (this.levelAt() - h) * (1 - smooth((this.offRing(a, l) - LEVEL_M) / EASE_M));
    h += raised * smooth((l - FRONT_M[0]) / (FRONT_M[1] - FRONT_M[0]));
    for (const o of BARROWS) {
      const t = ((a - o.a) ** 2 + (l - o.l) ** 2) / o.r ** 2;
      if (t < 1) h += o.up * (1 - t) ** 1.3;
    }
    return h;
  }

  isFine(x: number, z: number, margin: number) {
    const { a, l } = this.on(x, z);
    return this.offRing(a, l) < LEVEL_M + EASE_M + margin || BARROWS.some((o) => Math.hypot(a - o.a, l - o.l) < o.r + FINE_M + margin);
  }
}

/** The route's stone circle: only the valley has one. */
export const hengeFor = perRoute((route) => (route === worldRoads().roads.valley.route ? new Henge(route) : null));
