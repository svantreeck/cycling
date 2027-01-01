/**
 * The land Jadewater's road goes through (game/jadeLoop.ts): level ground for the lantern street, the pandas, the temple,
 * the ninjas' camp, the rice paddies and the palace, and the river, which comes down the mountain (stream.ts), goes under
 * the road, widens into a pond, runs on along the palace as its moat and ends in another pond behind that.
 *
 * No three.js here, so the ground can be tested.
 */
import { smooth } from '../../game/ease';
import { JADE_AT } from '../../game/jadeLoop';
import { lapPos, perRoute, routeAt, type Route, type RoutePoint } from '../../game/routes';
import { offLake, softMin, type Water } from '../river';
import { Stream } from './stream';

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** A piece of level ground beside the road, or across it. */
interface SiteDef {
  /** the middle of it: along the road, and how far right of it (m) */
  d: number;
  out: number;
  /** half its size along the road and away from it, and how far above the road it lies (m) */
  along: number;
  deep: number;
  up: number;
  /** it eases back into the ground round it over this far (m) */
  ease: number;
}
const { top, camp, bridge, palace } = JADE_AT;
export const SITES = {
  street: { d: 255, out: 0, along: 265, deep: 48, up: -0.25, ease: 70 },
  grove: { d: 1010, out: 33, along: 27, deep: 18, up: -0.7, ease: 40 },
  glade: { d: 1590, out: -34, along: 30, deep: 19, up: -0.7, ease: 40 },
  shrine: { d: 2700, out: 32, along: 11, deep: 11, up: -0.2, ease: 28 },
  temple: { d: top + 170, out: -76, along: 60, deep: 42, up: 3.2, ease: 60 },
  lookout: { d: top + 160, out: 31, along: 34, deep: 15, up: -0.3, ease: 45 },
  camp: { d: camp, out: -45, along: 44, deep: 30, up: -0.6, ease: 55 },
  range: { d: camp - 60, out: 36, along: 30, deep: 20, up: -0.7, ease: 45 },
  drill: { d: 4900, out: 35, along: 46, deep: 16, up: -0.6, ease: 45 },
  paddies: { d: 5310, out: -54, along: 66, deep: 36, up: -1.1, ease: 45 },
  palace: { d: palace, out: 141, along: 168, deep: 88, up: 0.5, ease: 60 },
  tea: { d: 7390, out: 40, along: 34, deep: 22, up: -0.6, ease: 45 },
  koi: { d: 7930, out: 45, along: 33, deep: 25, up: -0.6, ease: 45 },
  streamers: { d: 8440, out: -33, along: 37, deep: 17, up: -0.6, ease: 45 },
  spring: { d: 8960, out: 41, along: 30, deep: 21, up: -0.5, ease: 45 },
} satisfies Record<string, SiteDef>;
export type SiteId = keyof typeof SITES;

/** the parts of the loop, by what grows there and stands beside the road */
export type JadePart = 'street' | 'bamboo' | 'temple' | 'pines' | 'water' | 'tea';
const PARTS: [number, JadePart][] = [[560, 'street'], [2180, 'bamboo'], [top + 420, 'temple'], [5000, 'pines'], [palace + 330, 'water'], [9250, 'tea'], [Infinity, 'street']];

/** where ninjas watch who comes through the pines: along the road, and how far right of it (m) */
export const WATCHERS: [number, number][] = [[3745, 13], [3800, -12], [3862, 15], [3925, -14], [3990, 11.5], [4035, -16], [4090, 14], [4150, -12.5], [4215, 13], [4640, -13], [4700, 14]];

/** Where three of them dash across it, each a little further on than the last (m along it, and right of it). They come out from behind a bamboo fence on the left, and are gone behind one on the right. */
type OnRoad = [d: number, l: number];
export const DASHES = [0, 1, 2].map((i): [OnRoad, OnRoad] => [[4055 + i * 1.7, -9.8 - i * 0.4], [4066 + i * 1.7, 10.4 + i * 0.4]]);
/** both fences end just before they'd run into them: on that side, from here to here along the road (m) */
export const HIDES: { side: 1 | -1; from: number; to: number }[] = [{ side: -1, from: 4030, to: 4054.5 }, { side: 1, from: 4030, to: 4063.5 }];
/** nothing stands nearer than this to where they run (m) */
const DASH_CLEAR_M = 1;

/** where the bamboo is thick, along the road (m) */
export const BAMBOO_AT: [number, number] = [600, 2150];

