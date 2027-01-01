/**
 * The paths from the road to the doors of the buildings beside it, each paved to suit them: flagstones, cobbles, bricks, a
 * track or stepping stones. In the snow they're dug out, with a low heap along each side. A lamp or two light most of them, or
 * stone lanterns in Jadewater. Lanes go on from a village's to its homes, and tracks go round what lies before the rest.
 */
import type * as THREE from 'three/webgpu';
import { routeAt, type Route } from '../game/routes';
import { hutDoors } from './ember/heights';
import { castleWay } from './faire/ways';
import { bankShare, heaps } from './ember/snow';
import type { Facing } from './coverings';
import { gardenGate, stoneLantern, torii } from './jade/parts';
import { jadeWays } from './jade/ways';
import { BOX, CONE4, CYL8, cyl, Kit, pick, rng, shade, type Col } from './kit';
import { BOATHOUSE_R, type Boathouse } from './lake/boathouses';
import { avenueSpots, offFrom, type Grounds, type Placed } from './landmarkPlan';
import { doorOf, SCALE } from './landmarks';
import { nearestAlong, onPath, planLanes, planPaths, planWalks, upToDoor, type Door, type DoorPath, type Lane, type Paving, type Point, type Spot } from './pathPlan';
import { inStation } from './rail';
import { onRiverside, planRiverside } from './riverside';
import { RUN_L } from './roadsidePlan';
import { BOARDS_M, wayOver, waysToStations } from './railWays';
import { gatesFor } from './signs';
import type { Stage, StageBase } from './stage';
import { polesFor, signalsFor } from './station';
import type { Steps } from './steps';
import { Sweep, type OnLine } from './sweep';
import { DIP_FULL_M, smooth, type Terrain } from './terrain';
import { hasLanes, homesOf, lanesOf, STREET_TO, WELL } from './village';
import { planTracks, type Country, type Remote } from './wayRound';

/** clear of water, of a railway, and of the poplars along the road (m) */
const DRY_M = 2.5;
const RAIL_M = 9;
const POPLAR_M = 2.8;
/** a track round something keeps further off: behind the willows on a river's bank, and this far from other paths, landmarks and a road's bridge (m) */
const BANK_M = 10;
const APART_M = 3;
const OFF_BRIDGE_M = 26;
const OFF_GATE_M = 8;
/** and a way over the rails this far from the posts beside them (m) */
const OFF_POST_M = 3.5;

/** Every path of a route. */
export function* pathsFor(route: Route, terrain: Terrain, plan: Placed[], boathouses: Boathouse[]): Steps<DoorPath[]> {
  const { ember, jade, rail } = terrain;
  const doors: (Door & { d: number })[] = plan.flatMap((p) => {
    const door = doorOf(p);
    return door ? [{ ...door, d: p.d }] : [];
  });
  if (ember) doors.push(...hutDoors(route));
  const { doors: jadeDoors, walks } = jade ? jadeWays(jade) : { doors: [], walks: [] };
  doors.push(...jadeDoors);
  for (const { x, z, ry, d } of boathouses) {
    const [dx, dz] = [-Math.sin(ry), -Math.cos(ry)];
    doors.push({ x: x + dx * 1.9, z: z + dz * 1.9, dx, dz, d, paving: 'steps' });
  }
  const poplars = avenueSpots(route).map(({ d, l }) => {
    const p = routeAt(route, d);
    return { x: p.x - p.dz * l, z: p.z + p.dx * l, r: POPLAR_M };
  });
  const others = [...plan, ...poplars, ...boathouses.map((b) => ({ ...b, r: BOATHOUSE_R }))];
  const gates = gatesFor(route).map((g) => g.d);
  const open = (x: number, z: number, door: Door) => {
    // a boathouse has its door at the water
    const atDoor = Math.hypot(x - door.x, z - door.z) < 6;
    if ((terrain.water(x, z)?.edge ?? Infinity) < (atDoor ? 0 : DRY_M)) return false;
    return others.every((o) => offFrom(o, x, z) > 0 || offFrom(o, door.x, door.z) < 0);
  };
  const offRails = (x: number, z: number) => (rail?.nearest(x, z)?.dist ?? Infinity) >= RAIL_M;
  const paths = planPaths(route, doors, ember ? bankShare(route, ember) : undefined, (x, z, door) => open(x, z, door) && offRails(x, z), gates);
  paths.push(...planWalks(route, walks));
  if (terrain.faire) paths.push(...planLanes(route, [castleWay(terrain.faire)]));
  if (rail) {
    paths.push(...waysToStations(route, rail));
    const inTheWay = [...polesFor(rail, terrain.viaducts), ...signalsFor(rail)];
    const free = (s: number) => gates.every((g) => Math.abs(rail.dAt(s) - g) > OFF_GATE_M) && inTheWay.every((o) => Math.abs(o.s - s) > OFF_POST_M) && terrain.viaducts.every(([a, b]) => s < a - OFF_BRIDGE_M || s > b + OFF_BRIDGE_M);
    for (const door of doors) {
      const way = !endOf(paths, door) && wayOver(route, rail, door, free, (x, z) => open(x, z, door) && !inStation(rail, x, z, APART_M));
      if (way) paths.push(...upToDoor(door, way));
    }
  }

  const remotes = plan.flatMap((p): Remote[] => {
    const door = doorOf(p);
    return door && !endOf(paths, door) ? [{ door, x: p.x, z: p.z, r: p.r, d: p.d }] : [];
  });
  if (remotes.length) paths.push(...(yield* planTracks(route, remotes, countryOf(terrain, others, paths, gates))));
  for (const p of plan) if (p.kind === 'village' && hasLanes(route, p)) paths.push(...lanesIn(route, p, paths));
  for (const { line, up } of paths) {
    for (const s of line) for (const k of ['x', 'z', 'dx', 'dz'] as const) s[k] = fine(s[k]);
    up?.forEach((y, i) => (up[i] = fine(y)));
  }
  return paths;
}
/** there are thousands of spots along them, which are kept in a file (book.ts): what's finer than this would make that longer (m) */
const fine = (x: number) => Math.round(x * 4096) / 4096;

