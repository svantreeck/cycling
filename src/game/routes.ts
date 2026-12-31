/**
 * Routes: closed loops ridden in laps.
 *
 * A route is a closed path on the ground plus an elevation profile along it. The path is a wobbly circle drawn in
 * polar form (radius = R·(1 + Σ a·cos(kθ + φ))), so it always closes and never crosses itself, or a line drawn from
 * corner to corner (roadLine.ts); it's then resampled every few meters of road. Elevation comes from a hand-shaped
 * gradient profile, nudged so a lap ends at the height it started.
 *
 * Everything else (speed on hills, the trainer's gradient, the 3D scene, quests) asks `routeAt(route, d)`, where d is
 * the distance ridden: it wraps around the loop, so d keeps growing lap after lap.
 */

import { EMBER_AT, EMBER_LINE, emberDescent, emberGrade } from './emberLoop';
import { JADE_DEF } from './jadeLoop';
import { BIGGEST, HILLS_M, rollerGrade } from './rollers';
import { LAKE_AT, LAKE_LINE, lakeDescent, lakeGrade } from './lakeLoop';
import { resample, type RoadLine } from './roadLine';
import type { Segment, SegmentKind } from './segments';

/** the road's points are this far apart, unless a route has corners too tight for it (m) */
const STEP_M = 5;

/** the lands that have a route of their own */
export type SoloId = 'valley' | 'rolling' | 'emberwood' | 'lake';
/** the lands there are, each with scenery of its own: Jadewater is only in the world */
export type LandId = SoloId | 'jade';
/** what can be ridden: a loop round one of them, or all of them joined up (game/world) */
export type RouteId = SoloId | 'world';

/** `timesAs`: the name its saved times are filed under, for one that has been renamed since */
type SegmentDef = Omit<Segment, 'id'> & { timesAs?: string };

export interface RouteDef {
  id: LandId;
  name: string;
  /** the region the route is in, shown above its name */
  region: string;
  blurb: string;
  lengthM: number;
  /** gradient in % at distance d along the loop (before the closing correction) */
  grade: (d: number) => number;
  /** where the closing correction goes, by weight: all round the loop, unless it says otherwise */
  closing?: (d: number) => number;
  /** the path: a polar shape, [harmonic k, amplitude a, phase φ][], or a line */
  path: [number, number, number][] | RoadLine;
  /** how far apart its points are (m) */
  stepM?: number;
  /** climbs and hills, from the start arch to the top, and flat stretches to sprint, from the banner to the line */
  segments: SegmentDef[];
  /** goes up when the road changes so much that times from before would be unfair to race: they're then filed apart */
  edition?: number;
  /** altitude at the start line (m) */
  baseAltM: number;
  /** how big the region's far hills are (1 = normal); its colors are in ride3d/looks.ts and its trees in ride3d/trees.ts */
  scenery: { hills: number };
}

export interface Route {
  def: Pick<RouteDef, 'blurb' | 'scenery' | 'baseAltM'>;
  id: RouteId;
  /** whose scenery it has */
  land: LandId;
  /** just a way from one of the world's roads to another: nothing of that land stands along it but its fields and trees */
  link?: boolean;
  /** it doesn't come round to its own start: a road of the world's that ends in another, or a ride through several */
  open?: boolean;
  /** how much road there is behind its start (m); only for an open one */
  leadM?: number;
  name: string;
  region: string;
  lengthM: number;
  /** how far apart the points of xs, zs, ys and grades are along the road (m) */
  stepM: number;
  /** every climb and sprint, in order along the loop */
  segments: Segment[];
  /** the whole loop, from the start line round to it again: timed like they are, and alongside them */
  lap: Segment;
  /** the laps there are along an open one, which may overlap */
  laps?: Segment[];
  /** every start line there is on it, by distance (linesOf) */
  lines?: number[];
  /** where each kilometer's XP comes in: half a kilometer in, and every one after that */
  waystones: number[];
  xs: Float32Array;
  zs: Float32Array;
  ys: Float32Array;
  grades: Float32Array;
  minY: number;
  maxY: number;
  /** total climbing in one lap (m) */
  ascentM: number;
}

