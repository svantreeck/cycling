/**
 * A lot: land beside a straight stretch of road that a scene of its own stands on, such as the airfield or the castle's faire. It
 * has a frame of its own: `a` meters on along the road from where it begins to count, and `l` out from it, on the lot's side.
 * No three.js here, so that where things lie can be tested.
 */
import { routeAt, type Route } from '../game/routes';

/** a rectangle on it, along the road and out from it (m) */
export interface Area {
  from: number;
  to: number;
  near: number;
  far: number;
}

/** An oblong piece of land: its middle, the way its long sides go, and half its length and width (m). */
export interface Oblong {
  x: number;
  z: number;
  dx: number;
  dz: number;
  long: number;
  wide: number;
}
/** How far from it a spot is: less than 0 is on it (m). */
export function offOblong(o: Oblong, x: number, z: number) {
  const [ex, ez] = [x - o.x, z - o.z];
  const u = Math.abs(ex * o.dx + ez * o.dz) - o.long;
  const v = Math.abs(ez * o.dx - ex * o.dz) - o.wide;
  return u > 0 && v > 0 ? Math.sqrt(u * u + v * v) : Math.max(u, v);
}

/** Spots all along its edge, no more than 10 m apart. */
export const edgeOf = (o: Oblong) =>
  [-1, 1].flatMap((e) => {
    const spot = (u: number, v: number) => ({ x: o.x + o.dx * u - o.dz * v, z: o.z + o.dz * u + o.dx * v });
    const along = (half: number, at: (t: number) => { x: number; z: number }) => Array.from({ length: Math.ceil(half / 5) + 1 }, (_, i, all = Math.ceil(half / 5)) => at(((2 * i) / all - 1) * half));
    return [...along(o.long, (t) => spot(t, e * o.wide)), ...along(o.wide, (t) => spot(e * o.long, t))];
  });

/** what stands nearer to the road than this doesn't hide it: the grass of the verge (m from the middle of the road) */
const BESIDE_M = 6;

export abstract class Lot {
  protected x: number;
  protected z: number;
  /** the way the road goes there */
  readonly dx: number;
  readonly dz: number;
  /** the road's height where it begins to count */
  protected roadY: number;
  readonly outline: Oblong;

  /** `d` is where along its road it begins to count from, `side` is 1 on the right of that, and `field` is what it keeps to itself. Its frame lies along the road as far as `straight` (m) */
  constructor(
    readonly route: Route,
    readonly d: number,
    readonly side: 1 | -1,
    readonly field: Area,
    straight = field.to,
  ) {
    const p = routeAt(route, d);
    [this.x, this.z, this.roadY] = [p.x, p.z, p.y];
    const { x, z } = routeAt(route, d + straight);
    const long = Math.hypot(x - p.x, z - p.z);
    [this.dx, this.dz] = [(x - p.x) / long, (z - p.z) / long];
    const { from, to, near, far } = field;
    this.outline = { ...this.at((from + to) / 2, (near + far) / 2), dx: this.dx, dz: this.dz, long: (to - from) / 2, wide: (far - near) / 2 };
  }

  /** where in the world a spot on it is */
  at(a: number, l: number) {
    return this.into({ x: 0, z: 0 }, a, l);
  }
  /** the same, written into `to`: for what moves */
  into(to: { x: number; z: number }, a: number, l: number) {
    const out = l * this.side;
    to.x = this.x + this.dx * a - this.dz * out;
    to.z = this.z + this.dz * a + this.dx * out;
    return to;
  }

  /** the same the other way round */
  on(x: number, z: number) {
    const [ex, ez] = [x - this.x, z - this.z];
    return { a: ex * this.dx + ez * this.dz, l: (ez * this.dx - ex * this.dz) * this.side };
  }

  /** Is a spot on its ground, or between that and the road, or within `margin` of either? */
  keeps(x: number, z: number, margin = 0) {
    const { a, l } = this.on(x, z);
    const { from, to, far } = this.field;
    return a > from - margin && a < to + margin && l > BESIDE_M - margin && l < far + margin;
  }

  /** Is a spot where no tall grass grows? */
  isMown(x: number, z: number) {
    return offOblong(this.outline, x, z) < 0;
  }

  /** Is the ground to be drawn finer there? */
  isFine(_x: number, _z: number, _margin: number) {
    return false;
  }

  /** how high its ground is at a spot on it */
  abstract levelAt(l: number, a?: number): number;

  /** it as a landmark (landmarkPlan.ts), with its front to the road */
  place() {
    const { x, z, long, wide } = this.outline;
    const { from, to, near, far } = this.field;
    return { x, z, y: this.levelAt((near + far) / 2, (from + to) / 2), rot: this.facing, r: Math.hypot(long, wide), d: this.d + (from + to) / 2, outline: this.outline };
  }

  /** the turn of what looks at the road from there */
  get facing() {
    return Math.atan2(this.dz * this.side, -this.dx * this.side);
  }

  /** the same, turned by `way` from there: more is the way you ride (rad) */
  turn(way: number) {
    return this.facing - way * this.side;
  }

  /** The ground at a spot in the world, where it was `h`. */
  abstract ground(x: number, z: number, h: number): number;
}
