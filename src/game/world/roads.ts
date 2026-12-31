/**
 * The world: all the lands joined up, like the petals of a flower. Silvermere is in the middle. At the top of its short
 * climb a road goes off to Emberwood's mountain, which comes down to Willow Valley; the valley's roads and river meet the
 * lake at its low spot, before the beach; Hollowbrook's hills start in the town and come back to the lake there too; and
 * where the lake's road turns east, one goes straight on to Jadewater, and another comes back down to the north shore.
 *
 * Every road is one-way. The lake, the mountain, the valley and Jadewater each come round to their own start, so any of them can be
 * ridden lap after lap; the hills come round by way of the beach and the town. Where one road leaves another is in
 * EXITS, and which way a ride goes at each is up to trip.ts.
 *
 * Places here are as on the map, x going east and z south, with the town in the west. The world itself has the lake where
 * its own route has it (game/lakeLoop.ts), which is the other way round: `turned` goes from one to the other.
 */
import { plateau, smooth } from '../ease';
import { LAKE_AT } from '../lakeLoop';
import { drawLine, resampleOpen, type Corner, type RoadLine } from '../roadLine';
import { firstRollerGrade, HILLS_M, rollerGrade } from '../rollers';
import { JADE_AT } from '../jadeLoop';
import { buildRoute, LAND_DEFS, ROUTE_DEFS, routeAt, type LandId, type Route } from '../routes';

/** the roads that come round to their own start */
export type LoopId = 'lake' | 'mountain' | 'valley' | 'jade';
/** and those that go from one to another; the hills are one of them, though much the longest */
export type LinkId = 'hills' | 'lakeToMountain' | 'mountainToValley' | 'valleyToLake' | 'lakeToValley' | 'hillsToValley' | 'lakeToJade' | 'jadeToLake';
export type RoadId = LoopId | LinkId;

export interface Road {
  id: RoadId;
  route: Route;
  /** where an open one goes when it ends */
  into?: { road: RoadId; d: number };
}

/** Where a road leaves another, and what the choice there is called. */
export interface Exit {
  from: RoadId;
  d: number;
  to: LinkId;
  /** it goes off to this side: 1 right, -1 left */
  side: 1 | -1;
  /** from one street of a town into another, round a corner: they meet in a T (ride3d/tee.ts) */
  corner?: true;
  /** this far on the two are still so close that a rider can swerve from one to the other (m) */
  partsM: number;
  /** and this far on there's grass between them, so that everyone sees which one they're on (m) */
  forksM: number;
}

/** how far apart two roads are at both places, from the middle of one to that of the other (m) */
const SWERVE_M = 2;
const GRASS_M = 9;

/** the road's points are this far apart (m) */
const STEP_M = 2.5;
/** where Emberwood is on the map, from where its own route has it, and how much higher (m) */
const EMBER_BY = [1050, -2660] as const;
const EMBER_UP_M = 41;
/** the valley and its river are this much higher than on their own route, which puts the river's mouth at the lake (m) */
export const VALLEY_UP_M = 158.7;
const VALLEY_M = 10_000;
/** its start line is this far along its road, half a mile before the balloon festival, so that's what a ride from there comes to first (m) */
export const VALLEY_LINE_M = 9000;

const turned = ([x, z]: readonly [number, number]): [number, number] => [-x, -z];
const flip = (cs: Corner[]): Corner[] => cs.map(([x, z, r]) => [-x, -z, r]);
/** the other way round, for a place in the world on the map */
export const onMap = (x: number, z: number): [number, number] => [-x, -z];

/** The corners `corners(k)` gives, with k found that makes the line through them `lengthM` long. */
function drawnTo(lengthM: number, corners: (k: number) => Corner[], open = false): Corner[] {
  let [lo, hi] = [0.6, 1.6];
  for (let i = 0; i < 50; i++) {
    const k = (lo + hi) / 2;
    if (drawLine(corners(k), open).lengthM < lengthM) lo = k;
    else hi = k;
  }
  return corners(hi);
}