export const ROUTE_DEFS: Record<SoloId, RouteDef> = {
  valley: {
    id: 'valley',
    name: 'Willow Valley Flats',
    region: 'Willowmere Vale',
    blurb: 'Flat river roads. Steady and smooth: made for endurance rides and intervals.',
    lengthM: 10_000,
    grade: (d) => 0.6 * Math.sin((d / 10_000) * Math.PI * 2 * 3) + 0.35 * Math.sin((d / 10_000) * Math.PI * 2 * 7 + 1),
    path: [
      [2, 0.16, 0.4],
      [3, 0.07, 1.9],
      [5, 0.025, 0.2],
    ],
    segments: [
      { kind: 'sprint', name: 'Millrace Straight', startM: 1550, endM: 1850 },
      { kind: 'sprint', name: 'Ferry Lane', startM: 5550, endM: 5800 },
      { kind: 'sprint', name: 'Reedbank Sprint', startM: 8250, endM: 8650 },
    ],
    baseAltM: 40,
    scenery: { hills: 0.6 },
  },
  rolling: {
    id: 'rolling',
    name: 'Hollowbrook Rollers',
    region: 'The Hollowbrook Moraine',
    blurb: 'Twelve rollers left by a glacier, in three runs: carry your speed down one and partway up the next. Thornback Rise, the last, is the big one.',
    lengthM: HILLS_M,
    grade: rollerGrade,
    path: [
      [2, 0.12, 2.2],
      [3, 0.09, 0.3],
      [4, 0.04, 1.2],
      [7, 0.015, 0],
    ],
    segments: [
      // on the level, between the runs of hills
      { kind: 'sprint', name: 'Kettle Lane', startM: 1060, endM: 1360 },
      { kind: 'sprint', name: 'Esker Dash', startM: 4090, endM: 4340 },
      // the biggest of each run
      ...['Chapel Bank', 'Stargazer Hill', 'Thornback Rise'].map((name, i) => ({ kind: 'hill' as const, name, startM: BIGGEST[i].foot, endM: BIGGEST[i].top })),
    ],
    // since its hills became rollers, instead of eight short, steep ones
    edition: 3,
    baseAltM: 110,
    scenery: { hills: 1 },
  },
  lake: {
    id: 'lake',
    name: 'Silvermere Falls',
    region: 'The Silver Lakes',
    blurb: 'Once around the lake: a short, steep zigzag to the top of the falls, a sprint along the beach and another through the harbor town.',
    lengthM: LAKE_LINE.lengthM,
    grade: lakeGrade,
    closing: lakeDescent,
    path: LAKE_LINE,
    // hairpins and street corners
    stepM: 2.5,
    segments: [
      { kind: 'climb', name: 'Cascade Climb', startM: Math.round(LAKE_AT.foot + 5), endM: Math.round(LAKE_AT.top) },
      { kind: 'sprint', name: 'Beach Parade', startM: Math.round(LAKE_AT.beach - 190), endM: Math.round(LAKE_AT.beach + 60) },
      // into town along the harbor, done before the start line
      { kind: 'sprint', name: 'Harbor Street', timesAs: 'Harbour Street', startM: 11_300, endM: 11_600 },
    ],
    baseAltM: 196.05,
    scenery: { hills: 1.3 },
  },
  emberwood: {
    id: 'emberwood',
    name: 'Emberwood Peaks',
    region: 'The Ember Highlands',
    blurb: 'One long climb: Emberpeak, 6 km at a steady 5%, through the forest and up two sets of switchbacks to a ski village in the snow.',
    lengthM: EMBER_LINE.lengthM,
    grade: emberGrade,
    closing: emberDescent,
    path: EMBER_LINE,
    // hairpins
    stepM: 2.5,
    segments: [
      { kind: 'climb', name: 'Emberpeak', startM: EMBER_AT.foot, endM: EMBER_AT.top },
      // a run-in toward the line
      { kind: 'sprint', name: 'Cinder Straight', startM: EMBER_AT.sprint, endM: EMBER_AT.sprint + 300 },
    ],
    // since its climb became nearly twice as long
    edition: 2,
    baseAltM: 220,
    scenery: { hills: 1.6 },
  },
};

