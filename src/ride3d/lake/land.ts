/**
 * The land inside and around the lake route: the lake's shore, the cliffs with the falls between them and the river
 * above, level ground for the town, and the beach. Its road is in game/lakeLoop.ts, and everything here is placed from
 * the same spots.
 *
 * No three.js here: the map on the ride screen draws the lake too, and the ground can be tested.
 */
import { smooth } from '../../game/ease';
import { FOOT, LAKE_AT, lakeD, SQUARE, TOP, TOWN } from '../../game/lakeLoop';
import { perRoute, routeAt, type Route, type RoutePoint } from '../../game/routes';
import { offLake, softMin, type Lake, type Water } from '../river';

/** the lake lies this far below the town's streets, and the quay's edge is this far from the middle of the road (m): low and near enough to look down from a bike on to the boats that lie there */
const QUAY_M = 0.85;
export const QUAY_OUT_M = 19.5;
/** half the width of the falls, and of the river above them (m) */
export const FALLS_HALF_M = 22;
/** the river runs this far below the road at the bridge, and rises this much for each meter upstream */
const RIVER_BELOW_M = 4;
const RIVER_SLOPE = 0.012;
/** how far upstream there is a river (m) */
const RIVER_M = 850;
/** in the world, where there's more to see from further off, it comes out of a lake up among the hills instead: how far upstream, how far along the road from the falls, and its size (m) */
const TARN = { up: 880, along: -130, r: 105 };
/** the hills stand back from that river and its lake over this distance (m) */
const DALE_M = 230;
/** the river's bed ends this far from the middle of the road, and its banks this far (m) */
const LIP_M = 9;
const BANKS_OUT_M = 24;
/** the cliffs rise from the water this far either way from the falls (m) */
const CLIFFS_M = 520;
/** the two arms of the town: the harbor street with the square at its end, and the promenade */
export const HARBOR = { x0: TOWN.from[0], x1: 2330, z0: -650, z1: TOWN.from[1] + QUAY_OUT_M };
export const PROMENADE = { x0: SQUARE.x0 - QUAY_OUT_M, x1: 2330, z0: HARBOR.z1, z1: TOWN.to[1] };
/** the paving stands this far above the ground in the town and across the road from the beach (m) */
const PAVED_M = 0.25;
/** the ground beside the road is this far under it (terrain.ts), and falls away from there where the shore is close */
const SHOULDER_M = 1.2;
const SHOULDER_OUT_M = 14;
const HILLSIDE = 0.62;
/** by the town the road is so low that the ground beside it would lie lower than the lake: it stays this much above that, but this far under the road (m) */
const DRY_M = 0.65;
const UNDER_ROAD_M = 0.3;
/** with the shore this close to a road no higher above the lake than this, the ground is one even slope down to it (m) */
const VIEW_M = 90;
const VIEW_HIGH_M = 14;
/** the lake's floor (m) */
const DEEP_M = 3.5;
/** the ground is as deep as that right up to the quay's wall, and this far in under the paving, or it would slope out through the wall and the water (m); less so toward both ends of the quay, over this distance (m) */
const UNDER_M = 6;
const QUAY_EASE_M = 10;
/** half the length of the beach, and of the row of hotels across the road from it (m) */
export const BEACH_HALF_M = 236;
export const HOTELS_HALF_M = 128;
/** half the length of the boardwalk, and where it runs, right of the road (m) */
export const BOARDWALK = { half: 225, from: 5.6, to: 10.6 };
/** where a crowd stands on paving or boards beside the road: from here to there off the middle of it, and so far under it (m). At the beach that's the front half of them, as others walk by behind it */
const CROWD = {
  town: { from: 4.8, to: 7, down: 0.06 },
  paving: { from: 6.2, to: 8.4, down: 0.1 },
  boards: { from: 6.2, to: 7.9, down: 0.1 },
};
/** the water park, next to the hotels and across from the end of the beach: how far along from the middle of that, how far left of the road, how big its paving is, and the level ground round its middle (m) */
export const PARK = { along: 186.5, out: 39, wide: 44, deep: 34, flat: 30 };
const PARK_EASE_M = 45;
/** the park's ground is this far under the road (m) */
const PARK_DOWN_M = 0.5;
/** its gate, from the middle of the beach: across from steps down to the sand (beach.ts) */
export const PARK_GATE = PARK.along + 14.5;
/** the sidewalk goes on from the hotels to here, from the middle of the beach (m) */
export const PARKSIDE_TO = PARK.along + PARK.wide / 2;
/** the ground is level with the road this far past the last hotel and past the park, and slopes away over the next (m) */
const LEVEL_PAST_M = 12;
const LEVEL_EASE_M = 50;
/** the water's edge at the beach, from the road (m) */
const BEACH_WIDE_M = 62;
/** along the clifftop it's straight down from this far from the road, so the falls are seen from it (m) */
const CLIFFTOP_M = 16;
/** no further from the shore than this is measured (m) */
const FAR_M = 160;
/** spatial hash cell for the shoreline (m) */
const CELL = 40;
const NONE: number[] = [];
/** points of the shoreline are no further apart than this (m) */
const SHORE_STEP_M = 14;

