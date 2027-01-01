/**
 * The mountain Emberwood's road goes over: the slopes its switchbacks climb, the gorge it crosses, the open valley below
 * them, and the ski village at the top with its slopes. Its road is in game/emberLoop.ts, and everything here is placed
 * from the same spots.
 *
 * No three.js here, so the ground can be tested.
 */
import { smooth } from '../../game/ease';
import { DESCENT, EMBER_AT, EMBER_LINE, emberD, LOWER, switchbacksUp, toSwitchbacks, UPPER, type Switchbacks } from '../../game/emberLoop';
import { resample } from '../../game/roadLine';
import { perRoute, routeAt, type Route, type RoutePoint } from '../../game/routes';
import { fromEmber, toEmber } from '../../game/world/roads';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** half the width of the gorge's stream, and how far its bed is below the road at the bridge (m) */
export const STREAM_HALF_M = 3.2;
export const GORGE_DEEP_M = 25;
/** its sides go up this steeply (m per m) */
const GORGE_SIDE = 1.25;
/** the waterfall at the head of it: how far up from the road, and how high (m) */
export const FALL_UP_M = 62;
export const FALL_HIGH_M = 22;
/** the stream drops this much for each meter along it */
export const STREAM_SLOPE = 0.16;
/** the gorge ends this far up from the road and down from it (m) */
const GORGE_UP_M = 330;
const GORGE_DOWN_M = 300;

/** the village: half its length along the road, and how far out from the road its ground is level (m) */
export const VILLAGE_HALF_M = 270;
const VILLAGE_WIDE_M = 78;
/** the ground there is this far under the road (m) */
const VILLAGE_DOWN_M = 0.9;

/** the ski slope, left of the road through the village: its width, and where it starts and ends, from the road (m) */
export const PISTE = { from: -190, to: 90, foot: 84, top: 560, slope: 0.27 };

/** Inside the loop there's an open valley to look out over: this share of the hills' height is left there */
const OPEN_HILLS = 0.2;
/** and this much of its height above the valley floor, reached this far from the road (m) */
const VALLEY_SHARE = 0.36;
const VALLEY_FROM_M = 16;
const VALLEY_OUT_M = 520;
/** beside the high road there's a drop of this much, over this far (m) */
const EDGE_M = 24;
const EDGE_OUT_M = 75;
/** The road back down winds over an even slope: neither the hills nor the open valley begin until this far from it (m) */
const DESCENT_OUT_M = 220;
/** the loop's outline is taken this often (m) */
const OUTLINE_M = 60;

/** stone huts above the trees: along the road, and how far from it (right is +) */
export const HUTS: [d: number, l: number][] = [[6330, 24], [6640, -27], [8060, 25], [8420, -30], [9900, 27]];
/** each keeps this much ground clear, and the way to it from the road (m) */
const HUT_R_M = 12;

export class EmberLand {
  /** where the road crosses the gorge, and the middle of the village on it */
  readonly gorgeD = emberD(20, -693);
  readonly villageD = EMBER_AT.top + 250;
  /** the height of the village's streets */
  readonly villageY: number;
  /** and of the valley floor */
  private floorY: number;
  private outline: { xs: Float32Array; zs: Float32Array };
  /** outside this there's no need to look whether a spot is inside the loop */
  private reach: { x0: number; x1: number; z0: number; z1: number };
  /** in the world the mountain is turned round and stands elsewhere (game/world/roads.ts) */
  private moved: boolean;
  private huts: { x: number; z: number }[];
  private gorge: RoutePoint;
  private village: RoutePoint;

  constructor(route: Route) {
    this.gorge = routeAt(route, this.gorgeD);
    this.village = routeAt(route, this.villageD);
    this.villageY = this.village.y;
    this.floorY = route.minY - 4;
    this.huts = HUTS.flatMap(([d, l]) =>
      [[d, l], [d - 10, l * 0.55]].map(([at, off]) => {
        const p = routeAt(route, at);
        return { x: p.x - p.dz * off, z: p.z + p.dx * off };
      }),
    );
    this.moved = route.id === 'world';
    const { xs, zs } = resample(EMBER_LINE, Math.round(EMBER_LINE.lengthM / OUTLINE_M));
    if (this.moved) xs.forEach((x, i) => ([xs[i], zs[i]] = fromEmber(x, zs[i])));
    this.outline = { xs, zs };
    this.reach = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
  }

  /** Where a spot given as on Emberwood's own route (emberLoop.ts) is. */
  place(x: number, z: number): [number, number] {
    return this.moved ? fromEmber(x, z) : [x, z];
  }