/** the lake's road is down from the falls sooner here, to be low where the valley's river goes under it (m past the falls) */
const DOWN_BY_M = 1340;
/** That's here, and the bridge there is this much higher than the rest of the road, for the boats to pass under it (m). */
export const RIVER_BRIDGE_D = 8365;
const HUMP_M = 3.2;
/** it goes up to the bridge and down from it over this distance each, easing in and out over the second (m): back down before the valley's road is anywhere near */
const HUMP_LONG_M = 145;
const HUMP_EASE_M = 45;
/** The gradient that takes, in %: as much down as up, so the rest of the lap stays as high as it is. */
const humpGrade = (d: number) => {
  const side = (from: number) => plateau(d, from, from + HUMP_LONG_M, HUMP_EASE_M);
  return ((HUMP_M * 100) / (HUMP_LONG_M - HUMP_EASE_M)) * (side(RIVER_BRIDGE_D - HUMP_LONG_M) - side(RIVER_BRIDGE_D));
};
const lakeRoad = () => {
  const own = ROUTE_DEFS.lake;
  return buildRoute({ ...own, grade: (d) => own.grade(d) + humpGrade(d), closing: (d) => plateau(d, LAKE_AT.falls + 130, LAKE_AT.falls + DOWN_BY_M, 120) });
};

/** Emberwood's own road, turned round and moved. */
function mountainRoad(): Route {
  const r = buildRoute(ROUTE_DEFS.emberwood);
  const [bx, bz] = turned(EMBER_BY);
  return { ...r, xs: r.xs.map((x) => bx - x), zs: r.zs.map((z) => bz - z), ys: r.ys.map((y) => y + EMBER_UP_M), minY: r.minY + EMBER_UP_M, maxY: r.maxY + EMBER_UP_M };
}
/** A place on Emberwood's own route, in the world, and back again. The turn is half a circle, so ways are the other way round. */
export const fromEmber = (x: number, z: number): [number, number] => [-x - EMBER_BY[0], -z - EMBER_BY[1]];
export const toEmber = fromEmber;

/** The valley's road, counterclockwise: along the south side, up the east, back along the north to the lake, and down the west. */
const VALLEY_FROM = [1500, 900] as const;
const VALLEY: Corner[] = [
  [3000, 2790, 0],
  [3700, 2620, 600],
  [4450, 2860, 350],
  [5000, 2300, 420],
  [4720, 1650, 500],
  [4980, 820, 330],
  [4150, 760, 700],
  [3500, 930, 500],
  [2850, 760, 500],
  [2200, 770, 700],
  [1500, 920, 260],
  [1380, 1500, 500],
  [1560, 2050, 500],
  [1420, 2700, 330],
  [2150, 2980, 500],
];
const valleyCorners = (k: number): Corner[] => VALLEY.map(([x, z, r]) => [VALLEY_FROM[0] + (x - VALLEY_FROM[0]) * k, VALLEY_FROM[1] + (z - VALLEY_FROM[1]) * k, r]);

/**
 * The hills' road leaves the promenade by a street of its own, well past the square: not before a rider has had the harbor's
 * sprint, the line and the way round the square behind them. How far along the promenade, as the world has it.
 */
export const STREET_Z = -233;
/** it turns off as sharply as the corners of the square, after going along the promenade for so long (m) */
const STREET = { r: 14, out: 30 };
/** Out of the town and down behind it, back up into the middle of the land, down again, and up to the beach. */
const HILLS: Corner[] = [
  [-2800, -STREET_Z, 150],
  [-2960, 880, 380],
  [-3520, 1420, 420],
  [-3560, 2080, 420],
  [-2980, 2560, 400],
  [-2330, 2850, 360],
  [-1640, 1990, 500],
  [-1160, 1390, 380],
  [-500, 1750, 400],
  [-430, 2600, 400],
  [210, 3120, 430],
  [1000, 2820, 420],
  [610, 2160, 420],
  [870, 1560, 380],
  [480, 1060, 400],
];
/** how far south those are is stretched to fit, from here */
const HILLS_FROM = 1000;
/** and the way off them to the valley: past the last climb */
const HILLS_OFF_M = 10_690;
/** their start line, by the station halfway: this road isn't a loop, but a round has it in it all the same */
export const HILLS_LINE_M = 4640;

/** how far it goes straight on at each end, and how wide the bends after and before those are (m) */
interface Ends {
  out: number;
  back: number;
  r: number;
  r2: number;
}

/** An open road from one spot to another, meeting each the way it goes there, through `via` in between. */
function joining(from: { x: number; z: number; dx: number; dz: number }, to: { x: number; z: number; dx: number; dz: number }, via: Corner[], { out, back, r, r2 }: Ends): Corner[] {
  return [
    [from.x, from.z, 0],
    [from.x + from.dx * out, from.z + from.dz * out, r],
    ...via,
    [to.x - to.dx * back, to.z - to.dz * back, r2],
    [to.x, to.z, 0],
  ];
}