/** the water lies this far below the road where it goes under it (m) */
const WATER_BELOW_M = 3.1;
const BED_M = 1.9;
const BANK_TOP_M = 0.7;
const BANK_SLOPE = 0.32;
const BANK_EASE_M = 34;
/** the road stands on a bank beside it, level this far out (less by the bridge) and falling away this steeply (m) */
const ROAD_BANK_M = 13;
const BRIDGE_BANK_M = 5.5;
const ROAD_BANK_SLOPE = 0.6;
const ROAD_DIP_M = 1.2;
/** with the water this close to the road, nothing rises between the two (m) */
const VIEW_M = 130;
/** the moat's middle runs this far right of the road, and it's this wide each way (m) */
export const MOAT = { out: 33, half: 10.5, from: palace - 320, to: palace + 188 };
/** the river from where it gets to the valley: along the road, how far right of it, and half its width there (m) */
const COURSE: [d: number, out: number, half: number][] = [
  [bridge - 45, -110, 11],
  [bridge - 10, -48, 10.5],
  [bridge, 0, 10.5],
  [bridge + 12, 46, 12],
  [bridge + 80, 100, 20],
  [palace - 330, 92, 20],
  [MOAT.from + 40, 48, 12],
  [MOAT.from + 90, MOAT.out, MOAT.half],
  [MOAT.to - 14, MOAT.out, MOAT.half],
  [MOAT.to + 8, 56, 11],
  [MOAT.to + 12, 120, 12],
  [MOAT.to + 34, 158, 16],
];
/** the ponds along it: at which point of it, and their size (m) */
const POOLS: [number, number][] = [[4, 74], [11, 44]];
/** nor does any site matter further from its middle than this (m) */
const SITE_M = 330;
/** there's no water further from its middle than this (m) */
const FAR_M = 230;
/** round the pond and the palace the hills stay low, out to here (m) */
const OPEN_M = 460;

type NearRoad = { dist: number; roadY: number };
type Spot = { x: number; z: number };

/** how far a spot is from the line between two others, and how much of the way along that is, 0…1 */
function offLine(a: Spot, b: Spot, x: number, z: number) {
  const [ex, ez] = [b.x - a.x, b.z - a.z];
  const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez)));
  return { off: Math.hypot(x - a.x - ex * t, z - a.z - ez * t), t };
}
interface Site extends SiteDef, RoutePoint {}

export class JadeLand {
  readonly level: number;
  readonly sites: Record<SiteId, Site & { y: number }>;
  /** where the road goes over the river (m along it) */
  readonly bridgeD = bridge;
  /** and at which point of its course that is */
  readonly bridgeAt = COURSE.findIndex(([d, out]) => d === bridge && !out);
  /** the river on the mountain */
  readonly stream: Stream;
  /** and its middle from there on, point by point, with half its width there */
  readonly course: { x: number; z: number; half: number }[];
  /** the pond before the palace, and the one behind it */
  readonly pools: { x: number; z: number; r: number }[];
  readonly watchers: { x: number; z: number }[];
  readonly dashes: [Spot, Spot][];
  private bridge: RoutePoint;
  /** behind the paddies, which the sun goes down over */
  private evening: { x: number; z: number };
  private box: { x0: number; x1: number; z0: number; z1: number };
  /** the sites one after another, and round all of them and the water, with room to spare: beyond that, the ground is as it would be */
  private all: [SiteId, Site & { y: number }][];
  private bounds: { x0: number; x1: number; z0: number; z1: number };

  constructor(readonly route: Route) {
    this.bridge = routeAt(route, bridge);
    this.level = this.bridge.y - WATER_BELOW_M;
    this.stream = new Stream(this.bridge, this.level);
    this.sites = Object.fromEntries(
      (Object.entries(SITES) as [SiteId, SiteDef][]).map(([id, s]) => {
        const p = routeAt(route, s.d);
        return [id, { ...s, ...p, y: p.y + s.up }];
      }),
    ) as Record<SiteId, Site & { y: number }>;
    this.all = Object.entries(this.sites) as [SiteId, Site & { y: number }][];
    this.evening = this.beside(SITES.paddies.d, -250);
    this.watchers = WATCHERS.map(([d, l]) => this.beside(d, l));
    this.dashes = DASHES.map(([a, b]) => [this.beside(...a), this.beside(...b)]);
    this.course = COURSE.map(([d, out, half]) => ({ ...this.beside(d, out), half }));
    this.pools = POOLS.map(([i, r]) => ({ x: this.course[i].x, z: this.course[i].z, r }));
    const [xs, zs] = [this.course.map((p) => p.x), this.course.map((p) => p.z)];
    this.box = { x0: Math.min(...xs) - FAR_M, x1: Math.max(...xs) + FAR_M, z0: Math.min(...zs) - FAR_M, z1: Math.max(...zs) + FAR_M };
    const spots = this.all.map(([, s]) => s);
    const { box, stream } = this;
    this.bounds = {
      x0: Math.min(box.x0, stream.box.x0, ...spots.map((s) => s.x - SITE_M)),
      x1: Math.max(box.x1, stream.box.x1, ...spots.map((s) => s.x + SITE_M)),
      z0: Math.min(box.z0, stream.box.z0, ...spots.map((s) => s.z - SITE_M)),
      z1: Math.max(box.z1, stream.box.z1, ...spots.map((s) => s.z + SITE_M)),
    };
  }