  /** A spot by the bridge: `along` the road from its middle, and `up` the stream. */
  atGorge(x: number, z: number) {
    const { x: gx, z: gz, dx, dz } = this.gorge;
    return { along: (x - gx) * dx + (z - gz) * dz, up: (x - gx) * dz - (z - gz) * dx };
  }
  fromGorge(along: number, up: number) {
    const { x, z, dx, dz } = this.gorge;
    return { x: x + dx * along + dz * up, z: z + dz * along - dx * up };
  }

  /** the middle of the stream `up` meters from the road, along the road from the middle of the bridge */
  streamBend(up: number) {
    return 14 * Math.sin(up / 60) * smooth((Math.abs(up) - 15) / 60);
  }

  /** how high its bed is */
  streamBed(up: number) {
    return this.gorge.y - GORGE_DEEP_M + up * STREAM_SLOPE + (up > FALL_UP_M ? FALL_HIGH_M : 0);
  }

  /** A spot by the village: `along` the road from its middle, and `out` to the right of it. */
  atVillage(x: number, z: number) {
    const { x: vx, z: vz, dx, dz } = this.village;
    return { along: (x - vx) * dx + (z - vz) * dz, out: (z - vz) * dx - (x - vx) * dz };
  }
  fromVillage(along: number, out: number) {
    const { x, z, dx, dz } = this.village;
    return { x: x + dx * along - dz * out, z: z + dz * along + dx * out };
  }

  /** how high the ski slope is, `up` meters from the road */
  pisteY(up: number) {
    const over = Math.max(0, up - PISTE.foot);
    // easing out of the flat at the bottom
    return this.villageY - VILLAGE_DOWN_M + PISTE.slope * (over - 40 * (1 - Math.exp(-over / 40)));
  }

  /** How far outside the ski slope (m): negative on it. */
  piste(x: number, z: number) {
    const { along, out } = this.atVillage(x, z);
    return Math.max(PISTE.from - along, along - PISTE.to, PISTE.foot + out, -out - PISTE.top);
  }

  /** How far outside the village (m): 0 in it. */
  fromTown(x: number, z: number) {
    const { along, out } = this.atVillage(x, z);
    return Math.hypot(Math.max(0, Math.abs(along) - VILLAGE_HALF_M), Math.max(0, Math.abs(out) - VILLAGE_WIDE_M));
  }

  /** the slope a set of switchbacks climbs, and `margin` meters round it */
  isZigzag(x: number, z: number, margin = 0) {
    return [LOWER, UPPER].some((s) => this.inSwitchbacks(s, x, z, margin));
  }

  private inSwitchbacks(s: Switchbacks, x: number, z: number, margin: number) {
    const { along, up } = toSwitchbacks(s, ...(this.moved ? toEmber(x, z) : ([x, z] as const)));
    return along > -45 - margin && along < s.legM + 45 + margin && up > 4 - margin && up < switchbacksUp(s) + 14 + margin;
  }

  /** in the gorge, as far as its sides go up */
  isGorge(x: number, z: number, margin = 0) {
    const { along, up } = this.atGorge(x, z);
    return up > -GORGE_DOWN_M && up < GORGE_UP_M && Math.abs(along - this.streamBend(up)) < 26 + margin;
  }

  /** Should the ground here be drawn finer than the rest? */
  isFine(x: number, z: number, margin: number) {
    if (this.isZigzag(x, z)) return true;
    const { along, up } = this.atGorge(x, z);
    return up > -150 - margin && up < 130 + margin && Math.abs(along - this.streamBend(up)) < 32 + margin;
  }

  /** is it inside the loop? */
  private inside(x: number, z: number) {
    const { x0, x1, z0, z1 } = this.reach;
    if (x < x0 || x > x1 || z < z0 || z > z1) return false;
    // the ground is worked out in rows of the same z
    if (this.row.z !== z) this.row = { z, at: this.crossings(z) };
    let within = false;
    for (const at of this.row.at) if (x < at) within = !within;
    return within;
  }
  private row: { z: number; at: number[] } = { z: NaN, at: [] };

  /** where a line along x at z crosses the loop */
  private crossings(z: number) {
    const { xs, zs } = this.outline;
    const at: number[] = [];
    for (let i = 0, j = xs.length - 1; i < xs.length; j = i++) if (zs[i] > z !== zs[j] > z) at.push(((xs[j] - xs[i]) * (z - zs[i])) / (zs[j] - zs[i]) + xs[i]);
    return at;
  }