/** the road it leaves or joins, and where on that */
interface Meets {
  on: Route;
  d: number;
  y: number;
  grade: number;
}
interface LinkSpec {
  land: LandId;
  line: RoadLine;
  name: string;
  region: string;
  from: Meets;
  to: Meets;
}

/** The parts of an open route that follow from where its points are and how high. */
function openRoute(land: LandId, name: string, region: string, xs: Float32Array, zs: Float32Array, ys: Float32Array, def: Route['def']): Route {
  const n = xs.length - 1;
  const grades = Float32Array.from(xs, (_, i) => ((ys[Math.min(n - 1, i) + 1] - ys[Math.min(n - 1, i)]) / STEP_M) * 100);
  let [minY, maxY, ascentM] = [Infinity, -Infinity, 0];
  ys.forEach((y, i) => {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    if (i) ascentM += Math.max(0, y - ys[i - 1]);
  });
  const lengthM = n * STEP_M;
  const waystones: number[] = [];
  for (let at = 500; at < lengthM - 200; at += 1000) waystones.push(at);
  return { def, id: 'world', land, open: true, name, region, lengthM, stepM: STEP_M, lap: { kind: 'lap', id: `world:${name}:lap`, name: 'Full lap', startM: 0, endM: lengthM }, laps: [], lines: [], segments: [], waystones, xs, zs, ys, grades, minY, maxY, ascentM };
}

/** How far on a road that leaves another at `d` has gone this far from it (m). */
function goneBy(m: number, link: Route, from: Route, d: number): number {
  let on = 0;
  for (; ; on += 0.5) {
    const [p, q] = [routeAt(link, on), routeAt(from, d + on)];
    if (Math.hypot(p.x - q.x, p.z - q.z) >= m) return on;
  }
}

/** while the middles of two roads are nearer than this they're one piece of pavement (m) */
const ONE_M = 11;
/** past there, one that leaves another comes to its own height over this distance (m) */
const OWN_M = 130;

/**
 * Where an open road leaves another, or joins one, both lie on the same ground: it's as high as the other is right there,
 * and comes to its own height once they've parted. `d` is where on the other it starts or ends.
 */
function lieOn(xs: Float32Array, zs: Float32Array, ys: Float32Array, other: Route, d: number, end: boolean) {
  const last = xs.length - 1;
  let by = 0;
  let left = -1;
  for (let k = 0; k <= last / 2; k++) {
    const i = end ? last - k : k;
    if (left < 0) {
      let [best, y] = [Infinity, 0];
      // beside it, or a little either way where one bends more than the other
      for (let on = k * STEP_M - 30; on <= k * STEP_M + 30; on += 0.5) {
        const p = routeAt(other, end ? d - on : d + on);
        const off = Math.hypot(p.x - xs[i], p.z - zs[i]);
        if (off < best) [best, y] = [off, p.y];
      }
      if (best < ONE_M) {
        by = y - ys[i];
        ys[i] = y;
        continue;
      }
      left = k;
    }
    const t = ((k - left) * STEP_M) / OWN_M;
    if (t >= 1) return;
    ys[i] += by * (1 - smooth(t));
  }
}

/** A link: as steep at each end as the road it meets there, with one easy curve of a slope between. */
function linkRoute({ land, line, name, region, from, to }: LinkSpec): Route {
  // its points are as good as STEP_M apart: a whole number of steps is what lets a ride go from road to road by their points
  const n = Math.round(line.lengthM / STEP_M);
  const { xs, zs } = resampleOpen(line, n);
  const L = line.lengthM;
  const [g0, g1] = [(from.grade / 100) * L, (to.grade / 100) * L];
  const ys = Float32Array.from(xs, (_, i) => {
    const t = i / n;
    const [t2, t3] = [t * t, t * t * t];
    return from.y * (2 * t3 - 3 * t2 + 1) + g0 * (t3 - 2 * t2 + t) + to.y * (3 * t2 - 2 * t3) + g1 * (t3 - t2);
  });
  lieOn(xs, zs, ys, from.on, from.d, false);
  lieOn(xs, zs, ys, to.on, to.d, true);
  return { ...openRoute(land, name, region, xs, zs, ys, { blurb: '', scenery: LAND_DEFS[land].scenery, baseAltM: from.y }), link: true };
}

