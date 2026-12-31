/**
 * The ground around a route: a height for any point on the map.
 *
 * Near the road the ground sits just under it. Further out, hills grow with the distance from the road, rising into
 * mountains a kilometer away. Far from the road, the base height blends the heights of the nearby road (so the
 * middle of a loop doesn't jump between a summit on one side and a valley on the other).
 */
import { LAND_DEFS, routeAt, type LandId, type Route } from '../game/routes';
import { airfieldFor, type Airfield } from './airfield/land';
import { faireFor, type Faire } from './faire/land';
import { emberFor, type EmberLand } from './ember/land';
import { fiestaFor, type Fiesta } from './fiesta/land';
import { hengeFor, type Henge } from './henge/land';
import { jadeFor, type JadeLand } from './jade/land';
import { FALLS_HALF_M, lakeFor, type LakeLand } from './lake/land';
import type { Lot } from './lot';
import { moraineFor, type Moraine } from './moraine';
import { Near } from './near';
import { bedOf, edgeOf, type Round } from './pondShape';
import { railFor, type Rail } from './rail';
import { riverFor, type River, type Water } from './river';
import { ROUND_M, RoadPoints } from './roadPoints';
import { ROAD_HALF } from './roadSurface';
import { finish, type Steps } from './steps';

/** coarse field spacing for far-away distances and blended heights (m) */
const COARSE = 40;
/** the coarse field looks at the road this often for distances, and this often for the blend of its heights (m) */
const COARSE_ROAD_M = 10;
const COARSE_BLEND_M = 50;
/** so many of those points in a row count as one from this many times as far as they reach */
const STRETCH = 6;
const STRETCH_FAR = 8;
/** the coarse distance is right to within a cell's diagonal and the gap between the points it looks at (m) */
const SLACK_M = COARSE * Math.SQRT2 + COARSE_ROAD_M;
/** beyond this distance from the road (m), the nearest-road distance blends into the coarse field */
const FAR_FROM = 80;
/** so many spots' heights are remembered: for a wall or a verge, the same few are asked about over and over */
const SPOTS = 256;
/** the ground's base height moves from the road's own height to the blend of nearby road heights over this band (m) */
const BASE_FROM = 30;
const BASE_TO = 110;
/** how far the ground sits below the road, out to DIP_FULL_M, rising back to normal by DIP_END_M */
export const ROAD_DIP_M = 1.2;
export const DIP_FULL_M = 14;
/** the verge starts this far over the points of a route (m): a hair under the surface of the road, or you'd see the ground through the gap from beside it */
export const VERGE_UP_M = 0.045;
/** It comes down to the ground no nearer to the middle of the road than this, and no deeper below the road, unless that's how deep the ground is there: then it goes just in under it (m). */
const VERGE_FROM_M = 5.5;
const VERGE_DEEP_M = 2.9;
/** inside a tight bend it stops this far from the middle of that (m), which is looked for so many of the road's steps either way, as no bend is quite even */
const VERGE_SHORT_M = 0.5;
const BEND_STEPS = 3;
export const VERGE_TUCK_M = 0.25;
/** two roads less than this apart are on the same line (m) */
const APART_M = 0.02;
/** Between two roads that part it's this deep halfway, where they're so far apart that each has all of its own verge (m). From this much of that on it goes over into those. */
const BETWEEN_DEEP_M = VERGE_UP_M + ROAD_DIP_M + VERGE_TUCK_M;
const BETWEEN_TO = 0.85;
const DIP_END_M = 34;
/** how far past the loop the ground is modeled, before it flattens into the plain */
export const MARGIN_M = 1300;

/** the ground lies this far under a railway's rails (its bed stands on it), level out to RAIL_FLAT_M, easing back by RAIL_EASE_M */
const RAIL_BED_M = 1.4;
const RAIL_FLAT_M = 18;
const RAIL_EASE_M = 42;
/** a railway stands on arches where it's this far above the ground, either side of a bridge over the road (m) */
const ARCHES_FROM_M = 3.4;

/** a river's bank slopes up from the bed this steeply (m per m), to just above the water, then eases up into the ground around */
const BANK_SLOPE = 0.3;
const BANK_TOP_M = 0.7;
const BED_M = 2.2;
const BANK_EASE_M = 40;
/** the road stands on a bank beside it, level this far out (less by a bridge) and falling away this steeply */
const ROAD_BANK_M = 14;
const BRIDGE_BANK_M = 6;
const ROAD_BANK_SLOPE = 0.55;
/** with the water this close to the road, nothing rises between the two (m) */
const VIEW_M = 130;
/** the sides of the hollow that a glacier's pond lies in rise no more steeply than this, so that grass holds on them; from here to here that gives way to the hill as it is (m) */
const HOLLOW_SLOPE = 0.34;
export const HOLLOW_ENDS_M = [85, 125];
/** and over this much round what stands near it (m) */
export const HOLLOW_OFF_M = 22;
/** a bridge is needed where the ground is this far below the road (m); away from a river it's ROAD_DIP_M */
const BRIDGE_FROM_M = 1.7;
/** the bridge over the falls reaches this far past the water at each end (m) */
const FALLS_BANK_M = 5;
/** the ground is drawn finer within this distance of the water's edge, of a pond's shore, and of a bridge (m) */
const FINE_EDGE_M = 14;
const FINE_SHORE_M = 8;
const FINE_BRIDGE_M = 45;

export const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

/** A few octaves of smooth waves: cheap rolling noise in -1…1-ish. */
const fbm = (x: number, z: number) =>
  Math.sin(x * 0.0042 + 1.3) * Math.cos(z * 0.0037) * 0.9 +
  Math.sin(x * 0.0091 - z * 0.0078 + 4) * 0.45 +
  Math.sin(x * 0.021 + 2) * Math.sin(z * 0.019 + 0.5) * 0.2 +
  Math.sin(x * 0.053 + z * 0.047) * 0.06;

/** A pond's hollow: the ground dips below `level` within its outline, with a bank easing back to normal around it, level for the first `shore` meters. */
export interface Basin {
  /** its middle, and how far it reaches from there (m) */
  x: number;
  z: number;
  r: number;
  rounds: Round[];
  level: number;
  bank: number;
  shore: number;
  /** nothing rises between it and the road, nor steeply behind it, and it's drawn finer */
  open?: boolean;
  /** what stands near it, whose ground stays as it is */
  by?: Round[];
}