/** the path that comes up to a door, if one does */
const endOf = (paths: DoorPath[], door: Point) => paths.find(({ line }) => line.some((s) => Math.hypot(s.x - door.x, s.z - door.z) < 0.3));

/** What a track that goes round something has to keep off. */
function countryOf(terrain: Terrain, others: Grounds[], paths: DoorPath[], gates: number[]): Country {
  const { rail, river, lake } = terrain;
  const kept = terrain.ember ?? terrain.jade;
  const riverside = river ? planRiverside(river) : [];
  const near = (x: number, z: number, o: Grounds, margin: number) => offFrom(o, x, z) < margin;
  return {
    open: (x, z, to) => {
      if (others.some((o) => near(x, z, o, APART_M) && (o.x !== to.x || o.z !== to.z)) || onPath(paths, x, z, APART_M)) return false;
      // no willows stand by a landmark
      const bank = near(x, z, to, APART_M) ? DRY_M + 1 : BANK_M;
      if ((terrain.water(x, z)?.edge ?? Infinity) < bank || (river && onRiverside(river, riverside, x, z, 2))) return false;
      if (rail && ((rail.nearest(x, z)?.dist ?? Infinity) < RAIL_M + 2 || inStation(rail, x, z, APART_M))) return false;
      if (lake && (lake.noGrass(x, z) || lake.town(x, z) < 20 || lake.isResort(x, z, 10))) return false;
      return terrain.mine(x, z) && !terrain.taken(x, z, APART_M) && !terrain.isZigzag(x, z) && !kept?.isKept(x, z, APART_M);
    },
    comesOut: (d) => terrain.bridges.every(([a, b]) => d < a - OFF_BRIDGE_M || d > b + OFF_BRIDGE_M) && gates.every((g) => Math.abs(d - g) > OFF_GATE_M),
    offRoad: (x, z) => terrain.nearest(x, z).dist,
    heightAt: (x, z) => terrain.heightAt(x, z),
  };
}

/** The lanes between the homes of a village, from the street that comes to its well: if there's none, then from one that goes only as far as they do. */
function lanesIn(route: Route, p: Placed, paths: DoorPath[]): DoorPath[] {
  const S = SCALE.village;
  const [c, s] = [Math.cos(p.rot), Math.sin(p.rot)];
  const toLand = ({ x, z }: Point) => ({ x: p.x + (x * c + z * s) * S, z: p.z + (z * c - x * s) * S });
  const door = doorOf(p)!;
  const street = paths.find(({ round }) => round && Math.hypot(round.x - p.x, round.z - p.z) < p.r);
  const out: DoorPath[] = [];
  if (!street) {
    const [from, to] = [toLand({ x: WELL.x, z: STREET_TO }), door].map((o): Spot => ({ x: o.x, z: o.z, dx: -door.dx, dz: -door.dz }));
    out.push(...upToDoor(door, planWalks(route, [{ from, to, paving: door.paving, d: p.d, open: [true, false] }])[0]));
  }
  const inVillage = (street ?? out[0]).line.map(({ x, z }) => ({ x: ((x - p.x) * c - (z - p.z) * s) / S, z: ((x - p.x) * s + (z - p.z) * c) / S }));
  const lanes = lanesOf(homesOf(p.seed), inVillage, route.land !== 'emberwood').map(({ corners, paving }, i): Lane & { d: number } => ({ corners: corners.map(toLand), bend: LANE_BEND_M, paving, d: p.d, joined: i > 0 }));
  return [...out, ...planLanes(route, lanes)];
}

