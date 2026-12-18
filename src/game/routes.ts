/**
 * Routes: closed loops ridden in laps.
 *
 * A route is a closed path on the ground plus an elevation profile along it. The path is a wobbly circle drawn in
 * polar form (radius = R·(1 + Σ a·cos(kθ + φ))), so it always closes and never crosses itself; it's then resampled
 * every SAMPLE_M metres of road. Elevation comes from a hand-shaped gradient profile, nudged so a lap ends at the
 * height it started.
 *
 * Everything else (speed on hills, the trainer's gradient, the 3D scene, quests) asks `routeAt(route, d)`, where d is
 * the distance ridden: it wraps around the loop, so d keeps growing lap after lap.
 */

export const SAMPLE_M = 5;

export type RouteId = 'valley' | 'rolling' | 'emberwood';

export interface Climb {
  id: string;
  name: string;
  /** distance along the loop of the start arch and the summit */
  startM: number;
  summitM: number;
}

/** A flat stretch timed flat out: start banner to finish line. */
export interface Sprint {
  id: string;
  name: string;
  startM: number;
  finishM: number;
}

/** A timed stretch of road, climb or sprint, with its start and end along the loop. */
export interface Segment {
  kind: 'climb' | 'sprint';
  id: string;
  name: string;
  startM: number;
  endM: number;
}

export interface RouteDef {
  id: RouteId;
  name: string;
  /** the region the route is in, shown above its name */
  region: string;
  blurb: string;
  lengthM: number;
  /** gradient in % at distance d along the loop (before the closing correction) */
  grade: (d: number) => number;
  /** polar shape: [harmonic k, amplitude a, phase φ] */
  shape: [number, number, number][];
  climbs: Omit<Climb, 'id'>[];
  /** flat stretches to sprint, timed start to finish */
  sprints: Omit<Sprint, 'id'>[];
  /** altitude at the start line (m) */
  baseAltM: number;
  /** how the region looks: far hills' size (1 = normal), tree colours, grass */
  scenery: { hills: number; trees: string[]; grass: string };
}