/** Level ground for a building where the hillside drops away from the road: at `y` inside radius r, easing back into the slope. */
export interface Terrace {
  x: number;
  z: number;
  r: number;
  y: number;
}
/** past its edge a terrace follows the road's height from here, and has eased back into the hillside by here (m) */
const TERRACE_TURN_M = 30;
const TERRACE_EASE_M = 85;
/** Beside a railway it ends in a bank, which goes up from here to here, counted from the middle of the track. The ground is drawn finer there, to so far past the terrace's edge (m) */
const RAIL_BANK_M = [5, 13];
const RAIL_BANK_ENDS_M = 45;

export interface Nearest {
  /** distance to the road center line (m) */
  dist: number;
  /** the road's height there */
  roadY: number;
  /** is the spot to the right of it? Only known where the distance is exact */
  right?: boolean;
  /** which of the terrain's roads it is, likewise */
  road?: number;
}

/** Where a verge ends: how far from the middle of its road, how high, and is that where the verge of another road begins? (m) */
export interface VergeEnd {
  l: number;
  y: number;
  between?: boolean;
}

/** the lands in the order their shares of the ground are kept in */
export const LANDS: LandId[] = ['lake', 'emberwood', 'valley', 'rolling', 'jade'];
/** a picture has room for this many of their shares: the last land has what's left */
const IN_PICTURE = 4;

export class Terrain {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** height of the plain beyond the modeled area */
  readonly plainY: number;
  private points: RoadPoints;
  /** the last answer of nearest(): the ground asks about the same spot several times over */
  private last = { x: NaN, z: NaN, near: { dist: 0, roadY: 0 } as Nearest };
  /** where some spots are, and how high the ground is there */
  private heights = new Float64Array(SPOTS * 3).fill(NaN);
  private cw: number;
  private ch: number;
  private coarseDist: Float32Array;
  private coarseBase: Float32Array;
  /** how much of the ground is each of the LANDS', where there are several */
  private coarseShares: Float32Array | null = null;
  /** the points of all its roads, one road after another, and where each road's begin */
  private xs: Float32Array;
  private ys: Float32Array;
  private zs: Float32Array;
  private starts: number[] = [];
  /** the ponds a glacier left, whose shores are drawn finer */
  readonly hollows: Basin[] = [];
  private basins = new Near<Basin>((b) => b.r + Math.max(b.bank, VIEW_M));
  private terraces = new Near<Terrace>((t) => t.r + TERRACE_EASE_M);
  /** the route's railway, if it has one */
  readonly rail: Rail | null;
  /** where it stands on arches, by distance along it */
  readonly viaducts: [number, number][] = [];
  /** the route's river, if it has one */
  readonly river: River | null;
  /** the lake it goes round, if it does */
  readonly lake: LakeLand | null;
  /** the mountain it goes over, if it's Emberwood's */
  readonly ember: EmberLand | null;
  /** the river and the level ground there is, if it's Jadewater */
  readonly jade: JadeLand | null;
  /** the hills a glacier left round it, if it's Hollowbrook */
  readonly moraine: Moraine | null;
  /** the airfield across from the station it has halfway */
  readonly airfield: Airfield | null;
  /** the castle's faire, if it's the valley */
  readonly faire: Faire | null;
  /** the stone circle, there too */
  readonly henge: Henge | null;
  /** the balloon festival before its start line */
  readonly fiesta: Fiesta | null;
  /** those of the three it has */
  readonly lots: Lot[];
  /** where the road goes over water on a bridge, by distance along the road */
  readonly bridges: [number, number][];
  /** the same, with the road each is on */
  readonly spans: { on: Route; span: [number, number] }[] = [];
  /** those over the river, in the order it goes under them */
  readonly overRiver: [number, number][] = [];

  /** `roads` is all there are on it: one of its own for a route, and the world's for the world, with its lake's first. */
  constructor(
    readonly route: Route,
    readonly roads: Route[] = [route],
  ) {
    const joined = (of: 'xs' | 'ys' | 'zs') => {
      if (roads.length === 1) return route[of];
      const all = new Float32Array(roads.reduce((n, r) => n + r[of].length, 0));
      let at = 0;
      for (const r of roads) {
        all.set(r[of], at);
        at += r[of].length;
      }
      return all;
    };
    const [xs, ys, zs] = [joined('xs'), joined('ys'), joined('zs')];
    [this.xs, this.ys, this.zs] = [xs, ys, zs];
    let from = 0;
    for (const r of roads) {
      this.starts.push(from);
      from += r.xs.length;
    }
    this.starts.push(from);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < xs.length; i++) {
      minX = Math.min(minX, xs[i]);
      maxX = Math.max(maxX, xs[i]);
      minZ = Math.min(minZ, zs[i]);
      maxZ = Math.max(maxZ, zs[i]);
    }
    this.points = new RoadPoints(xs, zs, this.starts, Math.max(...roads.map((r) => r.stepM)) * 1.02);
    this.minX = minX - MARGIN_M;
    this.maxX = maxX + MARGIN_M;
    this.minZ = minZ - MARGIN_M;
    this.maxZ = maxZ + MARGIN_M;
    this.plainY = Math.min(...roads.map((o) => o.minY)) - 12;

    // coarse field: distance to the road and an inverse-distance blend of its heights
    this.cw = Math.ceil((this.maxX - this.minX) / COARSE) + 1;
    this.ch = Math.ceil((this.maxZ - this.minZ) / COARSE) + 1;
    this.coarseDist = new Float32Array(this.cw * this.ch);
    this.coarseBase = new Float32Array(this.cw * this.ch);
    if (roads.length > 1) this.coarseShares = new Float32Array(this.cw * this.ch * LANDS.length);
    const every = Math.round(COARSE_ROAD_M / route.stepM);
    const blendEvery = Math.round(COARSE_BLEND_M / route.stepM);
    // where each road is every so often, x, z and height, side by side: every spot of the field asks about all of them
    const blend = roads.map((_, r) => {
      const at: number[] = [];
      for (let k = this.starts[r]; k < this.starts[r + 1]; k += blendEvery) at.push(xs[k], zs[k], ys[k]);
      return Float64Array.from(at);
    });
    // and in stretches, each with its middle, from how far off it may as well be all in one place (squared), and how many points it has
    const stretches = blend.map((at) => {
      const all: number[] = [];
      for (let k = 0; k < at.length; k += STRETCH * 3) {
        const n = Math.min(STRETCH, (at.length - k) / 3);
        const mid = [0, 1, 2].map((c) => Array.from({ length: n }, (_, i) => at[k + i * 3 + c]).reduce((a, b) => a + b, 0) / n);
        const reach = Math.max(...Array.from({ length: n }, (_, i) => Math.hypot(at[k + i * 3] - mid[0], at[k + i * 3 + 1] - mid[1])));
        all.push(...mid, (reach * STRETCH_FAR) ** 2, n);
      }
      return Float64Array.from(all);
    });
    const lands = roads.map((r) => LANDS.indexOf(r.land));
    const boxes = roads.map((r) => [Math.min(...r.xs), Math.max(...r.xs), Math.min(...r.zs), Math.max(...r.zs)]);
    for (let j = 0; j < this.ch; j++) this.coarseRow(j, { every, blend, stretches, lands, boxes });

