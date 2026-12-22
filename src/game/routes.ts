/**
 * Routes: closed loops ridden in laps.
 *
 * A route is a closed path on the ground plus an elevation profile along it. The path is a wobbly circle drawn in
 * polar form (radius = R·(1 + Σ a·cos(kθ + φ))), so it always closes and never crosses itself, or a line drawn from
 * corner to corner (roadLine.ts); it's then resampled every few metres of road. Elevation comes from a hand-shaped
 * gradient profile, nudged so a lap ends at the height it started.
 *
 * Everything else (speed on hills, the trainer's gradient, the 3D scene, quests) asks `routeAt(route, d)`, where d is
 * the distance ridden: it wraps around the loop, so d keeps growing lap after lap.
 */

import { bump, plateau } from './ease';
import { LAKE_AT, LAKE_LINE, lakeDescent, lakeGrade } from './lakeLoop';
import { resample, type RoadLine } from './roadLine';
import type { Segment, SegmentKind } from './segments';

/** the road's points are this far apart, unless a route has corners too tight for it (m) */
const STEP_M = 5;

export type RouteId = 'valley' | 'rolling' | 'emberwood' | 'lake';

export interface RouteDef {
  id: RouteId;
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
  segments: Omit<Segment, 'id'>[];
  /** goes up when the road changes so much that times from before would be unfair to race: they're then filed apart */
  edition?: number;
  /** altitude at the start line (m) */
  baseAltM: number;
  /** how big the region's far hills are (1 = normal); its colours are in ride3d/looks.ts and its trees in ride3d/trees.ts */
  scenery: { hills: number };
}

export interface Route {
  def: RouteDef;
  id: RouteId;
  name: string;
  region: string;
  lengthM: number;
  /** how far apart the points of xs, zs, ys and grades are along the road (m) */
  stepM: number;
  /** every climb and sprint, in order along the loop */
  segments: Segment[];
  /** the whole loop, from the start line round to it again: timed like they are, and alongside them */
  lap: Segment;
  /** waystones: one per kilometre, half a kilometre in */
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

/**
 * Hollowbrook's hills: hard efforts of 40 to 90 seconds, with two or three easier minutes after each, and all of them
 * well short of Silvermere's climb. Each goes up by `gainM` from its foot to its top, then down by `fallM` to the dip:
 * every other one only part of the way, so the next starts higher.
 * The railway's bridges are in three of the dips and its tunnel is under Thornback Rise (ride3d/rail.ts), and the
 * sprints are on the level.
 */
const ROLLERS = [
  { foot: 550, top: 820, dip: 1480, gainM: 16, fallM: 10 },
  { foot: 2150, top: 2480, dip: 3250, gainM: 19, fallM: 25 },
  { foot: 3720, top: 3960, dip: 4900, gainM: 17, fallM: 9 },
  { foot: 5150, top: 5500, dip: 6560, gainM: 21, fallM: 29 },
  // with a sprint along the top
  { foot: 6950, top: 7210, dip: 8420, gainM: 15, fallM: 8, downFrom: 7760 },
  { foot: 8500, top: 8850, dip: 9920, gainM: 21, fallM: 28 },
  { foot: 10_430, top: 10_660, dip: 11_900, gainM: 16, fallM: 8 },
  { foot: 12_400, top: 12_760, dip: 14_600, gainM: 25, fallM: 33 },
];

/** the gradient (%) at d that climbs `gainM` between a and b, easing in and out */
function slope(d: number, a: number, b: number, gainM: number) {
  const ease = Math.min(120, (b - a) / 4);
  return ((100 * gainM) / (b - a - ease)) * plateau(d, a, b, ease);
}
const rollerGrade = ({ foot, top, dip, gainM, fallM, downFrom = top + 80 }: (typeof ROLLERS)[number], d: number) =>
  slope(d, foot, top, gainM) - slope(d, downFrom, dip, fallM);

export const ROUTE_DEFS: Record<RouteId, RouteDef> = {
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
    region: 'The Hollowbrook Downs',
    blurb: 'Eight short, steep hills a lap, about a minute each, with time to recover in between. Thornback Rise is the last and the hardest.',
    lengthM: 15_000,
    grade: (d) => 0.35 * Math.sin((d / 15_000) * Math.PI * 2 * 21) + ROLLERS.reduce((sum, h) => sum + rollerGrade(h, d), 0),
    path: [
      [2, 0.12, 2.2],
      [3, 0.09, 0.3],
      [4, 0.04, 1.2],
      [7, 0.015, 0],
    ],
    segments: [
      { kind: 'sprint', name: 'Chalk Lane', startM: 1550, endM: 1850 },
      { kind: 'sprint', name: 'Downs Dash', startM: 7450, endM: 7700 },
      // a short, steep one, a longer one, and the hardest
      { kind: 'hill', name: 'Chapel Bank', startM: 3720, endM: 3960 },
      { kind: 'hill', name: 'Stargazer Hill', startM: 8500, endM: 8850 },
      { kind: 'hill', name: 'Thornback Rise', startM: 12_400, endM: 12_760 },
    ],
    // since its hills became eight short ones, instead of gentle ones and a long climb
    edition: 2,
    baseAltM: 110,
    scenery: { hills: 1 },
  },
  lake: {
    id: 'lake',
    name: 'Silvermere Falls',
    region: 'The Silver Lakes',
    blurb: 'Once round the lake: a short, steep zigzag to the top of the falls, a sprint along the beach and another through the harbour town.',
    lengthM: LAKE_LINE.lengthM,
    grade: lakeGrade,
    closing: lakeDescent,
    path: LAKE_LINE,
    // hairpins and street corners
    stepM: 2.5,
    segments: [
      { kind: 'climb', name: 'Cascade Climb', startM: Math.round(LAKE_AT.foot + 5), endM: Math.round(LAKE_AT.top) },
      { kind: 'sprint', name: 'Beach Parade', startM: Math.round(LAKE_AT.beach - 190), endM: Math.round(LAKE_AT.beach + 60) },
      // into town along the harbour, done before the start line
      { kind: 'sprint', name: 'Harbour Street', startM: 11_300, endM: 11_600 },
    ],
    baseAltM: 200,
    scenery: { hills: 1.3 },
  },
  emberwood: {
    id: 'emberwood',
    name: 'Emberwood Peaks',
    region: 'The Ember Highlands',
    blurb: 'Forest roads and one big climb: Emberpeak, 3.3 km at about 6%, with a kick near the top.',
    lengthM: 14_000,
    grade: (d) =>
      1.4 * Math.sin((d / 14_000) * Math.PI * 2 * 13) +
      0.9 * Math.sin((d / 14_000) * Math.PI * 2 * 5 + 2) +
      // Emberpeak
      6.0 * plateau(d, 3400, 6800, 350) +
      3.2 * bump(d, 6000, 260) -
      // the descent
      7.6 * plateau(d, 7000, 9600, 300) +
      // two rollers before the line
      4.5 * bump(d, 11_300, 220) -
      4.5 * bump(d, 11_900, 220) +
      3.5 * bump(d, 12_700, 180) -
      3.5 * bump(d, 13_150, 180),
    path: [
      [2, 0.14, 1.1],
      [3, 0.1, 2.6],
      [5, 0.03, 0.9],
    ],
    segments: [
      { kind: 'climb', name: 'Emberpeak', startM: 3450, endM: 6900 },
      // a run-in towards the line
      { kind: 'sprint', name: 'Cinder Straight', startM: 13_300, endM: 13_600 },
    ],
    baseAltM: 220,
    scenery: { hills: 1.6 },
  },
};