/** The hills, as high at each end as the lake's road there. */
function hillsRoute(line: RoadLine, from: LinkSpec['from'], to: LinkSpec['to']): Route {
  const n = Math.round(HILLS_M / STEP_M);
  const { xs, zs } = resampleOpen(line, n);
  const raw = Float64Array.from({ length: n }, (_, i) => {
    const d = (i + 0.5) * STEP_M;
    const own = plateau(d, 60, HILLS_M - 60, 100);
    return (((rollerGrade(d) + firstRollerGrade(d)) * own + (d < HILLS_M / 2 ? from : to).grade * (1 - own)) / 100) * STEP_M;
  });
  const off = (to.y - from.y - raw.reduce((a, b) => a + b, 0)) / n;
  const ys = new Float32Array(n + 1);
  let { y } = from;
  raw.forEach((up, i) => {
    ys[i] = y;
    y += up + off;
  });
  ys[n] = y;
  lieOn(xs, zs, ys, from.on, from.d, false);
  lieOn(xs, zs, ys, to.on, to.d, true);
  const own = ROUTE_DEFS.rolling;
  return openRoute('rolling', own.name, own.region, xs, zs, ys, own);
}

/** A loop's distance nearest to a spot on the map. */
const along = (r: Route, x: number, z: number) => {
  const [px, pz] = turned([x, z]);
  let best = Infinity;
  let d = 0;
  r.xs.forEach((rx, i) => {
    const off = Math.hypot(rx - px, r.zs[i] - pz);
    if (off < best) [best, d] = [off, i * r.stepM];
  });
  return d;
};
/** where a road is at d and which way it goes, on the map */
const spot = (r: Route, d: number) => {
  const p = routeAt(r, d);
  return { x: -p.x, z: -p.z, dx: -p.dx, dz: -p.dz, y: p.y, grade: p.grade };
};

const asWorld = (r: Route): Route => ({ ...r, id: 'world' });

/** The world's saved times are kept apart from the routes' own, and its segments and laps have ids to match. */
export const worldId = (id: string) => `world:${id}`;