const STONES = ['#a39c92', '#948d84', '#b1aaa0', '#8b857c'];
/** flagstones: a row of them every so far, the gaps between, and how far they reach to each side (m) */
const ROW_M = 0.78;
const JOINT_M = 0.07;
const PAVED_M = 0.88;
/** across it from the middle: trodden snow */
const TRODDEN: [number, number][] = [[-1.15, 0.03], [1.15, 0.03]];
/** the heaps of what was dug out begin behind the banks the plows left (m from the middle of the road) */
const HEAPS_FROM_M = 9;
const LAMP_EVERY_M = 11;
/** where a path begins or ends in the open it's under the gravel or the grass, this deep, and comes up out of it over this far (m) */
const SUNK_M = 0.125;
const RISE_M = 0.8;
/** across a slope it leans with that, at most this much for each meter, as evened out over so many spots each way */
const LEAN_MOST = 0.14;
const LEAN_OVER = 4;

const EARTH: Facing = { of: 'plaster', color: '#8a7350' };
/** a bed `half` wide, going into the ground at its edges */
const bed = (half: number, up = 0.03): [number, number][] => [[-half - 0.4, -0.35], [-half, up], [half, up], [half + 0.4, -0.35]];
/** paving between curbs, a little higher in the middle for the rain to run off. On a slope one side of a wide one is well over the ground */
const curbed = (half: number, foot = Math.max(0.45, half * 0.35)): [number, number][] => [[-half - 0.2, -foot], [-half - 0.2, 0.12], [-half, 0.12], [-half, 0.04], [0, 0.09], [half, 0.04], [half, 0.12], [half + 0.2, 0.12], [half + 0.2, -foot]];
const CURBED: Partial<Record<Paving, { half: number; top: Facing; curb: string }>> = {
  cobbles: { half: 1.35, top: { of: 'setts', color: '#a59b8c' }, curb: '#a8a093' },
  brick: { half: 1.05, top: { of: 'brick', color: '#b0644a', across: true }, curb: '#c4b9a5' },
  slabs: { half: 1.3, top: { of: 'flags', color: '#b7b0a2' }, curb: '#969083' },
};
/** a village lane's cobbles, trodden down along their edges: half as wide as this, and what's across it from the middle; and how soon before a gate it can still turn (m) */
const LANE_HALF_M = 0.72;
const LANE_BEND_M = 2;
const LANE: [number, number][] = [[-1.3, -0.35], [-0.95, 0.02], [-LANE_HALF_M, 0.05], [LANE_HALF_M, 0.05], [0.95, 0.02], [1.3, -0.35]];
const LANE_TOP: Facing = { of: 'setts', color: '#9d9282' };
/** a cart's wheels: how far out each rut is, and half its width (m) */
const RUT_M = 0.95;
const RUT_HALF_M = 0.34;
/** a long track is drawn in parts of this length (m) */
const TRACK_PART_M = 120;
/** a bank of earth under a path: how far out it goes for each meter down, and how deep, which is well under the ground (m) */
const BANK_OUT = 2;
const BANK_DEEP_M = 3.4;
/** the ground runs into its foot over about this much of its height (m) */
const INTO_BANK_M = 0.2;
const LAMPS: Partial<Record<Paving, boolean>> = { flags: true, cobbles: true, brick: true };
/** Jadewater's lanterns, by its stepping stones too: how big they are, and how far apart along a path, less by a grand one (m) */
const LANTERN = { size: 1.2, every: 13, grand: 6.6 };
/** a red gate over a path is this big beside one over the road */
const TORII_SIZE = 0.62;

/** What there is to say about each of a row of things, worked out when it's first asked for. */
function onceEach<T>(of: (i: number) => T): (i: number) => T {
  const had: T[] = [];
  return (i) => (had[i] ??= of(i));
}