  /** 1 on the slope that the road winds down, and 0 well away from it */
  private onDescent(x: number, z: number) {
    const [ex, ez] = this.moved ? toEmber(x, z) : [x, z];
    const { x0, x1, z0, z1 } = DESCENT;
    const off = Math.hypot(Math.max(0, x0 - ex, ex - x1), Math.max(0, z0 - ez, ez - z1));
    return off < DESCENT_OUT_M ? 1 - smooth(off / DESCENT_OUT_M) : 0;
  }

  /** the share of the hills' height there is here (they begin beside the road, so it can change from one side to the other) */
  hills(x: number, z: number) {
    return this.inside(x, z) ? OPEN_HILLS : mix(1, OPEN_HILLS, this.onDescent(x, z));
  }

  /** The height of the ground, where without any of this it would be `h`. `dist` is how far the nearest road is. */
  ground(x: number, z: number, h: number, dist: number) {
    // down from the road to the valley floor
    if (dist > VALLEY_FROM_M && h > this.floorY && this.inside(x, z)) {
      const high = h - this.floorY;
      // the higher the road, the more sharply it falls away right beside it
      const edge = EDGE_M * smooth((high - 25) / 90) * smooth((dist - VALLEY_FROM_M) / EDGE_OUT_M);
      const open = this.floorY + (high - edge) * mix(1, VALLEY_SHARE, smooth((dist - VALLEY_FROM_M) / VALLEY_OUT_M));
      h = mix(open, h, this.onDescent(x, z));
    }
    const v = this.atVillage(x, z);
    if (Math.abs(v.along) < 700 && Math.abs(v.out) < 900) {
      // the slope first, blending into the mountain round it, then the level ground at its foot
      const off = Math.max(PISTE.from - v.along, v.along - PISTE.to, 0);
      const w = (1 - smooth((off - 10) / 130)) * smooth((-v.out - PISTE.foot + 40) / 60) * (1 - smooth((-v.out - PISTE.top) / 220));
      h = mix(h, this.pisteY(-v.out), w);
      const flat = (1 - smooth((Math.abs(v.along) - VILLAGE_HALF_M) / 90)) * (1 - smooth((Math.abs(v.out) - VILLAGE_WIDE_M) / (v.out > 0 ? 240 : 60)));
      h = mix(h, this.villageY - VILLAGE_DOWN_M, v.out > 0 ? flat : flat * (1 - w));
    }
    const { along, up } = this.atGorge(x, z);
    if (up > -GORGE_DOWN_M && up < GORGE_UP_M && Math.abs(along) < 140) {
      const edge = Math.max(0, Math.abs(along - this.streamBend(up)) - STREAM_HALF_M);
      // above the waterfall it runs over a rise in the ground, not through a gorge
      const above = smooth((up - FALL_UP_M + 1) / 3);
      const rise = this.streamBed(up) + 1.4 - Math.max(0, edge - 9) * 0.45;
      h += Math.max(0, rise - h) * above * smooth((GORGE_UP_M - up) / 90);
      const cut = this.streamBed(up) - 0.8 + edge * mix(GORGE_SIDE, 0.7, above);
      const w = smooth((GORGE_UP_M - up) / 120) * smooth((GORGE_DOWN_M + up) / 170);
      h = mix(h, Math.min(h, cut), w);
    }
    return h;
  }

  /** No grass, trees, rocks or landmarks: in the gorge's stream, by the huts, in the village and on the ski slope. */
  isKept(x: number, z: number, margin = 0) {
    if (this.piste(x, z) < 12 + margin || this.fromTown(x, z) < 4 + margin) return true;
    if (this.huts.some((p) => Math.hypot(p.x - x, p.z - z) < HUT_R_M + margin)) return true;
    const { along, up } = this.atGorge(x, z);
    return up > -GORGE_DOWN_M && up < GORGE_UP_M && Math.abs(along - this.streamBend(up)) < (Math.abs(up) < 110 ? 27 : 9) + margin;
  }

  /** Nor many trees between the legs of the switchbacks, so the road shows above and below. `luck` is random, 0…1. */
  noTrees(x: number, z: number, luck: number) {
    return this.isKept(x, z) || (this.isZigzag(x, z, 12) && luck < 0.86);
  }
}

/** The woods are thickest here: up to where the trees thin out, and on the way down, by distance along the loop (m) */
export const WOODS_AT: [number, number][] = [
  [EMBER_AT.foot - 700, 6500],
  [10_700, 14_500],
];

/** The route's mountain, if it's this one. */
export const emberFor = perRoute((route) => (route.land === 'emberwood' && !route.link ? new EmberLand(route) : null));