  private isBeyond(x: number, z: number) {
    const { x0, x1, z0, z1 } = this.bounds;
    return x < x0 || x > x1 || z < z0 || z > z1;
  }

  /** the spot `l` meters right of the road at d */
  beside(d: number, l: number) {
    const p = routeAt(this.route, d);
    return { x: p.x - p.dz * l, z: p.z + p.dx * l };
  }

  /** A spot as a site has it: `along` the road from its middle, and `out` from its middle, away to the right of the road. */
  on(id: SiteId, x: number, z: number) {
    const s = this.sites[id];
    const [ex, ez] = [x - s.x, z - s.z];
    return { along: ex * s.dx + ez * s.dz, out: ez * s.dx - ex * s.dz - s.out };
  }
  /** and the other way round */
  from(id: SiteId, along: number, out: number) {
    const s = this.sites[id];
    const l = out + s.out;
    return { x: s.x + s.dx * along - s.dz * l, z: s.z + s.dz * along + s.dx * l };
  }

  /** how far outside a site's level ground this is (m): 0 on it */
  off(id: SiteId, x: number, z: number) {
    const s = this.sites[id];
    const { along, out } = this.on(id, x, z);
    return Math.hypot(Math.max(0, Math.abs(along) - s.along), Math.max(0, Math.abs(out) - s.deep));
  }

  /** which part of the loop that is, by the distance along it */
  part(d: number): JadePart {
    const at = lapPos(this.route, d);
    return PARTS.find(([to]) => at < to)![1];
  }

  /** The nearest water: null far from any. */
  water(x: number, z: number): Water | null {
    const [a, b] = [this.stream.water(x, z), this.inValley(x, z)];
    return a && (!b || a.edge < b.edge) ? a : b;
  }

  /** the nearest in the valley, all of which is at one height */
  inValley(x: number, z: number): Water | null {
    const { x0, x1, z0, z1 } = this.box;
    if (x < x0 || x > x1 || z < z0 || z > z1) return null;
    let edge = Infinity;
    for (let i = 1; i < this.course.length; i++) {
      const [a, b] = [this.course[i - 1], this.course[i]];
      const { off, t } = offLine(a, b, x, z);
      edge = softMin(edge, off - mix(a.half, b.half, t), 6);
    }
    for (const p of this.pools) edge = softMin(edge, offLake(p, x, z), 16);
    return edge < FAR_M ? { edge, level: this.level } : null;
  }

  /** which way the river goes under it, as a whole: it bends a little there */
  get bridgeFlow() {
    const [a, b] = [this.course[this.bridgeAt - 1], this.course[this.bridgeAt + 1]];
    const long = Math.hypot(b.x - a.x, b.z - a.z);
    return { dx: (b.x - a.x) / long, dz: (b.z - a.z) / long };
  }

  bridgeDist(x: number, z: number) {
    return Math.hypot(x - this.bridge.x, z - this.bridge.z);
  }

  /** the share of the hills' height there is here: little round the pond, so the palace shows from across it, and where the evening sun shines in */
  hills(x: number, z: number) {
    const from = (p: { x: number; z: number }) => Math.hypot(x - p.x, z - p.z);
    const off = Math.min(this.off('palace', x, z), from(this.pools[0]), from(this.evening) - 60);
    return mix(0.12, 1, smooth((off - 90) / OPEN_M));
  }

  /** Should the ground here be drawn finer than the rest? */
  isFine(x: number, z: number, margin: number) {
    const [down, w] = [this.stream.water(x, z), this.inValley(x, z)];
    // the one on the mountain is far from the road, and it does if all it runs through is
    if (down && down.edge < margin - 3) return true;
    return !!w && ((w.edge < 13 + margin && w.edge > -9 - margin) || this.bridgeDist(x, z) < 42 + margin);
  }

  /** The height of the ground, where without any of this it would be `h`. `road` is the nearest road. */
  ground(x: number, z: number, h: number, road: NearRoad) {
    if (this.isBeyond(x, z)) return h;
    for (const [id, s] of this.all) {
      if (Math.abs(x - s.x) > SITE_M || Math.abs(z - s.z) > SITE_M) continue;
      const off = this.off(id, x, z);
      if (off >= s.ease) continue;
      // the road keeps its own verges, but for the street, which is paved right up to it
      const w = (1 - smooth(off / s.ease)) * (id === 'street' ? 1 : smooth((road.dist - (s.up > 0 ? 15 : 9)) / (s.up > 0 ? 24 : 8)));
      // nor does it stand above the road where that has gone down by the site's far end
      h = mix(h, id === 'street' || s.up > 0 ? s.y : Math.min(s.y, road.roadY - 0.5 + Math.max(0, road.dist - 17) * 0.3), w);
    }
    const [down, w] = [this.stream.water(x, z), this.inValley(x, z)];
    if (down) h = this.stream.ground(down, h);
    if (!w) return h;
    const banks = this.banks(x, z, h, road, w.edge);
    // where it comes in, it keeps its own
    return down && w.edge > 0 ? mix(h, banks, smooth((down.edge - 3) / 12)) : banks;
  }