/** in the order they're offered: the easiest first */
export const ROUTE_IDS = Object.keys(ROUTE_DEFS) as RouteId[];
export const DEFAULT_ROUTE: RouteId = 'valley';
export const isRouteId = (x: unknown): x is RouteId => typeof x === 'string' && x in ROUTE_DEFS;

/** Build a route's path and elevation. Cached: routes never change. */
const cache = new Map<RouteId, Route>();
export function getRoute(id: RouteId): Route {
  let r = cache.get(id);
  if (!r) cache.set(id, (r = buildRoute(ROUTE_DEFS[id])));
  return r;
}

/** Saved times are filed under these ids, so they can't change. (Climbs came first, and have no kind in theirs.) */
const timesUnder = ({ id, edition }: RouteDef) => (edition ? `${id}-${edition}` : id);
function segmentId(def: RouteDef, { kind, name }: Omit<Segment, 'id'>) {
  const route = timesUnder(def);
  const slug = name.toLowerCase().replace(/\s+/g, '-');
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
    // centre the loop on the start line, so world coordinates near the rider stay small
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
    id: def.id,
    name: def.name,
    region: def.region,
    lengthM,
    stepM,
    segments: def.segments.map((s) => ({ ...s, id: segmentId(def, s) })).sort((a, b) => a.startM - b.startM),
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

/** Distance into the current lap. */
export const lapPos = (r: Route, d: number) => ((d % r.lengthM) + r.lengthM) % r.lengthM;
/** Laps finished after riding d metres. */
export const lapsDone = (r: Route, d: number) => Math.floor(Math.max(0, d) / r.lengthM);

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

/**
 * Which way someone riding at distance d faces, up or down hill too (not a unit vector). The road is straight between
 * samples, so this is taken from one sample behind to one ahead, or they'd turn in steps.
 */
export function facingAt(r: Route, d: number) {
  const [a, b] = [routeAt(r, d - r.stepM), routeAt(r, d + r.stepM)];
  return { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
}

/** Elevation for the next `spanM` metres from d, in `count` points: the "next 3 km" strip. */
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
  const seg = ahead ?? segs[0];
  return { seg, toStartM: seg.startM - p + (ahead ? 0 : r.lengthM), on: false, progress: 0 };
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