    /** the first of its roads that has one, and what it is */
    const one = <T>(of: (r: Route) => T | null) => {
      for (const on of roads) {
        const it = of(on);
        if (it) return { on, it };
      }
      return null;
    };
    const lake = one(lakeFor);
    const ember = one(emberFor);
    this.lake = lake?.it ?? null;
    this.ember = ember?.it ?? null;
    const jade = one(jadeFor);
    this.jade = jade?.it ?? null;
    this.moraine = one(moraineFor)?.it ?? null;
    this.airfield = one(airfieldFor)?.it ?? null;
    this.faire = one(faireFor)?.it ?? null;
    this.henge = one(hengeFor)?.it ?? null;
    this.fiesta = one(fiestaFor)?.it ?? null;
    this.lots = [this.airfield, this.faire, this.henge, this.fiesta].filter((o) => !!o);
    if (lake) this.spans.push({ on: lake.on, span: [lake.it.fallsD - FALLS_HALF_M - FALLS_BANK_M, lake.it.fallsD + FALLS_HALF_M + FALLS_BANK_M] });
    this.rail = one(railFor)?.it ?? null;
    for (const c of this.rail?.crossings ?? []) {
      const high = (s: number) => {
        const p = this.rail!.at(s);
        return p.y - this.groundAt(p.x, p.z) > ARCHES_FROM_M;
      };
      let [a, b] = [c.s, c.s];
      while (high(a)) a -= 2;
      while (high(b)) b += 2;
      this.viaducts.push([a, b]);
    }
    const river = one(riverFor);
    this.river = river?.it ?? null;
    const over = [
      ...(river?.it.crossings.map((c) => ({ d: c.d, on: c.on ?? river.on, river: true })) ?? []),
      ...(ember ? [{ d: ember.it.gorgeD, on: ember.on, river: false }] : []),
      ...(jade ? [{ d: jade.it.bridgeD, on: jade.on, river: false }] : []),
    ];
    for (const c of over) {
      const high = (d: number) => {
        const p = routeAt(c.on, d);
        return [-3.5, 0, 3.5].some((l) => p.y - this.heightAt(p.x - p.dz * l, p.z + p.dx * l) > BRIDGE_FROM_M);
      };
      let [a, b] = [c.d, c.d];
      while (high(a)) a -= 1;
      while (high(b)) b += 1;
      this.spans.push({ on: c.on, span: [a, b] });
      if (c.river) this.overRiver.push([a, b]);
    }
    this.bridges = this.spans.map((o) => o.span);
  }

  /**
   * One row of the coarse field. It's apart from the constructor as Safari's JavaScript engine compiles a loop well only once the
   * function it's in has run a few times, and a constructor runs once: in there, this took ten times as long, a quarter of all loading.
   */
  private coarseRow(j: number, { every, blend, stretches, lands, boxes }: { every: number; blend: Float64Array[]; stretches: Float64Array[]; lands: number[]; boxes: number[][] }) {
    const { xs, zs, roads, route } = this;
    for (let i = 0; i < this.cw; i++) {
      const x = this.minX + i * COARSE;
      const z = this.minZ + j * COARSE;
      // a step along the grid can't change it by more than the step's length
      let best = i ? this.coarseDist[j * this.cw + i - 1] + COARSE + 0.01 : Infinity;
      let wSum = 0;
      let ySum = 0;
      for (let r = 0; r < roads.length; r++) {
        const k1 = this.starts[r + 1];
        const [x0, x1, z0, z1] = boxes[r];
        const [ox, oz] = [Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)];
        // none of it may be any nearer
        for (let k = ox * ox + oz * oz < best * best ? this.starts[r] : k1; k < k1; ) {
          const d = Math.sqrt((xs[k] - x) ** 2 + (zs[k] - z) ** 2);
          if (d < best) best = d;
          // the road can't come nearer than `best` before it has covered the difference: skip that far along it
          k += every * Math.max(1, Math.floor((d - best) / (every * route.stepM * 1.02)));
        }
        const before = wSum;
        const at = blend[r];
        const parts = stretches[r];
        for (let p = 0; p < parts.length; p += 5) {
          const ex = parts[p] - x;
          const ez = parts[p + 1] - z;
          const e2 = ex * ex + ez * ez;
          if (e2 > parts[p + 3]) {
            const w = parts[p + 4] / ((e2 + 2500) * Math.sqrt(e2 + 2500));
            wSum += w;
            ySum += w * parts[p + 2];
            continue;
          }
          const from = (p / 5) * STRETCH * 3;
          for (let k = from; k < Math.min(at.length, from + STRETCH * 3); k += 3) {
            const dx = at[k] - x;
            const dz = at[k + 1] - z;
            const d2 = dx * dx + dz * dz + 2500;
            const w = 1 / (d2 * Math.sqrt(d2));
            wSum += w;
            ySum += w * at[k + 2];
          }
        }
        if (this.coarseShares) this.coarseShares[(j * this.cw + i) * LANDS.length + lands[r]] += wSum - before;
      }
      if (this.coarseShares) for (let l = 0; l < LANDS.length; l++) this.coarseShares[(j * this.cw + i) * LANDS.length + l] /= wSum;
      this.coarseDist[j * this.cw + i] = best;
      this.coarseBase[j * this.cw + i] = ySum / wSum;
    }
  }

  /** The points before and after one along its road. */
  private beside(i: number): [number, number] {
    let r = 0;
    while (this.starts[r + 1] <= i) r++;
    const [from, to] = [this.starts[r], this.starts[r + 1]];
    if (this.roads[r].open) return [Math.max(from, i - 1), Math.min(to - 1, i + 1)];
    return [i === from ? to - 1 : i - 1, i === to - 1 ? from : i + 1];
  }

  private coarse(field: Float32Array, x: number, z: number) {
    const fx = Math.min(this.cw - 1.001, Math.max(0, (x - this.minX) / COARSE));
    const fz = Math.min(this.ch - 1.001, Math.max(0, (z - this.minZ) / COARSE));
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    const tx = fx - i;
    const tz = fz - j;
    const a = field[j * this.cw + i];
    const b = field[j * this.cw + i + 1];
    const c = field[(j + 1) * this.cw + i];
    const d = field[(j + 1) * this.cw + i + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  }

  /** The nearest point of the road, exact within ~120 m, from the coarse field further out. */
  nearest(x: number, z: number): Nearest {
    const { last } = this;
    if (last.x !== x || last.z !== z) {
      last.near = this.findNearest(x, z);
      last.x = x;
      last.z = z;
    }
    return last.near;
  }

  private findNearest(x: number, z: number): Nearest {
    const { xs, zs, ys } = this;
    const far = { dist: this.coarse(this.coarseDist, x, z), roadY: this.coarse(this.coarseBase, x, z) };
    // the coarse distance is out by less than this: too far off to find any road
    if (far.dist > ROUND_M + SLACK_M && x > this.minX && x < this.maxX && z > this.minZ && z < this.maxZ) return far;
    const bi = this.points.nearest(x, z);
    const best = bi < 0 ? Infinity : (xs[bi] - x) ** 2 + (zs[bi] - z) ** 2;
    if (best > ROUND_M ** 2) return far;
    // refine between the nearest sample and its neighbors, so the distance is to the road line, not its samples
    const [from, to] = this.beside(bi);
    let dist = Math.sqrt(best);
    let roadY = ys[bi];
    for (const nb of [from, to]) {
      const ax = xs[bi];
      const az = zs[bi];
      const bx = xs[nb] - ax;
      const bz = zs[nb] - az;
      const t = Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz || 1)));
      const d = Math.sqrt((x - ax - bx * t) ** 2 + (z - az - bz * t) ** 2);
      if (d < dist) {
        dist = d;
        roadY = ys[bi] + (ys[nb] - ys[bi]) * t;
      }
    }
    // hand the distance over smoothly to the coarse field before the exact search runs out (heightAt has already
    // moved to the blended road height by then, so the exact road height doesn't matter out there)
    const t = smooth((dist - FAR_FROM) / (ROUND_M - FAR_FROM));
    const right = (xs[to] - xs[from]) * (z - zs[bi]) - (zs[to] - zs[from]) * (x - xs[bi]) > 0;
    let road = 0;
    while (this.starts[road + 1] <= bi) road++;
    return { dist: dist + (far.dist - dist) * t, roadY, right, road };
  }

  /** Dig a pond's hollow. Ponds stand well away from the road (landmarkPlan.ts), so this never touches it. */
  addBasin(b: Basin) {
    this.basins.add(b);
    if (b.open) this.hollows.push(b);
    this.heights.fill(NaN);
  }

  /** Level the ground for something that stands beside the road. */
  addTerrace(t: Terrace) {
    this.terraces.add(t);
    this.heights.fill(NaN);
  }

  private terraced(x: number, z: number, h: number, { dist, roadY }: Nearest) {
    // the verges come down to the ground as it is, and a river keeps its banks
    if (dist < DIP_FULL_M) return h;
    for (const t of this.terraces.at(x, z)) {
      const out = Math.hypot(x - t.x, z - t.z) - t.r;
      if (out > TERRACE_EASE_M) continue;
      const level = t.y + (roadY - ROAD_DIP_M - t.y) * smooth(out / TERRACE_TURN_M);
      const far = Math.max(0, out / TERRACE_EASE_M);
      // rounded off less than smooth() would, for a hillside that isn't steepest halfway
      const w = (1 - (smooth(far) + far) / 2) * smooth((dist - DIP_FULL_M) / 8) * smooth(((this.water(x, z)?.edge ?? Infinity) - 3) / 9) * this.offRails(t, x, z);
      h += (level - h) * w;
    }
    return h;
  }

  /** How much of a terrace a railway leaves: none of it is under the track, nor on the other side of that. */
  private offRails(t: Terrace, x: number, z: number) {
    const near = this.rail?.nearest(x, z);
    if (!near) return 1;
    const p = this.rail!.at(near.s);
    const side = (at: Terrace | { x: number; z: number }) => (at.x - p.x) * -p.dz + (at.z - p.z) * p.dx;
    return side(t) * side({ x, z }) > 0 ? smooth((near.dist - RAIL_BANK_M[0]) / (RAIL_BANK_M[1] - RAIL_BANK_M[0])) : 0;
  }

  /**
   * The nearest road, but at the height of all the road around, the nearest counting by far the most: between two legs
   * of a zigzag the ground is a slope, not a step halfway.
   */
  private between(x: number, z: number): Nearest {
    const near = this.nearest(x, z);
    if (near.dist > BASE_TO) return near;
    const { xs, zs, ys } = this;
    let [weights, sum] = [0, 0];
    const round = this.points.round(x, z);
    for (let s = 0; s < round.length; s += 2)
      for (let k = round[s]; k < round[s + 1]; k++) {
        const w = 1 / ((xs[k] - x) ** 2 + (zs[k] - z) ** 2 + 0.5) ** 2;
        weights += w;
        sum += w * ys[k];
      }
    return { ...near, roadY: weights ? sum / weights : near.roadY };
  }

  /** Ground height at a point. */
  heightAt(x: number, z: number): number {
    const { heights } = this;
    const i = ((Math.imul(x * 1024, 0x9e3779b1) ^ Math.imul(z * 1024, 0x85ebca6b)) >>> 24) * 3;
    if (heights[i] === x && heights[i + 1] === z) return heights[i + 2];
    const h = this.findHeight(x, z);
    heights[i] = x;
    heights[i + 1] = z;
    return (heights[i + 2] = h);
  }

  private findHeight(x: number, z: number): number {
    const road = this.lake || this.ember ? this.between(x, z) : this.nearest(x, z);
    let h = this.groundAt(x, z, road);
    if (this.lake) h = this.lake.ground(x, z, h, road);
    if (this.ember) h = this.ember.ground(x, z, h, road.dist);
    if (this.jade) h = this.jade.ground(x, z, h, road);
    if (this.rail) h = this.railGround(this.rail, x, z, h);
    if (this.river) h = this.riverGround(this.river, x, z, h);
    for (const lot of this.lots) h = lot.ground(x, z, h);
    h = this.terraced(x, z, h, road);
    for (const b of this.basins.at(x, z)) {
      const edge = edgeOf(b.rounds, x, z);
      const gap = road.dist + edge;
      const free = b.by ? b.by.reduce((most, o) => Math.min(most, smooth((Math.hypot(x - o.x, z - o.z) - o.r) / HOLLOW_OFF_M)), 1) : 1;
      // between the road and a glacier's pond, no higher than a straight slope from one to the other: the water stays in view
      if (b.open && edge > 0 && road.dist > DIP_FULL_M && gap < VIEW_M) {
        const t = Math.min(1, (road.dist - DIP_FULL_M) / Math.max(1, gap - DIP_FULL_M - b.shore));
        const slope = road.roadY - ROAD_DIP_M + (b.level + 0.5 - road.roadY + ROAD_DIP_M) * t;
        if (h > slope) h += (slope - h) * smooth((VIEW_M - gap) / 40) * free;
      }
      if (b.open && edge > b.shore && edge < HOLLOW_ENDS_M[1]) {
        const most = b.level + 0.5 + HOLLOW_SLOPE * (edge - b.shore);
        const offRails = (this.rail?.nearest(x, z)?.dist ?? Infinity) - RAIL_FLAT_M;
        if (h > most) h += (most - h) * (1 - smooth((edge - HOLLOW_ENDS_M[0]) / (HOLLOW_ENDS_M[1] - HOLLOW_ENDS_M[0]))) * smooth((road.dist - DIP_FULL_M) / 12) * smooth(offRails / 20) * free;
      }
      if (edge >= b.bank) continue;
      // a shallow bowl under the water, then a level bank just above it, easing back into the ground around (which
      // may be higher or lower: a pond on a slope sits on a terrace rather than in a cutting)
      if (edge < 0) h = b.level + bedOf(b.rounds, edge);
      else {
        const w = smooth((edge - b.shore) / (b.bank - b.shore));
        h = (b.level + 0.5) * (1 - w) + h * w;
      }
    }
    return h;
  }

  /** Beside a railway or a river the hills begin there, not at the road, so it needn't cut deep into them: how much less than `dist` from the road to count. */
  private corridor(x: number, z: number, dist: number) {
    const water = this.river?.water(x, z);
    if (water) return Math.max(0, dist - Math.max(0, water.edge)) * (1 - smooth((water.edge - 60) / 220));
    const near = this.rail?.nearest(x, z);
    return near && near.dist < dist ? (dist - near.dist) * (1 - smooth((near.dist - 60) / 220)) : 0;
  }

  /** The ground along the railway: cut away or banked up to carry it. */
  private railGround(rail: Rail, x: number, z: number, h: number): number {
    const near = rail.nearest(x, z);
    if (!near) return h;
    const { dist, s, y } = near;
    const ease = 1 - smooth((dist - RAIL_FLAT_M) / (RAIL_EASE_M - RAIL_FLAT_M));
    const bed = y - RAIL_BED_M;
    // left alone under the arches
    if (h < bed && this.viaducts.some(([a, b]) => s > a && s < b)) return h;
    const road = this.nearest(x, z);
    // banking it up never reaches the road, whose verges slope down to the ground as it is
    const w = h < bed ? ease * smooth((road.dist - DIP_END_M) / 6) : ease;
    let out = h + (bed - h) * w;
    // between the road and the line, no higher than a straight slope from one to the other: the train stays in view
    const between = 1 - smooth((road.dist + dist - 62) / 14);
    if (between > 0 && road.dist > DIP_FULL_M) {
      const t = Math.min(1, (road.dist - DIP_FULL_M) / Math.max(1, road.dist + dist - DIP_FULL_M - RAIL_FLAT_M));
      const slope = road.roadY - ROAD_DIP_M + (bed - road.roadY + ROAD_DIP_M) * t;
      if (out > slope) out += (slope - out) * between;
    }
    return out;
  }

  /** The ground along the river: its bed, its banks, and the bank the road stands on beside it. */
  private riverGround(river: River, x: number, z: number, h: number): number {
    const water = river.water(x, z);
    if (!water) return h;
    const { edge, level } = water;
    const road = this.nearest(x, z);
    // between the road and the water, no higher than a straight slope from one to the other: the water stays in view
    const gap = road.dist + edge;
    if (edge > 0 && road.dist > DIP_FULL_M && gap < VIEW_M && road.dist < river.offRoad(x, z, this)) {
      const t = Math.min(1, (road.dist - DIP_FULL_M) / Math.max(1, gap - DIP_FULL_M - 4));
      const slope = road.roadY - ROAD_DIP_M + (level + BANK_TOP_M - road.roadY + ROAD_DIP_M) * t;
      if (h > slope) h += (slope - h) * smooth((VIEW_M - gap) / 40);
    }
    if (edge > BANK_EASE_M + 4) return h;
    const bank = level + Math.min(BANK_TOP_M, Math.max(-BED_M, edge * BANK_SLOPE));
    const valley = bank + Math.max(0, h - bank) * smooth((edge - 4) / BANK_EASE_M);
    const flat = BRIDGE_BANK_M + (ROAD_BANK_M - BRIDGE_BANK_M) * smooth((river.bridgeDist(x, z) - 30) / 35);
    const fill = Math.min(h, road.roadY - ROAD_DIP_M - Math.max(0, road.dist - flat) * ROAD_BANK_SLOPE);
    const out = valley + Math.max(0, fill - valley) * smooth((edge - 1.5) / 5);
    // where it runs out into a lake it has no banks
    return this.lake && out > h ? h + (out - h) * smooth(this.lake.edge(x, z) / 14) : out;
  }

  /** The nearest water, if it has any and it's anywhere near. */
  water(x: number, z: number): Water | null {
    let near: Water | null = null;
    for (const of of [this.river, this.lake, this.jade]) {
      const w = of?.water(x, z);
      if (w && (!near || w.edge < near.edge)) near = w;
    }
    return near;
  }

  /** on the slope between the legs of a zigzag, where the ground is steep right beside the road */
  isZigzag(x: number, z: number) {
    return !!(this.lake?.isZigzag(x, z) || this.ember?.isZigzag(x, z));
  }

  /** Should the ground here be drawn finer than the rest, for the river's banks, a zigzag, or cliffs? (For ponds see `hollows`.) */
  fineAt(x: number, z: number, margin: number) {
    if (this.lake?.isFine(x, z, margin) || this.ember?.isFine(x, z, margin) || this.jade?.isFine(x, z, margin) || this.lots.some((o) => o.isFine(x, z, margin))) return true;
    if ((this.rail?.nearest(x, z)?.dist ?? Infinity) < RAIL_BANK_M[1] + margin && this.terraces.at(x, z).some((t) => Math.hypot(x - t.x, z - t.z) < t.r + RAIL_BANK_ENDS_M)) return true;
    if (!this.river) return false;
    const w = this.river.water(x, z);
    return !!w && (w.edge < FINE_EDGE_M + margin || this.river.bridgeDist(x, z) < FINE_BRIDGE_M + margin);
  }

  /** How much of the ground here is each of the LANDS': 1 in all. */
  sharesAt(x: number, z: number): number[] {
    const f = this.coarseShares;
    if (!f) return LANDS.map((l) => (l === this.route.land ? 1 : 0));
    const n = LANDS.length;
    const fx = Math.min(this.cw - 1.001, Math.max(0, (x - this.minX) / COARSE));
    const fz = Math.min(this.ch - 1.001, Math.max(0, (z - this.minZ) / COARSE));
    const [i, j] = [Math.floor(fx), Math.floor(fz)];
    const [tx, tz] = [fx - i, fz - j];
    const k = (j * this.cw + i) * n;
    const below = k + this.cw * n;
    return LANDS.map((_, l) => (f[k + l] * (1 - tx) + f[k + n + l] * tx) * (1 - tz) + (f[below + l] * (1 - tx) + f[below + n + l] * tx) * tz);
  }

  /** The same everywhere, as a picture with a byte for each land's share, but for the last one's, and the ground it lies over: where it begins, and how far it goes (m). */
  sharesPicture() {
    const f = this.coarseShares!;
    const spots = this.cw * this.ch;
    const data = new Uint8Array(spots * IN_PICTURE);
    for (let k = 0; k < spots; k++) for (let l = 0; l < IN_PICTURE; l++) data[k * IN_PICTURE + l] = Math.round(f[k * LANDS.length + l] * 255);
    return { data, wide: this.cw, tall: this.ch, from: [this.minX - COARSE / 2, this.minZ - COARSE / 2] as [number, number], size: [this.cw * COARSE, this.ch * COARSE] as [number, number] };
  }

  /** What its hills are like: how high right here, and how high in this whole land, and how much a glacier's drumlins count. */
  private characterAt(x: number, z: number) {
    if (!this.coarseShares) return { hills: (this.ember ?? this.jade)?.hills(x, z) ?? this.moraine?.hills ?? 1, size: this.route.def.scenery.hills, glacial: this.moraine ? 1 : 0 };
    const shares = this.sharesAt(x, z);
    const [lake, ember, valley, rolling, jade] = shares;
    return {
      hills: lake + valley + (ember > 0.01 ? ember * (this.ember?.hills(x, z) ?? 1) : ember) + rolling * (this.moraine?.hills ?? 1) + (jade > 0.01 ? jade * (this.jade?.hills(x, z) ?? 1) : jade),
      size: LANDS.reduce((sum, l, i) => sum + shares[i] * LAND_DEFS[l].scenery.hills, 0),
      glacial: this.moraine && rolling > 0.02 ? rolling : 0,
    };
  }

  private groundAt(x: number, z: number, { dist, roadY } = this.nearest(x, z)): number {
    // near the road, follow it exactly; further out, drift toward the blend of the road's heights nearby, all the way
    // before the exact nearest-road search ends (BASE_TO < 120 m)
    const blend = smooth((dist - BASE_FROM) / (BASE_TO - BASE_FROM));
    const base = blend > 0 ? roadY + (this.coarse(this.coarseBase, x, z) - roadY) * blend : roadY;
    // The ground mesh's triangles are wider than the road, so one can join the verges on both sides across it: the
    // ground dips under and beside the road (the verge strips in world.ts slope down to meet it) so none can poke up.
    const dip = -ROAD_DIP_M * (1 - smooth((dist - DIP_FULL_M) / (DIP_END_M - DIP_FULL_M)));
    // hills: gentle beside the road, mountains a kilometer out
    const from = dist - this.corridor(x, z, dist);
    const amp = smooth((from - 10) / 160) * Math.min(300, 18 + from * 0.22);
    // the region's character shows far from the road; near it every route is the same gentle verge
    const is = this.characterAt(x, z);
    const scale = 1 + (is.size - 1) * smooth((dist - 300) / 600);
    const hills = is.hills * amp * scale * (0.55 + 0.45 * fbm(x, z));
    const h = base + dip + hills + (is.glacial ? is.glacial * this.moraine!.drumlins(x, z) * smooth((from - 60) / 110) : 0);
    // past the loop, settle onto the plain so the modeled area has no edge
    const edge = Math.min(x - this.minX, this.maxX - x, z - this.minZ, this.maxZ - z);
    const keep = smooth(edge / 500);
    return this.plainY + (h - this.plainY) * keep;
  }

  /** The ground as it's drawn, once that's known (lands.ts). What lies on it goes by that, as its triangles are a meter off here and there. */
  drawn: TerrainGrid | null = null;
  private drawnAt(x: number, z: number) {
    return this.drawn ? gridHeightAt(this.drawn, x, z) : this.heightAt(x, z);
  }

  /**
   * Where the verge beside the road at d comes down to the ground, on its right (1) or left (-1): how far out, and how high.
   * That's where the way down is the gentlest: as far out as the ground dips beside the road, or at the brink where it falls
   * away to a river or over a cliff. From there on you see the ground itself. With another road near it ends sooner: see `halfway`.
   */
  vergeEnd(d: number, sgn: number): VergeEnd {
    const p = routeAt(this.route, d);
    const half = this.meets.some(([a, b]) => d > a && d < b) && this.halfway(p, sgn);
    if (half) return half;
    const reach = this.vergeReach(d, sgn);
    const [dip, deepest] = [p.y - ROAD_DIP_M, p.y - VERGE_DEEP_M];
    const ground = (l: number) => Math.min(dip, this.drawnAt(p.x - p.dz * l * sgn, p.z + p.dx * l * sgn));
    const steep = (l: number, y: number) => (p.y + VERGE_UP_M - y + VERGE_TUCK_M) / (l - ROAD_HALF);
    let last = { l: reach, y: ground(reach) };
    let [end, least] = [last, last.y < deepest ? Infinity : steep(last.l, last.y)];
    const look = (DIP_FULL_M - VERGE_FROM_M) / 10;
    // from the outside in, until even level ground wouldn't make for a gentler one: mostly that's at once
    for (let l = reach - look; l > VERGE_FROM_M - look / 2 && steep(l, dip) < least; l -= look) {
      const y = ground(l);
      // as deep as it goes is somewhere on the way there
      const ends = last.y < deepest && y > deepest ? [{ l: l + (look * (y - deepest)) / (y - last.y), y: deepest }, { l, y }] : [{ l, y }];
      for (const to of ends) if (to.y >= deepest && steep(to.l, to.y) < least) [end, least] = [to, steep(to.l, to.y)];
      last = { l, y };
    }
    if (least === Infinity) end = last;
    return { l: end.l, y: end.y - VERGE_TUCK_M };
  }

  /**
   * Where another road leaves this one or joins it, their verges meet halfway between the two. That's as high as both roads
   * where those part, and lower the further apart they are: one gentle hollow, with no crease along the middle.
   */
  private halfway(p: { x: number; y: number; z: number; dx: number; dz: number }, sgn: number): VergeEnd | null {
    const other = (l: number) => this.linked(p.x - p.dz * l * sgn, p.z + p.dx * l * sgn);
    // on this side of it, that is: not on the other, nor on the very same line
    if (other(DIP_FULL_M).off > DIP_FULL_M - APART_M) return null;
    let [l, at] = [ROAD_HALF, other(ROAD_HALF)];
    if (at.off < ROAD_HALF) return null;
    // every meter out is nearly one nearer to the other
    for (let i = 0; i < 8 && Math.abs(at.off - l) > 0.001; i++) at = other((l += (at.off - l) / 2));
    const wide = (l - ROAD_HALF) / (DIP_FULL_M - ROAD_HALF);
    const by = ((at.y - p.y) / 2) * (1 - smooth((wide - BETWEEN_TO) / (1 - BETWEEN_TO)));
    return { l, y: p.y + by + VERGE_UP_M - BETWEEN_DEEP_M * wide ** 2, between: true };
  }

  /** It ends no further out than this: in a tight bend short of the middle of that, past which it would fold over itself. */
  private vergeReach(d: number, sgn: number) {
    const { route } = this;
    let reach = DIP_FULL_M;
    let p = routeAt(route, d - BEND_STEPS * route.stepM);
    for (let k = 1 - BEND_STEPS; k <= BEND_STEPS; k++) {
      const q = routeAt(route, d + k * route.stepM);
      // how far out a line across the road at one point meets that at the next, if it's on this side
      const l = ((q.x - p.x) * q.dx + (q.z - p.z) * q.dz) / ((p.dx * q.dz - p.dz * q.dx) * sgn);
      if (l > 0) reach = Math.min(reach, l - VERGE_SHORT_M);
      p = q;
    }
    return Math.max(VERGE_FROM_M, reach);
  }

  /** Height of the verge `l` meters right of the road at d (place.ts), or of the ground where that's higher, or the verge has come down to it. `ends` is where it does, if that's known. */
  vergeAt(d: number, l: number, ends?: VergeEnd) {
    const p = routeAt(this.route, d);
    const from = p.y + VERGE_UP_M;
    if (Math.abs(l) <= ROAD_HALF) return from;
    const end = ends ?? this.vergeEnd(d, Math.sign(l));
    const ground = this.drawnAt(p.x - p.dz * l, p.z + p.dx * l);
    // past its end the ground may fall away, down to a river or the next leg of a zigzag; but between two roads the other's verge begins there
    if (Math.abs(l) > end.l && !end.between) return ground;
    return Math.max(from + (end.y - from) * Math.min(1, (Math.abs(l) - ROAD_HALF) / (end.l - ROAD_HALF)), ground);
  }

  /**
   * How far the nearest of those roads (by number) is, and how high it is there, if it's anywhere near (m). `known`
   * remembers which of the stretches round a cell are theirs: mostly none, and this gets asked all along every road.
   */
  protected toRoads(x: number, z: number, nths: number[], known: Map<number, Int32Array>) {
    const { xs, ys, zs, starts, points } = this;
    let [off, y] = [Infinity, 0];
    const cell = points.cellAt(x, z);
    let theirs = known.get(cell);
    if (!theirs) {
      const round = points.round(x, z);
      known.set(cell, (theirs = round.filter((_, s) => nths.some((n) => round[s & ~1] >= starts[n] && round[s & ~1] < starts[n + 1]))));
    }
    for (let s = 0; s < theirs.length; s += 2)
      for (let k = theirs[s]; k < theirs[s + 1]; k++) {
        const d = Math.sqrt((xs[k] - x) ** 2 + (zs[k] - z) ** 2);
        // even the piece of road from here to the next point comes no nearer
        if (d - points.apart > off) {
          k += points.skip(d, off) - 1;
          continue;
        }
        const next = this.beside(k)[1];
        const [bx, bz] = [xs[next] - xs[k], zs[next] - zs[k]];
        const t = Math.min(1, Math.max(0, ((x - xs[k]) * bx + (z - zs[k]) * bz) / (bx * bx + bz * bz || 1)));
        const here = Math.sqrt((x - xs[k] - bx * t) ** 2 + (z - zs[k] - bz * t) ** 2);
        if (here < off) [off, y] = [here, ys[k] + (ys[next] - ys[k]) * t];
      }
    return { off, y };
  }
  /** The same for the road this is the ground of: always far off, but for the world's. */
  offOthers(_x: number, _z: number) {
    return Infinity;
  }
  /** Likewise the road this one leaves or joins, and how high that is; and those that leave or join this one. */
  mainRoad(_x: number, _z: number) {
    return { off: Infinity, y: 0 };
  }
  offBranches(_x: number, _z: number) {
    return Infinity;
  }
  /** And whichever of all those is the nearest, which can only be near it from here to here along it (m). */
  linked(_x: number, _z: number) {
    return { off: Infinity, y: 0 };
  }
  readonly meets: [number, number][] = [];

  /** Is it on the paving of a town? */
  paved(x: number, z: number) {
    return this.lake?.town(x, z) === 0 || !!this.jade?.paved(x, z);
  }
  /** Is this spot nearer this road than any other? Always, but for the world's (worldTerrain.ts). */
  mine(_x: number, _z: number) {
    return true;
  }
  /** Is it wanted for something in another land, or within `margin` of it? Likewise never. */
  taken(_x: number, _z: number, _margin = 0) {
    return false;
  }

  /** Is this spot clear of the road (for trees and rocks)? */
  clearOfRoad(x: number, z: number, margin = 7) {
    return this.nearest(x, z).dist > margin;
  }
}

