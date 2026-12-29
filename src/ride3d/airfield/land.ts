/**
 * The airfield by Hollowbrook's middle station: where everything on it is, and the ground leveled for it. The road is dead
 * straight there, so it has a frame of its own: `a` meters on along the road from where the way to the station comes out, and
 * `l` to the right of it. No three.js here, so that where it lies can be tested.
 */
import { perRoute, routeAt, type Route } from '../../game/routes';
import { railFor } from '../rail';

/** a rectangle on it, along the road and out from it (m) */
export interface Area {
  from: number;
  to: number;
  near: number;
  far: number;
}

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

/** what stands nearer to the road than this doesn't hide it: the grass of the verge (m from the middle of the road) */
const BESIDE_M = 6;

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

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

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

export class Airfield {
  private x: number;
  private z: number;
  readonly dx: number;
  readonly dz: number;
  /** the road's height there */
  private roadY: number;
  readonly outline: Oblong;

  /** `d` is where along its road it begins to count from */
  constructor(
    route: Route,
    readonly d: number,
  ) {
    const p = routeAt(route, d);
    [this.x, this.z, this.roadY] = [p.x, p.z, p.y];
    const { x, z } = routeAt(route, d + FIELD.to);
    const long = Math.hypot(x - p.x, z - p.z);
    [this.dx, this.dz] = [(x - p.x) / long, (z - p.z) / long];
    this.outline = { ...this.at((FIELD.from + FIELD.to) / 2, (FIELD.near + FIELD.far) / 2), dx: this.dx, dz: this.dz, long: (FIELD.to - FIELD.from) / 2, wide: (FIELD.far - FIELD.near) / 2 };
  }

  /** where in the world a spot on it is */
  at(a: number, l: number) {
    return { x: this.x + this.dx * a - this.dz * l, z: this.z + this.dz * a + this.dx * l };
  }

  /** the same the other way round */
  on(x: number, z: number) {
    const [ex, ez] = [x - this.x, z - this.z];
    return { a: ex * this.dx + ez * this.dz, l: ez * this.dx - ex * this.dz };
  }

  /** Is a spot on its lawn, where no tall grass grows? */
  isMown(x: number, z: number) {
    return offOblong(this.outline, x, z) < 0;
  }

  /** Is a spot on its ground, or between that and the road, or within `margin` of either? */
  keeps(x: number, z: number, margin = 0) {
    const { a, l } = this.on(x, z);
    return a > FIELD.from - margin && a < FIELD.to + margin && l > BESIDE_M - margin && l < FIELD.far + margin;
  }

  /** it as a landmark (landmarkPlan.ts), with its front to the road */
  place() {
    const { x, z, long, wide } = this.outline;
    return { x, z, y: this.levelAt((FIELD.near + FIELD.far) / 2), rot: Math.atan2(this.dz, -this.dx), r: Math.hypot(long, wide), d: this.d + (FIELD.from + FIELD.to) / 2, outline: this.outline };
  }

  /** how high its level ground is, so far from the road */
  levelAt(l: number) {
    return this.roadY - LEVEL.down + (l - LEVEL.at) * LEVEL.rise;
  }

  /** The ground at a spot in the world, where it was `h`. */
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