/** the easiest first */
export const ROUTE_IDS = Object.keys(ROUTE_DEFS) as SoloId[];
/** every land's road */
export const LAND_DEFS: Record<LandId, RouteDef> = { ...ROUTE_DEFS, jade: JADE_DEF };
export const LAND_IDS = Object.keys(LAND_DEFS) as LandId[];
export const isSoloId = (x: unknown): x is SoloId => typeof x === 'string' && x in ROUTE_DEFS;
export const isRouteId = (x: unknown): x is RouteId => x === 'world' || isSoloId(x);

/** Build a route's path and elevation. Cached: routes never change. */
const cache = new Map<SoloId, Route>();
export function getRoute(id: SoloId): Route {
  let r = cache.get(id);
  if (!r) cache.set(id, (r = buildRoute(ROUTE_DEFS[id])));
  return r;
}

/** The world's name: all the lands joined up (game/world), and since then the only way to ride them. */
export const WORLD_NAME = 'The Grand Tour';

/** Saved times are filed under these ids, so they can't change. (Climbs came first, and have no kind in theirs.) */
export const timesUnder = ({ id, edition }: RouteDef) => (edition ? `${id}-${edition}` : id);
function segmentId(def: RouteDef, { kind, name, timesAs = name }: SegmentDef) {
  const route = timesUnder(def);
  const slug = timesAs.toLowerCase().replace(/\s+/g, '-');
  return kind === 'climb' ? `${route}:${slug}` : `${route}:${kind}:${slug}`;
}

/** A polar curve as `n` points along it, `stepM` apart. */
function polarPath(shape: [number, number, number][], n: number, stepM: number) {
  // drawn finely and measured first
  const DENSE = 8192;
  const px = new Float64Array(DENSE + 1);
  const pz = new Float64Array(DENSE + 1);
  const cum = new Float64Array(DENSE + 1);
  for (let i = 0; i <= DENSE; i++) {
    const th = (i / DENSE) * Math.PI * 2;
    let r = 1;
    for (const [k, a, ph] of shape) r += a * Math.cos(k * th + ph);
    px[i] = Math.cos(th) * r;
    pz[i] = Math.sin(th) * r;
    if (i > 0) cum[i] = cum[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]);
  }
  const scale = (n * stepM) / cum[DENSE];
  const xs = new Float32Array(n);
  const zs = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const target = (i * stepM) / scale;
    while (j < DENSE - 1 && cum[j + 1] < target) j++;
    const t = (target - cum[j]) / (cum[j + 1] - cum[j] || 1);
    // center the loop on the start line, so world coordinates near the rider stay small
    xs[i] = (px[j] + (px[j + 1] - px[j]) * t - px[0]) * scale;
    zs[i] = (pz[j] + (pz[j + 1] - pz[j]) * t - pz[0]) * scale;
  }
  return { xs, zs };
}

export function buildRoute(def: RouteDef): Route {
  const stepM = def.stepM ?? STEP_M;
  const n = Math.round(def.lengthM / stepM);
  const lengthM = n * stepM;
  const { xs, zs } = Array.isArray(def.path) ? polarPath(def.path, n, stepM) : resample(def.path, n);

  // Elevation: the shaped gradient, less what's left over at the end of it, so a lap climbs exactly as much as it descends.
  const raw = new Float64Array(n);
  const share = new Float64Array(n);
  let [over, shares] = [0, 0];
  for (let i = 0; i < n; i++) {
    over += raw[i] = def.grade(i * stepM);
    shares += share[i] = def.closing?.(i * stepM) ?? 1;
  }
  const grades = new Float32Array(n);
  const ys = new Float32Array(n);
  let y = def.baseAltM;
  let minY = Infinity;
  let maxY = -Infinity;
  let ascentM = 0;
  for (let i = 0; i < n; i++) {
    grades[i] = raw[i] - (over / shares) * share[i];
    ys[i] = y;
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    const dy = (grades[i] / 100) * stepM;
    if (dy > 0) ascentM += dy;
    y += dy;
  }

  const waystones: number[] = [];
  for (let k = 0; (k + 0.5) * 1000 < lengthM - 200; k++) waystones.push((k + 0.5) * 1000);

  return {
    def,
    id: def.id === 'jade' ? 'world' : def.id,
    land: def.id,
    name: def.name,
    region: def.region,
    lengthM,
    stepM,
    segments: def.segments.map(({ timesAs, ...s }) => ({ ...s, id: segmentId(def, { ...s, timesAs }) })).sort((a, b) => a.startM - b.startM),
    lap: { kind: 'lap', id: `${timesUnder(def)}:lap`, name: 'Full lap', startM: 0, endM: lengthM },
    waystones,
    xs,
    zs,
    ys,
    grades,
    minY,
    maxY,
    ascentM,
  };
}