function build() {
  const lake = asWorld(lakeRoad());
  const mountain = asWorld(mountainRoad());
  const own = ROUTE_DEFS.valley;
  const valley = asWorld(buildRoute({ ...own, path: drawLine(flip(drawnTo(VALLEY_M, valleyCorners))), stepM: STEP_M, baseAltM: own.baseAltM + VALLEY_UP_M }));

  const roads = {} as Record<RoadId, Road>;
  const loop = (id: LoopId, route: Route) => (roads[id] = { id, route });
  loop('lake', lake);
  loop('mountain', mountain);
  loop('valley', valley);
  const jade = asWorld(buildRoute(LAND_DEFS.jade));
  loop('jade', jade);
  const exits: Exit[] = [];
  const link = (id: LinkId, route: Route, at: Omit<Exit, 'to' | 'partsM' | 'forksM'>, into: { road: RoadId; d: number }) => {
    roads[id] = { id, route, into };
    const gone = (m: number) => goneBy(m, route, roads[at.from].route, at.d);
    exits.push({ ...at, to: id, partsM: gone(SWERVE_M), forksM: gone(GRASS_M) });
  };
  const drawn = (corners: Corner[]) => drawLine(flip(corners), true);

  const town = along(lake, -2200, -STREET_Z + STREET.out);
  const beach = along(lake, 117, 605);
  {
    const [a, b] = [spot(lake, town), spot(lake, beach)];
    const corners = (k: number) => joining(a, b, HILLS.map(([x, z, r]): Corner => [x, z > HILLS_FROM ? HILLS_FROM + (z - HILLS_FROM) * k : z, r]), { ...STREET, back: 190, r2: 200 });
    link('hills', hillsRoute(drawn(drawnTo(HILLS_M, corners, true)), { ...a, on: lake, d: town }, { ...b, on: lake, d: beach }), { from: 'lake', d: town, side: -1, corner: true }, { road: 'lake', d: beach });
  }
  const named = (land: LandId, name: string, region: string) => ({ land, name, region });
  const between = (id: LinkId, from: RoadId, d: number, side: 1 | -1, road: RoadId, toD: number, via: Corner[], how: Ends, what: ReturnType<typeof named>) => {
    const [a, b] = [spot(roads[from].route, d), spot(roads[road].route, toD)];
    link(id, linkRoute({ ...what, line: drawn(joining(a, b, via, how)), from: { ...a, on: roads[from].route, d }, to: { ...b, on: roads[road].route, d: toD } }), { from, d, side }, { road, d: toD });
  };
  // up from the top of the zigzag to the mountain's valley floor
  between('lakeToMountain', 'lake', along(lake, 1790, -980), -1, 'mountain', along(mountain, 1896, -1839), [[2110, -1400, 260]], { out: 130, back: 190, r: 130, r2: 150 }, named('emberwood', 'The Mountain Road', 'The Ember Highlands'));
  // down from there to the valley's
  between('mountainToValley', 'mountain', along(mountain, 4000, -2130), -1, 'valley', along(valley, 4180, 765), [[4080, -1350, 500], [4000, -500, 500], [4380, 180, 420]], { out: 200, back: 320, r: 320, r2: 230 }, named('valley', 'The Down Road', 'Willowmere Vale'));
  // out of the valley beside its river, on to the lake's road
  between('valleyToLake', 'valley', along(valley, 1960, 810), 1, 'lake', along(lake, 850, 615), [[1560, 830, 420], [1250, 755, 420]], { out: 160, back: 170, r: 500, r2: 420 }, named('valley', 'The Water Road', 'Willowmere Vale'));
  // and back into it from the low spot
  between('lakeToValley', 'lake', along(lake, 770, 606), -1, 'valley', along(valley, 1490, 1830), [[690, 880, 160], [880, 1240, 260]], { out: 90, back: 190, r: 55, r2: 260 }, named('lake', 'The Valley Road', 'The Silver Lakes'));
  // which the hills' road reaches too: it goes the other way by there, so this one swings right round
  between('hillsToValley', 'hills', HILLS_OFF_M, 1, 'lakeToValley', along(roads.lakeToValley.route, 890, 1240), [[548, 1031, 70], [634, 1003, 70]], { out: 70, back: 120, r: 70, r2: 150 }, named('rolling', 'The Cut', 'The Hollowbrook Moraine'));

  // straight on where the lake's road bends round to the north shore, and in at the head of the lantern street
  between('lakeToJade', 'lake', along(lake, -2100, -285), -1, 'jade', along(jade, -2900, -1775), [[-2030, -760, 300], [-2520, -1010, 260]], { out: 110, back: 330, r: 420, r2: 300 }, named('jade', 'The Lantern Road', 'The Lantern Hills'));
  // and from past the palace down to it again
  between('jadeToLake', 'jade', Math.round((JADE_AT.palace + 560) / STEP_M) * STEP_M, -1, 'lake', along(lake, -330, -767), [], { out: 190, back: 190, r: 330, r2: 330 }, named('jade', 'The Shore Road', 'The Lantern Hills'));

  // times ridden here are kept apart from those on the routes by themselves
  const rename = (r: Route, from: Route = r): Route => ({ ...r, segments: from.segments.map((s) => ({ ...s, id: worldId(s.id) })), lap: { ...from.lap, id: worldId(from.lap.id) }, waystones: from.waystones });
  roads.lake.route = rename(lake);
  roads.mountain.route = rename(mountain);
  // times from before it came down the near side were for another lap: the climb is still the same
  roads.mountain.route.lap.id += ':near';
  roads.valley.route = { ...rename(valley), lines: [VALLEY_LINE_M] };
  roads.jade.route = rename(jade);
  const rolling = buildRoute(ROUTE_DEFS.rolling);
  // times from before it wound its way round in 11.5 km were for a longer lap
  roads.hills.route = { ...rename(roads.hills.route, rolling), lines: [HILLS_LINE_M], lap: { ...rolling.lap, id: worldId(`${rolling.lap.id}:11k`) } };
  return { roads, exits };
}

export interface WorldRoads {
  roads: Record<RoadId, Road>;
  exits: Exit[];
}
let made: WorldRoads | undefined;
/** All of them. Cached: they never change. */
export const worldRoads = (): WorldRoads => (made ??= build());
export const ROAD_IDS: RoadId[] = ['lake', 'mountain', 'valley', 'jade', 'hills', 'lakeToMountain', 'mountainToValley', 'valleyToLake', 'lakeToValley', 'hillsToValley', 'lakeToJade', 'jadeToLake'];