/** The ground sampled on a square grid, as the 3D mesh draws it. */
export interface TerrainGrid {
  minX: number;
  minZ: number;
  step: number;
  cols: number;
  rows: number;
  heights: Float32Array;
  /**
   * Cells drawn finer, by `j * cols + i`: each split into FINE × FINE smaller ones, with the heights of all their
   * corners, row by row.
   */
  fine: Map<number, Float32Array>;
}

/** how many smaller cells a side a fine cell is split into */
export const FINE = 4;
/**
 * Is a smaller cell split from (i, j) to (i+1, j+1), and not the other way like all else? Along whichever is closer to
 * level: or a shore that runs across the cells would come out in teeth.
 */
export const splitAcross = (h00: number, h10: number, h01: number, h11: number) => Math.abs(h00 - h11) < Math.abs(h10 - h01);

/** the ground is drawn in steps of 2 mm up and down: it's kept in a file (book.ts), and what's in between would double that */
const drawnAt = (y: number) => Math.round(y * 512) / 512;

export const terrainGrid = (t: Terrain, step: number) => finish(gridInSteps(t, step));

/** terrainGrid, a row at a time (steps.ts) */
export function* gridInSteps(t: Terrain, step: number): Steps<TerrainGrid> {
  const cols = Math.ceil((t.maxX - t.minX) / step) + 1;
  const rows = Math.ceil((t.maxZ - t.minZ) / step) + 1;
  const heights = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    yield;
    for (let i = 0; i < cols; i++) {
      heights[j * cols + i] = drawnAt(t.heightAt(t.minX + i * step, t.minZ + j * step));
    }
  }
  const grid: TerrainGrid = { minX: t.minX, minZ: t.minZ, step, cols, rows, heights, fine: new Map() };
  if (!t.river && !t.lake && !t.ember && !t.jade && !t.hollows.length) return grid;
  const isFine = new Set<number>();
  for (const { x, z, r, rounds } of t.hollows) {
    const near = FINE_SHORE_M + step * 0.7;
    const [i0, i1, j0, j1] = [x - r - near - t.minX, x + r + near - t.minX, z - r - near - t.minZ, z + r + near - t.minZ].map((m) => Math.floor(m / step));
    for (let j = Math.max(0, j0); j <= Math.min(rows - 2, j1); j++)
      for (let i = Math.max(0, i0); i <= Math.min(cols - 2, i1); i++) if (Math.abs(edgeOf(rounds, t.minX + (i + 0.5) * step, t.minZ + (j + 0.5) * step)) < near) isFine.add(j * cols + i);
  }
  for (let j = 0; j < rows - 1; j++) {
    yield;
    for (let i = 0; i < cols - 1; i++) if (t.fineAt(t.minX + (i + 0.5) * step, t.minZ + (j + 0.5) * step, step * 0.7)) isFine.add(j * cols + i);
  }
  for (const cell of isFine) {
    yield;
    const [i, j] = [cell % cols, Math.floor(cell / cols)];
    const hs = new Float32Array((FINE + 1) ** 2);
    for (let b = 0; b <= FINE; b++)
      for (let a = 0; a <= FINE; a++) {
        const [u, w] = [a / FINE, b / FINE];
        // along an edge it shares with an ordinary cell it follows that cell's straight side, so no gap shows
        const seam = (a === 0 && !isFine.has(cell - 1)) || (a === FINE && !isFine.has(cell + 1)) || (b === 0 && !isFine.has(cell - cols)) || (b === FINE && !isFine.has(cell + cols));
        const [x, z] = [t.minX + (i + u) * step, t.minZ + (j + w) * step];
        hs[b * (FINE + 1) + a] = drawnAt(seam ? gridHeightAt(grid, x, z, cell) : t.heightAt(x, z));
      }
    grid.fine.set(cell, hs);
  }
  return grid;
}