/** Something of a route's worked out once, for each route: routes never change. */
export function perRoute<T>(make: (route: Route) => T): (route: Route) => T {
  const made = new WeakMap<Route, { of: T }>();
  return (route) => {
    let m = made.get(route);
    if (!m) made.set(route, (m = { of: make(route) }));
    return m.of;
  };
}

/** Where its start lines are: a loop's is where it begins unless it says otherwise, and an open one may have none. */
export const linesOf = (r: Route): number[] => r.lines ?? (r.open ? [] : [0]);

/** Distance into the current lap; on an open route, just the distance. */
export const lapPos = (r: Route, d: number) => (r.open ? d : ((d % r.lengthM) + r.lengthM) % r.lengthM);
/** Laps finished after riding d meters. */
export const lapsDone = (r: Route, d: number) => (r.open ? (r.laps ?? []).filter((l) => l.endM <= d).length : Math.floor(Math.max(0, d) / r.lengthM));

/** Meters climbed after riding d meters from the start line. */
export function climbedM(r: Route, d: number): number {
  const laps = r.open ? 0 : lapsDone(r, d);
  let up = laps * r.ascentM;
  const rest = Math.max(0, d) - laps * r.lengthM;
  const from = Math.round((r.leadM ?? 0) / r.stepM);
  for (let i = 0; i * r.stepM < rest && from + i < r.grades.length; i++) {
    const m = Math.min(r.stepM, rest - i * r.stepM);
    up += Math.max(0, (r.grades[from + i] / 100) * m);
  }
  return up;
}

export interface RoutePoint {
  x: number;
  y: number;
  z: number;
  /** unit direction of travel on the ground */
  dx: number;
  dz: number;
  /** gradient in % */
  grade: number;
}

/** Position, direction and gradient at distance d (any lap), interpolated between samples. */
export function routeAt(r: Route, d: number): RoutePoint {
  if (r.open) return alongOpen(r, d);
  const n = r.xs.length;
  const f = lapPos(r, d) / r.stepM;
  const i = Math.floor(f) % n;
  const t = f - Math.floor(f);
  const j = (i + 1) % n;
  const k = (i + 2) % n;
  const lerp = (a: Float32Array) => a[i] + (a[j] - a[i]) * t;
  // the last sample's next height is the first one's, which the elevation correction lines up
  const yj = j === 0 ? r.ys[n - 1] + (r.grades[n - 1] / 100) * r.stepM : r.ys[j];
  // direction blends between this segment and the next, so turns are smooth
  const d1x = r.xs[j] - r.xs[i];
  const d1z = r.zs[j] - r.zs[i];
  const d2x = r.xs[k] - r.xs[j];
  const d2z = r.zs[k] - r.zs[j];
  let dx = d1x + (d2x - d1x) * t;
  let dz = d1z + (d2z - d1z) * t;
  const len = Math.hypot(dx, dz) || 1;
  dx /= len;
  dz /= len;
  return { x: lerp(r.xs), y: r.ys[i] + (yj - r.ys[i]) * t, z: lerp(r.zs), dx, dz, grade: lerp(r.grades) };
}