  /** the river's bed and its banks, and the bank the road stands on beside it (as terrain.ts has it for the valley's) */
  private banks(x: number, z: number, h: number, road: NearRoad, edge: number) {
    const gap = road.dist + edge;
    if (edge > 0 && road.dist > 14 && gap < VIEW_M) {
      const t = Math.min(1, (road.dist - 14) / Math.max(1, gap - 18));
      const slope = mix(road.roadY - ROAD_DIP_M, this.level + BANK_TOP_M, t);
      if (h > slope) h += (slope - h) * smooth((VIEW_M - gap) / 40);
    }
    // no land lies lower than the water before it's well away from it
    const dry = this.level + BANK_TOP_M - Math.max(0, edge - BANK_EASE_M) * 0.12;
    if (h < dry && edge > 0) h = Math.max(h, road.dist < 24 ? Math.min(dry, road.roadY - ROAD_DIP_M) : dry);
    if (edge > BANK_EASE_M + 4) return h;
    const bank = this.level + Math.min(BANK_TOP_M, Math.max(-BED_M, edge * BANK_SLOPE));
    // the palace stands right at the edge of its moat, on a wall
    const sheer = 1 - smooth(this.off('palace', x, z) / 6);
    const valley = bank + Math.max(0, h - bank) * smooth((edge - mix(4, 1, sheer)) / mix(BANK_EASE_M, 5, sheer));
    const flat = mix(BRIDGE_BANK_M, ROAD_BANK_M, smooth((this.bridgeDist(x, z) - 26) / 34));
    const fill = Math.min(h, road.roadY - ROAD_DIP_M - Math.max(0, road.dist - flat) * ROAD_BANK_SLOPE);
    return valley + Math.max(0, fill - valley) * smooth((edge - 1.5) / 5);
  }

  /** the fields are all tea, which is grown away from the great sights */
  isFarmed(d: number) {
    return this.part(d) === 'tea' || (d > SITES.camp.d + 130 && d < SITES.drill.d - 80);
  }

  /** the lantern street is paved */
  paved(x: number, z: number) {
    const { along, out } = this.on('street', x, z);
    return Math.abs(along) < SITES.street.along - 6 && Math.abs(out) < 24;
  }

  /** No grass, trees, rocks or landmarks: on the ground laid out for something. */
  isKept(x: number, z: number, margin = 0) {
    if (this.isBeyond(x, z)) return false;
    for (const [id, s] of this.all) {
      if (Math.abs(x - s.x) < SITE_M && Math.abs(z - s.z) < SITE_M && this.off(id, x, z) < 1 + margin) return true;
    }
    if (this.bridgeDist(x, z) < 24 + margin || this.onWalk(x, z, margin) || this.watchers.some((p) => Math.hypot(x - p.x, z - p.z) < 3.4 + margin)) return true;
    return this.dashes.some(([a, b]) => offLine(a, b, x, z).off < DASH_CLEAR_M + margin);
  }

  /** along the moat before the palace, where its guards stand, and the way to its gate */
  private onWalk(x: number, z: number, margin: number) {
    const { along, out } = this.on('palace', x, z);
    const l = out + SITES.palace.out;
    return Math.abs(along) < 104 + margin && l > 4 - margin && l < 60;
  }

  /** between the road and something to look at */
  private inView(x: number, z: number) {
    for (const [id, s] of this.all) {
      if (Math.abs(x - s.x) > SITE_M || Math.abs(z - s.z) > SITE_M) continue;
      const { along, out } = this.on(id, x, z);
      const l = (out + s.out) * Math.sign(s.out);
      if (l > 0 && l < Math.abs(s.out) && Math.abs(along) < s.along + l * 0.5) return true;
    }
    return false;
  }

  /** Nor many trees in front of any of it, or between the road and the moat. `luck` is random, 0…1. */
  noTrees(x: number, z: number, luck: number) {
    if (this.isKept(x, z, 3) || (luck < 0.93 && this.inView(x, z))) return true;
    const w = this.water(x, z);
    return !!w && w.edge < 24 && luck < 0.8;
  }
}

/** The road's land, if it's this one. */
export const jadeFor = perRoute((route) => (route.land === 'jade' && !route.link ? new JadeLand(route) : null));