/**
 * Height of the drawn mesh at a point: each grid cell is two triangles split along the diagonal from (i+1, j) to
 * (i, j+1), matching the index order in world.ts, but for some of the smaller ones (`splitAcross`).
 */
export function gridHeightAt(g: TerrainGrid, x: number, z: number, cell?: number): number {
  const fx = (x - g.minX) / g.step;
  const fz = (z - g.minZ) / g.step;
  // the cell it's in, unless told which (a point on the edge of two)
  const i = cell === undefined ? Math.min(g.cols - 2, Math.max(0, Math.floor(fx))) : cell % g.cols;
  const j = cell === undefined ? Math.min(g.rows - 2, Math.max(0, Math.floor(fz))) : Math.floor(cell / g.cols);
  let u = fx - i;
  let w = fz - j;
  let h = (ii: number, jj: number) => g.heights[(j + jj) * g.cols + i + ii];
  const fine = g.fine.get(j * g.cols + i);
  if (fine) {
    const [a, b] = [u, w].map((k) => Math.min(FINE - 1, Math.max(0, Math.floor(k * FINE))));
    h = (ii, jj) => fine[(b + jj) * (FINE + 1) + a + ii];
    [u, w] = [u * FINE - a, w * FINE - b];
    if (splitAcross(h(0, 0), h(1, 0), h(0, 1), h(1, 1))) return h(0, 0) + (w > u ? (h(0, 1) - h(0, 0)) * w + (h(1, 1) - h(0, 1)) * u : (h(1, 0) - h(0, 0)) * u + (h(1, 1) - h(1, 0)) * w);
  }
  if (u + w <= 1) return h(0, 0) + (h(1, 0) - h(0, 0)) * u + (h(0, 1) - h(0, 0)) * w;
  return h(1, 1) + (h(0, 1) - h(1, 1)) * (1 - u) + (h(1, 0) - h(1, 1)) * (1 - w);
}

/** A background peak: a cone standing on the plain. */
export interface Peak {
  x: number;
  z: number;
  radius: number;
  height: number;
}

/**
 * Where the far peaks stand: in a ring wholly outside the modeled ground, so none can reach the road (a cone beside
 * a bend once rose through it in the prototype).
 */
export function peaksFor(t: Terrain, rand: () => number, count = 40): Peak[] {
  const cx = (t.minX + t.maxX) / 2;
  const cz = (t.minZ + t.maxZ) / 2;
  const half = Math.max(t.maxX - t.minX, t.maxZ - t.minZ) / 2;
  const out: Peak[] = [];
  for (let i = 0; i < count; i++) {
    const ang = rand() * Math.PI * 2;
    const height = 380 + rand() * 520;
    const radius = height * (0.9 + rand() * 0.6);
    // the modeled square fits inside a circle of radius half·√2; the cone's base stays outside that
    const dist = half * Math.SQRT2 + radius + 100 + rand() * 1200;
    out.push({ x: cx + Math.cos(ang) * dist, z: cz + Math.sin(ang) * dist, radius, height });
  }
  return out;
}