/** The same on an open route, which runs straight on past either end. */
function alongOpen(r: Route, d: number): RoutePoint {
  const last = r.xs.length - 1;
  const f = (d + (r.leadM ?? 0)) / r.stepM;
  const i = Math.min(last - 1, Math.max(0, Math.floor(f)));
  const [t, k] = [f - i, Math.min(last - 1, i + 1)];
  const lerp = (a: Float32Array) => a[i] + (a[i + 1] - a[i]) * t;
  const turn = Math.min(1, Math.max(0, t));
  const dir = (a: Float32Array) => (a[i + 1] - a[i]) * (1 - turn) + (a[k + 1] - a[k]) * turn;
  const [dx, dz] = [dir(r.xs), dir(r.zs)];
  const len = Math.hypot(dx, dz) || 1;
  // on past its ends it's level
  const [g0, g1] = [r.grades[i], r.grades[Math.min(last, i + 1)]];
  return { x: lerp(r.xs), y: r.ys[i] + (r.ys[i + 1] - r.ys[i]) * turn, z: lerp(r.zs), dx: dx / len, dz: dz / len, grade: g0 + (g1 - g0) * turn };
}

/**
 * Which way someone riding at distance d faces, up or down hill too (not a unit vector). The road is straight between
 * samples, so this is taken from one sample behind to one ahead, or they'd turn in steps.
 */
export function facingAt(r: Route, d: number) {
  const [a, b] = [routeAt(r, d - r.stepM), routeAt(r, d + r.stepM)];
  return { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
}

/** Elevation for the next `spanM` meters from d, in `count` points: the "next 3 km" strip. */
export function elevationAhead(r: Route, d: number, spanM = 3000, count = 120): { d: number; y: number }[] {
  const out: { d: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const at = d + (spanM * i) / (count - 1);
    out.push({ d: at, y: routeAt(r, at).y });
  }
  return out;
}

/** A route's climbs, or its sprints. */
export const segmentsOf = (r: Route, kind: SegmentKind) => r.segments.filter((s) => s.kind === kind);

/**
 * The segment you're on, or the next one ahead (this lap or the next), with the distance to its start. `kind` limits
 * it to climbs or sprints.
 */
export function nextSegment(r: Route, d: number, kind?: SegmentKind): { seg: Segment; toStartM: number; on: boolean; progress: number } | null {
  const segs = kind ? segmentsOf(r, kind) : r.segments;
  if (!segs.length) return null;
  const p = lapPos(r, d);
  const on = segs.find((s) => p >= s.startM && p < s.endM);
  if (on) return { seg: on, toStartM: 0, on: true, progress: (p - on.startM) / (on.endM - on.startM) };
  // none further on in this lap: the first one of the next
  const ahead = segs.find((s) => s.startM > p);
  if (!ahead && r.open) return null;
  const seg = ahead ?? segs[0];
  return { seg, toStartM: seg.startM - p + (ahead ? 0 : r.lengthM), on: false, progress: 0 };
}

/** The segment an attempt that began at `startD` is at: an open route can come to the same one several times. */
export const segmentOf = (r: Route, id: string, startD: number) => {
  const all = r.segments.filter((s) => s.id === id);
  return all.length > 1 ? all.reduce((a, b) => (Math.abs(b.startM - startD) < Math.abs(a.startM - startD) ? b : a)) : all[0];
};

/** The lap you're in at d, if any: from which distance to which. An open route may have two there: then the one from the line at `from`. */
export function lapAt(r: Route, d: number, from?: number): { lap: Segment; from: number; to: number } | null {
  if (!r.open) {
    const start = lapsDone(r, d) * r.lengthM;
    return { lap: r.lap, from: start, to: start + r.lengthM };
  }
  const here = r.laps?.filter((l) => d >= l.startM && d < l.endM) ?? [];
  const lap = here.find((l) => l.startM === from) ?? here[0];
  return lap ? { lap, from: lap.startM, to: lap.endM } : null;
}

/** Length (m), height gained (m) and average gradient (%) of a climb. */
export function climbStats(r: Route, c: Segment) {
  const lengthM = c.endM - c.startM;
  const gainM = routeAt(r, c.endM).y - routeAt(r, c.startM).y;
  return { lengthM, gainM, avgGrade: (gainM / lengthM) * 100 };
}

/** What's left of a climb from `pos` in the lap, or all of it from before the start: height (m) and average gradient (%). */
export function climbLeft(r: Route, c: Segment, pos: number) {
  const from = Math.min(c.endM, Math.max(c.startM, pos));
  const gainM = Math.max(0, routeAt(r, c.endM).y - routeAt(r, from).y);
  return { gainM, avgGrade: c.endM > from ? (gainM / (c.endM - from)) * 100 : 0 };
}