/**
 * How a path lies on the ground, which is as high as `over` says: along it, or `off` to its right, on the highest of what's
 * under it for `half` each way. It leans with the ground, and goes into it where it begins or ends in the open. Where it's
 * on a bank it's level across, and as high as that.
 */
export function layOn({ line, stepM, inner, paving, open, up }: DoorPath, over: (x: number, z: number) => number) {
  const long = (line.length - 1) * stepM;
  const [starts, stops] = open ?? [!inner, paving === 'track'];
  const sunk = (s: number) => SUNK_M * (1 - Math.min(starts ? smooth(s / RISE_M) : 1, stops ? smooth((long - s) / RISE_M) : 1));
  return (half: number, off = 0): ((s: number) => Required<OnLine>) => {
    const across = [off - half, off, off + half];
    // for each point of it, once it's asked about: with the path itself in the book, that's a few of them
    const under = onceEach((i) => {
      const { x, z, dx, dz } = line[i];
      return across.map((l) => over(x - dz * l, z + dx * l));
    });
    const leans = onceEach((i) => {
      const [from, to] = [Math.max(0, i - LEAN_OVER), Math.min(line.length, i + LEAN_OVER + 1)];
      let sum = 0;
      for (let k = from; k < to; k++) sum = sum + under(k)[2] - under(k)[0];
      const lean = sum / (to - from) / (2 * half);
      return Math.max(-LEAN_MOST, Math.min(LEAN_MOST, lean)) * (1 - smooth((up ? up[i] - under(i)[1] : -Infinity) / INTO_BANK_M));
    });
    const high = onceEach((i) => {
      const y = Math.max(...under(i).map((y, j) => y - across[j] * leans(i)));
      const own = up ? up[i] : -Infinity;
      return (up ? (y + own + Math.hypot(y - own, INTO_BANK_M)) / 2 : y) - sunk(i * stepM);
    });
    return (s) => {
      const f = Math.min(line.length - 1.001, Math.max(0, s / stepM));
      const j = Math.floor(f);
      const [a, b, t] = [line[j], line[j + 1], f - j];
      return { x: a.x + (b.x - a.x) * t, y: high(j) + (high(j + 1) - high(j)) * t, z: a.z + (b.z - a.z) * t, dx: a.dx, dz: a.dz, tilt: leans(j) + (leans(j + 1) - leans(j)) * t };
    };
  };
}

/** The stretches of a path that are on a bank, by how far along it they begin and end. */
function banked({ line, stepM }: DoorPath, at: (s: number) => OnLine, over: (x: number, z: number) => number, parts: [number, number][]) {
  const up = line.map(({ x, z }, i) => at(i * stepM).y - over(x, z) > INTO_BANK_M / 2);
  return parts.flatMap(([from, to]) => {
    const out: [number, number][] = [];
    for (let s = from; s < to - 0.01; s += stepM) {
      const end = Math.min(to, s + stepM);
      if (!up[Math.floor(s / stepM + 0.01)] && !up[Math.ceil(end / stepM - 0.01)]) continue;
      if (out.length && s - out[out.length - 1][1] < 0.01) out[out.length - 1][1] = end;
      else out.push([s, end]);
    }
    return out;
  });
}

/** what banks of earth are covered with, and what tells a piece of that what it needs to know (ground.ts) */
export interface Turf {
  mat: THREE.Material;
  dress: (g: THREE.BufferGeometry) => void;
}