export interface Route {
  def: RouteDef;
  id: RouteId;
  name: string;
  region: string;
  lengthM: number;
  climbs: Climb[];
  sprints: Sprint[];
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

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** 1 between a and b, easing in and out over w metres. */
const plateau = (d: number, a: number, b: number, w: number) => smooth((d - a) / w) * (1 - smooth((d - (b - w)) / w));
const bump = (d: number, c: number, w: number) => Math.exp(-(((d - c) / w) ** 2));

export const ROUTE_DEFS: Record<RouteId, RouteDef> = {
  valley: {
    id: 'valley',
    name: 'Willow Valley Loop',
    region: 'Willowmere Vale',
    blurb: 'Flat river roads. Steady and smooth: made for endurance rides and intervals.',
    lengthM: 10_000,
    grade: (d) => 0.6 * Math.sin((d / 10_000) * Math.PI * 2 * 3) + 0.35 * Math.sin((d / 10_000) * Math.PI * 2 * 7 + 1),
    shape: [
      [2, 0.16, 0.4],
      [3, 0.07, 1.9],
      [5, 0.025, 0.2],
    ],
    climbs: [],
    sprints: [
      { name: 'Millrace Straight', startM: 1550, finishM: 1850 },
      { name: 'Ferry Lane', startM: 5550, finishM: 5800 },
      { name: 'Reedbank Sprint', startM: 8250, finishM: 8650 },
    ],
    baseAltM: 40,
    scenery: { hills: 0.6, trees: ['#2f6b3a', '#3c7f43', '#4f8a3a', '#5f9a44', '#2a5e44', '#c9a43a'], grass: '#6a9a4a' },
  },
  rolling: {
    id: 'rolling',
    name: 'Hollowbrook Rollers',
    region: 'The Hollowbrook Downs',
    blurb: 'Short, punchy hills one after another, with Thornback Hill near the end of each lap.',
    lengthM: 15_000,
    grade: (d) =>
      2.6 * Math.sin((d / 15_000) * Math.PI * 2 * 9) +
      1.2 * Math.sin((d / 15_000) * Math.PI * 2 * 4 + 0.7) +
      // Thornback Hill: ~1.3 km at ~5%
      4.2 * plateau(d, 11_400, 12_700, 200) -
      4.2 * plateau(d, 12_900, 14_200, 200),
    shape: [
      [2, 0.12, 2.2],
      [3, 0.09, 0.3],
      [4, 0.04, 1.2],
      [7, 0.015, 0],
    ],
    climbs: [{ name: 'Thornback Hill', startM: 11_450, summitM: 12_750 }],
    sprints: [
      { name: 'Chalk Lane', startM: 1550, finishM: 1850 },
      { name: 'Downs Dash', startM: 7450, finishM: 7700 },
    ],
    baseAltM: 110,
    scenery: { hills: 1, trees: ['#2f6b3a', '#3c7f43', '#2a5e44', '#4f8a3a', '#c8612f', '#d98c2b', '#a8432c'], grass: '#5f8a46' },
  },
  emberwood: {
    id: 'emberwood',
    name: 'Emberwood Loop',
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
    shape: [
      [2, 0.14, 1.1],
      [3, 0.1, 2.6],
      [5, 0.03, 0.9],
    ],
    climbs: [{ name: 'Emberpeak', startM: 3450, summitM: 6900 }],
    // a run-in towards the line
    sprints: [{ name: 'Cinder Straight', startM: 13_300, finishM: 13_600 }],
    baseAltM: 220,
    scenery: { hills: 1.6, trees: ['#c8612f', '#d98c2b', '#a8432c', '#8f2f24', '#e0a03a', '#2a5e44', '#3c5f3a'], grass: '#6b7a3e' },
  },
};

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

const slug = (name: string) => name.toLowerCase().replace(/\s+/g, '-');

export function buildRoute(def: RouteDef): Route {
  const n = Math.round(def.lengthM / SAMPLE_M);
  const lengthM = n * SAMPLE_M;

  // Path: a dense polar curve, measured, then resampled every SAMPLE_M metres of road.
  const DENSE = 8192;
  const px = new Float64Array(DENSE + 1);
  const pz = new Float64Array(DENSE + 1);
  const cum = new Float64Array(DENSE + 1);
  for (let i = 0; i <= DENSE; i++) {
    const th = (i / DENSE) * Math.PI * 2;
    let r = 1;
    for (const [k, a, ph] of def.shape) r += a * Math.cos(k * th + ph);
    px[i] = Math.cos(th) * r;
    pz[i] = Math.sin(th) * r;
    if (i > 0) cum[i] = cum[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1]);
  }
  const scale = lengthM / cum[DENSE];
  const xs = new Float32Array(n);
  const zs = new Float32Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const target = (i * SAMPLE_M) / scale;
    while (j < DENSE - 1 && cum[j + 1] < target) j++;
    const t = (target - cum[j]) / (cum[j + 1] - cum[j] || 1);
    // centre the loop on the start line, so world coordinates near the rider stay small
    xs[i] = (px[j] + (px[j + 1] - px[j]) * t - px[0]) * scale;
    zs[i] = (pz[j] + (pz[j + 1] - pz[j]) * t - pz[0]) * scale;
  }

  // Elevation: the shaped gradient, less its average, so a lap climbs exactly as much as it descends.
  const raw = new Float64Array(n);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += raw[i] = def.grade(i * SAMPLE_M);
  mean /= n;
  const grades = new Float32Array(n);
  const ys = new Float32Array(n);
  let y = def.baseAltM;
  let minY = Infinity;
  let maxY = -Infinity;
  let ascentM = 0;
  for (let i = 0; i < n; i++) {
    grades[i] = raw[i] - mean;
    ys[i] = y;
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    const dy = (grades[i] / 100) * SAMPLE_M;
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
    climbs: def.climbs.map((c) => ({ ...c, id: `${def.id}:${slug(c.name)}` })),
    sprints: def.sprints.map((s) => ({ ...s, id: `${def.id}:sprint:${slug(s.name)}` })),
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
  const f = lapPos(r, d) / SAMPLE_M;
  const i = Math.floor(f) % n;
  const t = f - Math.floor(f);
  const j = (i + 1) % n;
  const k = (i + 2) % n;
  const lerp = (a: Float32Array) => a[i] + (a[j] - a[i]) * t;
  // the last sample's next height is the first one's, which the elevation correction lines up
  const yj = j === 0 ? r.ys[n - 1] + (r.grades[n - 1] / 100) * SAMPLE_M : r.ys[j];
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

export const gradeAt = (r: Route, d: number) => routeAt(r, d).grade;

/** Elevation for the next `spanM` metres from d, in `count` points: the "next 3 km" strip. */
export function elevationAhead(r: Route, d: number, spanM = 3000, count = 120): { d: number; y: number }[] {
  const out: { d: number; y: number }[] = [];
  for (let i = 0; i < count; i++) {
    const at = d + (spanM * i) / (count - 1);
    out.push({ d: at, y: routeAt(r, at).y });
  }
  return out;
}

/** The climb you're on, or the next one ahead within this lap or the next, with the distance to its start arch. */
export function nextClimb(r: Route, d: number): { climb: Climb; toStartM: number; on: boolean; progress: number } | null {
  if (!r.climbs.length) return null;
  const p = lapPos(r, d);
  let best: { climb: Climb; toStartM: number; on: boolean; progress: number } | null = null;
  for (const c of r.climbs) {
    if (p >= c.startM && p < c.summitM) return { climb: c, toStartM: 0, on: true, progress: (p - c.startM) / (c.summitM - c.startM) };
    const to = c.startM > p ? c.startM - p : c.startM + r.lengthM - p;
    if (!best || to < best.toStartM) best = { climb: c, toStartM: to, on: false, progress: 0 };
  }
  return best;
}

/** Every timed stretch of a route, climbs and sprints, in order along the loop. */
export function segments(r: Route): Segment[] {
  return [
    ...r.climbs.map((c): Segment => ({ kind: 'climb', id: c.id, name: c.name, startM: c.startM, endM: c.summitM })),
    ...r.sprints.map((s): Segment => ({ kind: 'sprint', id: s.id, name: s.name, startM: s.startM, endM: s.finishM })),
  ].sort((a, b) => a.startM - b.startM);
}

/**
 * The segment you're on, or the next one ahead (this lap or the next), with the distance to its start. `kind` limits
 * it to climbs or sprints.
 */
export function nextSegment(r: Route, d: number, kind?: Segment['kind']): { seg: Segment; toStartM: number; on: boolean; progress: number } | null {
  const segs = segments(r).filter((s) => !kind || s.kind === kind);
  const p = lapPos(r, d);
  let best: { seg: Segment; toStartM: number; on: boolean; progress: number } | null = null;
  for (const s of segs) {
    if (p >= s.startM && p < s.endM) return { seg: s, toStartM: 0, on: true, progress: (p - s.startM) / (s.endM - s.startM) };
    const to = s.startM > p ? s.startM - p : s.startM + r.lengthM - p;
    if (!best || to < best.toStartM) best = { seg: s, toStartM: to, on: false, progress: 0 };
  }
  return best;
}

/** Length (m) and average gradient (%) of a climb. */
export function climbStats(r: Route, c: Climb) {
  const lengthM = c.summitM - c.startM;
  const gain = routeAt(r, c.summitM).y - routeAt(r, c.startM).y;
  return { lengthM, gainM: gain, avgGrade: (gain / lengthM) * 100 };
}