type NearRoad = { dist: number; roadY: number; right?: boolean };

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export class LakeLand {
  /** the height of the lake, and of the town's streets */
  readonly level: number;
  readonly townY: number;
  /** the height of the river at the top of the falls */
  readonly riverY: number;
  /** the water's edge, all the way round */
  readonly shoreline: [number, number][];
  /** how far upstream there is a river, and the lake it comes from, if that's anywhere */
  readonly riverM: number;
  readonly tarn: Lake | null = null;
  /** it's level from this far upstream on, where it leaves that lake (m) */
  private readonly levelFrom: number;
  readonly fallsD = LAKE_AT.falls;
  readonly beachD = LAKE_AT.beach;
  /** where the road crosses the falls, and at the middle of the beach, which it runs straight along */
  private falls: RoutePoint;
  private beach: RoutePoint;
  private park: { x: number; y: number; z: number };
  /** the pieces of the shoreline by the squares near enough to be measured from, and by the bands of z they cross */
  private around = new Map<number, number[]>();
  private bands = new Map<number, number[]>();
  /** the last answer of edge(): the ground asks about the same spot several times over */
  private last = { x: NaN, z: NaN, edge: 0 };
  private row = { z: NaN, at: [] as number[] };

  constructor(route: Route) {
    this.townY = routeAt(route, 0).y;
    this.level = this.townY - QUAY_M;
    this.falls = routeAt(route, this.fallsD);
    this.beach = routeAt(route, this.beachD);
    this.riverY = this.falls.y - RIVER_BELOW_M;
    // just into its lake, where it's still as narrow as the river
    this.riverM = route.id === 'world' ? TARN.up - TARN.r * 0.87 : RIVER_M;
    this.levelFrom = route.id === 'world' ? TARN.up - TARN.r * 1.3 : Infinity;
    if (route.id === 'world') {
      const { x, z, dx, dz } = this.falls;
      this.tarn = { x: x + dx * TARN.along + dz * TARN.up, z: z + dz * TARN.along - dx * TARN.up, r: TARN.r, level: this.riverHeight(TARN.up) };
    }
    const by = routeAt(route, this.beachD + PARK.along);
    this.park = { x: by.x + by.dz * PARK.out, y: by.y - PARK_DOWN_M, z: by.z - by.dx * PARK.out };
    this.shoreline = this.trace(route);
    const file = (to: Map<number, number[]>, key: number, i: number) => {
      const list = to.get(key);
      if (list) list.push(i);
      else to.set(key, [i]);
    };
    this.shoreline.forEach(([x, z], i) => {
      const [cx, cz] = [Math.floor(x / CELL), Math.floor(z / CELL)];
      for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++) file(this.around, this.key(cx + k, cz + j), i);
      const [, nz] = this.shoreline[(i + 1) % this.shoreline.length];
      for (let b = Math.floor(Math.min(z, nz) / CELL); b <= Math.floor(Math.max(z, nz) / CELL); b++) file(this.bands, b, i);
    });
  }

  /** The shore, a few dozen meters right of the road most of the way, with bays in it. */
  private trace(route: Route): [number, number][] {
    const pts: [number, number][] = [];
    const right = (d: number, l: number) => {
      const p = routeAt(route, d);
      pts.push([p.x - p.dz * l, p.z + p.dx * l]);
    };
    const winding = (d: number) => 33 + 9 * Math.sin(d / 310) + 5 * Math.sin(d / 97);
    const [quay, quayEnd, cliffs] = [lakeD(2200, -490), lakeD(2200, -110), lakeD(-2240, 625)];
    const { falls, beach, foot } = LAKE_AT;
    for (let d = quay; d < foot; d += 12) right(d, mix(QUAY_OUT_M, winding(d), smooth((d - quayEnd) / 200)));
    // the hillside under the zigzag stands back from the water a little
    pts.push([-1600, 700], [-1730, 712], [-1860, 690], [-1980, 640], [-2090, 570]);
    for (let d = cliffs + 70; d < falls + 40; d += 8) right(d, CLIFFTOP_M);
    for (let d = falls + 40; d < route.lengthM - 560; d += 12) {
      const off = mix(CLIFFTOP_M, winding(d) + 14, 1 - 0.3 * smooth((d - 9000) / 500));
      // further out where the road is high, with room for a hillside down from it
      const high = SHOULDER_OUT_M + 4 + (routeAt(route, d).y - this.level) / HILLSIDE;
      const slope = mix(CLIFFTOP_M, Math.max(off, high), smooth((d - falls - 30) / 330));
      right(d, mix(slope, BEACH_WIDE_M, smooth((310 - Math.abs(d - beach)) / 110)));
    }
    // the harbor's quay is straight
    pts.push([HARBOR.x0, HARBOR.z1], [PROMENADE.x0, HARBOR.z1]);
    return pts.flatMap(([x, z], i) => {
      const [nx, nz] = pts[(i + 1) % pts.length];
      const k = Math.max(1, Math.ceil(Math.hypot(nx - x, nz - z) / SHORE_STEP_M));
      return Array.from({ length: k }, (_, j) => [mix(x, nx, j / k), mix(z, nz, j / k)] as [number, number]);
    });
  }

  private key(a: number, b: number) {
    return (a + 5000) * 10007 + b + 5000;
  }

  private inside(x: number, z: number) {
    // the ground is worked out in rows of the same z
    if (this.row.z !== z) this.row = { z, at: this.crossings(z) };
    let within = false;
    for (const at of this.row.at) if (x < at) within = !within;
    return within;
  }

  /** where a line along x at z crosses the shore */
  private crossings(z: number) {
    const p = this.shoreline;
    const at: number[] = [];
    for (const i of this.bands.get(Math.floor(z / CELL)) ?? []) {
      const [ax, az] = p[i];
      const [bx, bz] = p[(i + 1) % p.length];
      if (az > z !== bz > z) at.push(((bx - ax) * (z - az)) / (bz - az) + ax);
    }
    return at;
  }

  /** How far from the lake's edge: negative in the water. Neither goes past FAR_M. */
  edge(x: number, z: number) {
    const { last } = this;
    if (last.x !== x || last.z !== z) {
      last.edge = this.findEdge(x, z);
      last.x = x;
      last.z = z;
    }
    return last.edge;
  }

  private piecesAround(x: number, z: number) {
    return this.around.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? NONE;
  }

  private findEdge(x: number, z: number) {
    const p = this.shoreline;
    let best2 = FAR_M ** 2;
    for (const k of this.piecesAround(x, z)) {
      const a = p[k];
      const b = p[k + 1 === p.length ? 0 : k + 1];
      const ex = b[0] - a[0];
      const ez = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1)));
      const d2 = (x - a[0] - ex * t) ** 2 + (z - a[1] - ez * t) ** 2;
      if (d2 < best2) best2 = d2;
    }
    const best = Math.sqrt(best2);
    return this.inside(x, z) ? -best : best;
  }

  /** A spot by the bridge over the falls: `up` meters upstream of it and `along` the road from its middle. */
  atFalls(x: number, z: number) {
    const { x: fx, z: fz, dx, dz } = this.falls;
    return { up: (x - fx) * dz - (z - fz) * dx, along: (x - fx) * dx + (z - fz) * dz };
  }

  private fromFalls(x: number, z: number) {
    return Math.hypot(x - this.falls.x, z - this.falls.z);
  }

  /** the middle of the river `up` meters upstream, along the road from the middle of the bridge */
  riverBend(up: number) {
    const wind = 40 * Math.sin(up / 130) * smooth(up / 160);
    return this.tarn ? mix(wind, TARN.along, smooth((up - 330) / 420)) : wind;
  }

  /** and that spot in the world */
  upstreamAt(up: number) {
    const { x, z, dx, dz } = this.falls;
    const along = this.riverBend(up);
    return { x: x + dx * along + dz * up, z: z + dz * along - dx * up };
  }

  riverHeight(up: number) {
    return this.riverY + Math.min(Math.max(0, up), this.levelFrom) * RIVER_SLOPE;
  }

  /** The river above the falls, and the lake it comes from: how far this spot is from the edge of either. */
  private upstream(x: number, z: number, up: number, along: number) {
    const river = Math.abs(along - this.riverBend(up)) - FALLS_HALF_M;
    if (!this.tarn) return river;
    return softMin(Math.max(river, up - TARN.up), offLake(this.tarn, x, z), 16);
  }

  /** A spot by the beach: `along` the road from its middle, `out` meters right of the road. */
  atBeach(x: number, z: number) {
    const { x: bx, z: bz, dx, dz } = this.beach;
    return { along: (x - bx) * dx + (z - bz) * dz, out: (z - bz) * dx - (x - bx) * dz };
  }

  /** How far outside the town's streets (m): 0 in them. */
  town(x: number, z: number) {
    return Math.min(...[HARBOR, PROMENADE].map(({ x0, x1, z0, z1 }) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1))));
  }

  /** up on the cliffs or below them, where there's rock rather than grass at the water's edge */
  isCliff(x: number, z: number) {
    return this.fromFalls(x, z) < CLIFFS_M;
  }

  /**
   * About how far inside the edge of the sand this is (m), and less than 0 outside it: it lies from under the boardwalk
   * on, and runs out in a wandering line at both ends of the beach, last along the water.
   */
  sand(x: number, z: number) {
    const { along, out } = this.atBeach(x, z);
    const wander = 4 * Math.sin(out * 0.17 + Math.sign(along) * 1.3) + 2 * Math.sin(out * 0.41);
    const end = BEACH_HALF_M - Math.max(0, 26 - out) * 1.2 + 12 * smooth((out - 34) / 26) + wander;
    // that edge is out of sight under the boardwalk, and has to stay there
    return Math.min(end - Math.abs(along), (out - BOARDWALK.from - 1.4) * 3, 90 - out);
  }

  isSand(x: number, z: number) {
    return this.sand(x, z) > 0;
  }

  /** Is there sand right up to the boardwalk here? Then the grass beside the road goes no further than that. */
  byBoardwalk(x: number, z: number) {
    const { along, out } = this.atBeach(x, z);
    return out > 0 && out < BOARDWALK.to && Math.abs(along) < BEACH_HALF_M - 22;
  }

  /** What a crowd beside the road has to stand on here, if there's paving or boards. */
  crowdAt(x: number, z: number) {
    if (this.town(x, z) <= 0) return CROWD.town;
    const { along, out } = this.atBeach(x, z);
    if (Math.abs(out) > BOARDWALK.to || along < -HOTELS_HALF_M || along > PARKSIDE_TO) return null;
    return out > 0 ? CROWD.boards : CROWD.paving;
  }

  /** The beach and the hotels across the road from it, and `margin` meters round them. */
  isResort(x: number, z: number, margin = 0) {
    const { along, out } = this.atBeach(x, z);
    if (out > 0) return out < 100 && Math.abs(along) < BEACH_HALF_M + 12 + margin;
    return out > -38 - margin && Math.abs(along) < HOTELS_HALF_M + 22 + margin;
  }

  /** The water park, its lawn and the sidewalk to it, and `margin` meters round them. */
  isParkside(x: number, z: number, margin = 0) {
    const { along, out } = this.atBeach(x, z);
    return out < -5 && out > -PARK.out - PARK.deep / 2 - margin && along > HOTELS_HALF_M && along < PARKSIDE_TO + margin;
  }

  /** the hillside the zigzag climbs, whose legs are only a cell or two of the ground apart */
  isZigzag(x: number, z: number) {
    return x > TOP[0] - 45 && x < FOOT[0] + 45 && z > FOOT[1] + 11 && z < TOP[1] + 40;
  }

  /** The nearest water, of the lake or of the river above the falls: null far from any. */
  water(x: number, z: number): Water | null {
    const { up, along } = this.atFalls(x, z);
    if (up > -8 && (this.tarn ? up < TARN.up + 400 && Math.abs(along) < 500 : up < RIVER_M && Math.abs(along) < 220)) {
      const water = { edge: this.upstream(x, z, up, along), level: this.riverHeight(up) };
      if (!this.tarn || water.edge < 200) return water;
    }
    const edge = this.edge(x, z);
    return edge < FAR_M - 1 ? { edge, level: this.level } : null;
  }

  /** Should the ground here be drawn finer than the rest? */
  isFine(x: number, z: number, margin: number) {
    const w = this.water(x, z);
    if (w && w.edge < 9 + margin && w.edge > -10 - margin) return true;
    const beach = this.atBeach(x, z);
    if (beach.out > BOARDWALK.to - margin && beach.out < 82 && Math.abs(beach.along) < 275) return true;
    if (this.isZigzag(x, z)) return true;
    const { up, along } = this.atFalls(x, z);
    if (Math.abs(along) < 75 && Math.abs(up) < 45) return true;
    if (this.fromFalls(x, z) > CLIFFS_M + 20) return false;
    const e = this.edge(x, z);
    return e < 66 && e > -14;
  }

  /** The height of the ground, where without any of this it would be `h`. `road` is the nearest road. */
  ground(x: number, z: number, h: number, road: NearRoad) {
    const town = this.town(x, z);
    if (town < 170) h = mix(h, this.townY - PAVED_M, 1 - smooth((town - 8) / 162));
    h = this.quayGround(x, z, this.beachGround(x, z, h, road));
    const park = Math.hypot(x - this.park.x, z - this.park.z);
    if (!road.right && park < PARK.flat + PARK_EASE_M) h = mix(h, this.park.y, (1 - smooth((park - PARK.flat) / PARK_EASE_M)) * smooth((road.dist - 9) / 8));
    return this.riverGround(x, z, h);
  }

  /** the bed of the harbor, which goes on under the edge of the paving: that hides it */
  private quayGround(x: number, z: number, h: number) {
    // how far out from the wall, and how far from the nearer end of it
    const out = Math.min(z - HARBOR.z1, PROMENADE.x0 - x);
    const along = Math.min(x - HARBOR.x0, PROMENADE.z1 - z);
    return along > 0 && out > -UNDER_M && this.edge(x, z) < UNDER_M ? mix(h, Math.min(h, this.level - DEEP_M), smooth(along / QUAY_EASE_M)) : h;
  }

  /** down to the shore, over cliffs, banks and the beach, and under the lake */
  private beachGround(x: number, z: number, h: number, road: NearRoad) {
    const land = this.shoreGround(x, z, h, road);
    const edge = this.edge(x, z);
    if (edge <= 0) return land;
    const dry = Math.max(land, Math.min(this.level + Math.min(edge * 0.3, DRY_M), road.roadY - UNDER_ROAD_M));
    const { along, out } = this.atBeach(x, z);
    const beach = this.beachShare(along, out);
    if (!beach) return dry;
    // the sand slopes down all the way from the road to the water, a little steeper toward that, so that all of it is in view
    const t = Math.min(1, edge / (edge + Math.max(0, out - SHOULDER_OUT_M)));
    return mix(dry, this.level + (road.roadY - SHOULDER_M - this.level) * (1 - (1 - t) ** 1.5), beach);
  }

  /** how much of a beach it is: all of it in front of the hotels, and none from a little past them */
  private beachShare(along: number, out: number) {
    return out > 0 && out < FAR_M ? smooth((BEACH_HALF_M + 54 - Math.abs(along)) / 60) : 0;
  }

  private shoreGround(x: number, z: number, h: number, road: NearRoad) {
    const { along, out } = this.atBeach(x, z);
    // level ground for the hotels, and on to the end of the water park
    const past = along > 0 ? along - PARKSIDE_TO : -along - HOTELS_HALF_M;
    if (out < 0 && out > -90) h = mix(h, road.roadY - PAVED_M, smooth((LEVEL_PAST_M + LEVEL_EASE_M - past) / LEVEL_EASE_M) * (1 - smooth((-out - 36) / 50)));
    const beach = this.beachShare(along, out);
    const edge = this.edge(x, z);
    if (edge < 0) return this.level + Math.max(-DEEP_M, edge * mix(0.3, 0.08, beach));
    if (edge >= FAR_M - 1) return h;
    // sheer by the falls, less so further from them
    const [cliff, sheer] = [smooth((CLIFFS_M - this.fromFalls(x, z)) / 180), smooth((70 - this.fromFalls(x, z)) / 30)];
    const slope = mix(0.45, 0.1, beach) + 2.6 * cliff + 40 * sheer;
    const shore = this.level + Math.min(edge * 0.3, 0.9) + Math.max(0, edge - 3) * slope;
    // steeper further up, to be above the hills as they'd be anyway before FAR_M
    const bank = Math.min(h, shore + Math.max(0, edge - 70) * 0.3);
    // the road's own shoulder is never cut away, and a hillside runs down from it
    const shoulder = road.roadY - SHOULDER_M - Math.max(0, road.dist - SHOULDER_OUT_M) * (HILLSIDE + 1.2 * cliff + 60 * sheer);
    const land = Math.min(h, Math.max(bank, shoulder));
    // nothing rises between the road and the water: the shore and what stands on it stay in view
    const gap = road.dist + edge;
    const open = road.right ? smooth((VIEW_M - gap) / 30) * smooth((VIEW_HIGH_M - road.roadY + this.level) / 5) * smooth((this.town(x, z) - 10) / 50) * (1 - beach) * (1 - cliff) : 0;
    if (!open || road.dist <= SHOULDER_OUT_M) return land;
    const t = Math.min(1, (road.dist - SHOULDER_OUT_M) / Math.max(1, gap - SHOULDER_OUT_M - 3));
    const even = mix(road.roadY - SHOULDER_M, this.level + 0.9, t);
    return land > even ? mix(land, even, open) : land;
  }

  /** the valley the river comes down, and the gap it falls through */
  private riverGround(x: number, z: number, h: number) {
    const { up, along } = this.atFalls(x, z);
    // its banks run right out to the edge of the cliff
    if (up < -BANKS_OUT_M || (this.tarn ? up > TARN.up + 400 || Math.abs(along) > 500 : up > RIVER_M || Math.abs(along) > 260)) return h;
    const edge = this.upstream(x, z, up, along);
    // the rock drops away behind the falling water, or it would stick out through it
    if (up < -LIP_M && edge < 1) return Math.min(h, this.level - 1);
    const bank = edge < 0 ? Math.max(-1.4, edge * 0.6) : edge * mix(0.9, 0.35, smooth(up / 40));
    if (this.tarn) return mix(h, Math.min(h, this.riverHeight(up) + bank), smooth((DALE_M - edge) / 110));
    return mix(h, Math.min(h, this.riverHeight(up) + bank), smooth((RIVER_M - up) / 350) * smooth((260 - Math.abs(along)) / 110));
  }

  /** No grass or flowers grow in the town, on the sand, or by the falls. */
  noGrass(x: number, z: number) {
    const { up, along } = this.atFalls(x, z);
    if (Math.abs(along) < 66 && up > -40 && up < 26) return true;
    return this.town(x, z) < 28 || (Math.abs(this.atBeach(x, z).out) > 5 && this.isResort(x, z));
  }

  /** Nor any trees, nor on the clifftop or the zigzag, so both can be seen from across the lake. `luck` is random, 0…1. */
  noTrees(x: number, z: number, luck: number) {
    if (this.noGrass(x, z) || this.isResort(x, z, 8)) return true;
    if (x < FOOT[0] + 90 && x > TOP[0] - 90 && z > 690 && z < TOP[1] + 14) return z > 840 || luck < 0.9;
    return this.fromFalls(x, z) < CLIFFS_M + 100 && this.edge(x, z) < 34;
  }
}

/** The route's lake, if it goes round one. */
export const lakeFor = perRoute((route) => (route.land === 'lake' && !route.link ? new LakeLand(route) : null));