export function* buildPaths(stage: Stage<StageBase>, paths: DoorPath[], turf?: Turf): Steps {
  const { route, terrain, ground, dusk } = stage.o;
  const jade = route.land === 'jade';
  let [k, glow] = [new Kit(), new Kit()];
  /** the one that's drawn so far, when the next path is joined to it */
  let begun: Sweep | null = null;
  for (const [i, path] of paths.entries()) {
    yield;
    const rand = rng(601 + i * 31);
    const { line, stepM, paving, snow } = path;
    /** the drawn ground, or the verge that lies over it beside the road */
    const over = (x: number, z: number) => {
      const { d, l } = nearestAlong(route, x, z, path.d);
      const y = ground(x, z);
      return Math.abs(l) < DIP_FULL_M ? Math.max(y, terrain.vergeAt(d, l)) : y;
    };
    const long = (line.length - 1) * stepM;
    const along = layOn(path, over);
    const at = along(path.half ?? 1);
    const sweep: Sweep = begun ?? new Sweep({ at });
    sweep.follow({ at });
    // boards take it over the rails (railway.ts)
    const rails = path.over ? [path.over.at - BOARDS_M, path.over.at + BOARDS_M] : [long, long];
    const parts = ([[0, rails[0]], [rails[1], long]] as [number, number][]).filter(([a, b]) => b > a);
    const onBoards = (s: number, margin: number) => !!path.over && s > rails[0] - margin && s < rails[1] + margin;
    const carry = (outline: [number, number][], colors: (Col | Facing)[], step: number) => parts.forEach(([a, b]) => sweep.carry(a, b, outline, colors, step));

    if (snow) {
      carry(TRODDEN, [{ of: 'snow', color: '#cbd8ec' }], stepM);
      stage.put(heaps(HEAPS_FROM_M - path.fromM, long - 0.8, at, over), { casts: true });
    }

    const curbedAs = CURBED[paving] && { ...CURBED[paving], ...(path.half && { half: path.half }) };
    if (curbedAs) {
      const { half, top, curb } = curbedAs;
      carry(curbed(half), [shade(curb, 0.8), curb, shade(curb, 0.7), top, top, shade(curb, 0.7), curb, shade(curb, 0.8)], 0.5);
    } else if (paving === 'lane') {
      carry(LANE, [EARTH, EARTH, LANE_TOP, EARTH, EARTH], 0.5);
    } else if (paving === 'track') {
      // each wheel's rut lies on the ground by itself, with the grass between them left as it is
      const parts = Math.ceil(long / TRACK_PART_M);
      const wheels = [-1, 1].map((e) => ({ line: { at: along(RUT_HALF_M, e * RUT_M) }, rut: bed(RUT_HALF_M).map(([l, up]): [number, number] => [l + e * RUT_M, up]) }));
      for (let i = 0; i < parts; i++) {
        const ruts = new Sweep(wheels[0].line);
        for (const { line, rut } of wheels) {
          ruts.follow(line);
          ruts.carry((long * i) / parts, (long * (i + 1)) / parts, rut, [EARTH], 0.5);
        }
        stage.put(ruts.build(stage.solid), { casts: false });
      }
    } else if (paving === 'steps') {
      // where feet have worn the grass away, with stones to step on
      if (!snow) carry(bed(0.5), [EARTH], 0.5);
      for (let s = 0.5; s < long; s += 0.8 + rand() * 0.1) {
        const p = sweep.point(s, (rand() - 0.5) * 0.25, at(s).y);
        k.add(cyl(7, 0.46), pick(rand, STONES), { x: p.x, y: p.y - 0.2, z: p.z, ry: rand() * 6, sx: 0.62 + rand() * 0.2, sy: 0.28, sz: 0.5 + rand() * 0.16 });
      }
    } else {
      if (!snow) carry(bed(PAVED_M + 0.12), [EARTH], 0.5);
      // two or three flagstones across, split somewhere else in each row: a single one across looks like a railway's sleepers
      for (let s = 0.4; s < long; s += ROW_M) {
        if (onBoards(s, ROW_M / 2)) continue;
        const p = at(s);
        const half = PAVED_M + rand() * 0.14;
        // lying with the slope
        const [p0, p1] = [at(s - ROW_M / 2), at(s + ROW_M / 2)];
        k.push(p.x, p.y, p.z, Math.atan2(p.dx, p.dz), -Math.atan2(p1.y - p0.y, ROW_M));
        const splits = rand() < 0.4 ? [-0.38 + rand() * 0.2, 0.2 + rand() * 0.2] : [(rand() - 0.5) * 0.7];
        const ends = [-half, ...splits, half];
        for (let j = 1; j < ends.length; j++) {
          const [l, wide] = [(ends[j - 1] + ends[j]) / 2, ends[j] - ends[j - 1]];
          // seen the way the path goes, x is to the left
          k.add(BOX, pick(rand, STONES), { x: l, y: -0.36 - l * p.tilt, ry: (rand() - 0.5) * 0.06, rz: -Math.atan(p.tilt), sx: wide - JOINT_M, sy: 0.43 + rand() * 0.025, sz: ROW_M - JOINT_M });
        }
        k.pop();
      }
    }
    if (path.round) paved(stage, path.round, over, CURBED[paving] ?? CURBED.cobbles!);

    // lamps, first one side and then the other, the last of them a few steps from the door
    const beside = curbedAs ? curbedAs.half + 0.55 : 1.55;
    if (path.up && turf) {
      const [bank, edge] = [new Sweep({ at }), beside - 0.4];
      const sides = [-1, 1].map((e): [number, number][] => [[0, -0.05], [e * edge, -0.05], [e * (edge + BANK_DEEP_M * BANK_OUT), -BANK_DEEP_M]]);
      // a picture of its own colors it
      for (const [a, b] of banked(path, at, over, parts)) for (const outline of sides) bank.carry(a, b, outline, ['#ffffff'], 1);
      const mesh = bank.build(turf.mat);
      if (mesh) turf.dress(mesh.geometry);
      stage.put(mesh, { casts: false });
    }
    if (path.gate) {
      // in line with the fences along the road
      const p = at(RUN_L - path.fromM);
      const red = path.gate === 'torii';
      k.push(p.x, over(p.x, p.z), p.z, Math.atan2(p.dx, p.dz), 0, red ? TORII_SIZE : 1);
      if (red) torii(k, (2 * beside + 0.4) / TORII_SIZE, 6.2);
      else gardenGate(k, 2 * beside - 0.2);
      k.pop();
    }
    if (jade && paving !== 'track' && !path.inner) {
      for (let s = long - (path.dark ?? 2.6), side = 1; s > HEAPS_FROM_M - path.fromM; s -= path.grand ? LANTERN.grand : LANTERN.every, side = -side)
        for (const e of path.grand ? [-1, 1] : [side]) {
          const { x, z } = sweep.point(s, e * (beside + 0.3), 0);
          stoneLantern(k, dusk ? glow : k, dusk, { x, y: over(x, z), z, size: LANTERN.size });
        }
    } else if (LAMPS[paving] && !path.inner)
      for (let s = long - 3.4, side = 1; s > HEAPS_FROM_M - path.fromM; s -= LAMP_EVERY_M, side = -side) {
        if (onBoards(s, 2)) continue;
        // by a railway, across the path from the sign that warns of trains
        const { x, y, z } = sweep.point(s, beside * (onBoards(s, 7) ? Math.sign(s - path.over!.at) : side), at(s).y);
        k.add(CYL8, '#2b2e36', { x, y: y - 0.4, z, sx: 0.11, sy: 2.6, sz: 0.11 });
        (dusk ? glow : k).add(BOX, dusk ? '#ffdc94' : '#e9e4d2', { x, y: y + 2.2, z, sx: 0.3, sy: 0.38, sz: 0.3 });
        if (dusk) glow.lamp(x, y + 2.39, z, { color: '#ffdc94', reach: 8, pool: 5 });
        k.add(CONE4, '#2b2e36', { x, y: y + 2.56, z, ry: Math.PI / 4, sx: 0.56, sy: 0.26, sz: 0.56 });
      }
    begun = paths[i + 1]?.joined ? sweep : null;
    if (begun) continue;
    stage.put(sweep.build(stage.solid), { casts: false });
    stage.put(k.build(stage.closed));
    stage.putLights(glow.build(stage.glow));
    [k, glow] = [new Kit(), new Kit()];
  }
}

/** A paved round with a curb, in rings that follow the ground. */
function paved(stage: Stage<StageBase>, { x, z, r }: { x: number; z: number; r: number }, over: (x: number, z: number) => number, { top, curb }: { top: Facing; curb: string }) {
  // a line round its middle, so that the cobbles are laid in rings
  const N = 28;
  const turn = (Math.PI * 2 * r) / N;
  const a = (s: number) => (s / turn / N) * Math.PI * 2;
  const sweep = new Sweep({ at: (s) => ({ x, y: 0, z, dx: Math.cos(a(s)), dz: Math.sin(a(s)) }) });
  const RINGS = [0.3, r / 2, r];
  const rows = Array.from({ length: N + 1 }, (_, i) => {
    const s = i * turn;
    const at = (l: number, up: number) => {
      const p = sweep.point(s, l, 0);
      p.y = over(p.x, p.z) + up;
      return p;
    };
    return [...RINGS.map((l) => at(l, 0.08)), at(r, 0.14), at(r + 0.2, 0.14), at(r + 0.2, -0.45)];
  });
  const sides = [top, top, shade(curb, 0.7), curb, shade(curb, 0.8)];
  for (let i = 0; i < N; i++) for (let j = 0; j < sides.length; j++) sweep.face(rows[i][j], rows[i + 1][j], rows[i][j + 1], rows[i + 1][j + 1], sides[j] as Facing);
  stage.put(sweep.build(stage.solid), { casts: false });
}
