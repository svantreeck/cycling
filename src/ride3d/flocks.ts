/**
 * Which birds there are along a road, and where: geese and cranes that cross it ahead of you, hawks and eagles circling beside
 * it, crows over the fields, swallows low over ponds and pastures, gulls by the lake; and some that sit on the road or on
 * the telegraph wires, till you come near. No drawing here (birds.ts), so it can be tested.
 */
import * as THREE from 'three/webgpu';
import { JADE_AT } from '../game/jadeLoop';
import { LAKE_AT } from '../game/lakeLoop';
import { lapPos, routeAt, type LandId, type Route } from '../game/routes';
import { spanOf, standsAt, type BirdKind } from './birdShapes';
import { eight, Loop, MEETS_SEC, round, thereAndBack, wentFrom } from './flight';
import { forksOn } from './forks';
import { pick, rng } from './kit';
import { onCrosswalk } from './crosswalks';
import { crowdZones, offFrom, planBalloons, within, type LandmarkKind, type Placed } from './landmarkPlan';
import { ROAD_UP_M } from './roadSurface';
import { polesOn, wiresTo } from './station';
import type { Terrain } from './terrain';

type XZ = readonly [x: number, z: number];

/** One of a flock: how far it flies behind the flock's own place on its way, to the left of that, and above it (m). `own` (0…1) sets it apart from the others. */
export interface Member {
  lag: number;
  side: number;
  rise: number;
  own: number;
}
/** Where they sit till you come. */
export interface Sits {
  x: number;
  z: number;
  /** each one's spot, which way it looks there, and which way it goes when it takes off */
  at: [number, number, number][];
  faces: XZ[];
  leaves: XZ[];
  /** they're smaller than when they fly, or they'd look too big beside you */
  size: number;
  /** they take off when you're this near (m), and so much further off for each m/s you go */
  nearM: number;
  perPace: number;
  /** do they look for something to eat? */
  pecks: boolean;
}
export interface Flock {
  kind: BirdKind;
  /** so many times as large as their shape */
  size: number;
  /** how light they are, the darkest and the lightest: 1 as their shape is */
  tints: readonly [number, number];
  loop: Loop;
  /** how fast they fly (m/s) */
  pace: number;
  birds: Member[];
  /** each strays from its place by up to so much sideways and up (m), once in about so many seconds */
  strays: { m: number; upM: number; sec: number };
  /** they're a swarm, which stretches, folds and turns itself over as it goes */
  swarms?: boolean;
  /** where they cross the road, and how far along their way that is: they're there when you're coming up to it */
  crosses?: { x: number; z: number; s: number };
  sits?: Sits;
}

export interface Air {
  route: Route;
  terrain: Terrain;
  /** the landmarks near it, those of other roads too */
  plan: readonly Placed[];
  ground: (x: number, z: number) => number;
  /** on low graphics there are no wires */
  low?: boolean;
}

/** what reaches up to where birds fly: how high, and how far out (m) */
const TALL: Partial<Record<LandmarkKind, [up: number, out: number]>> = { turbine: [102, 32], windmill: [22, 14], lookout: [22, 9], observatory: [18, 14], abbey: [22, 20], chapel: [22, 12], village: [24, 36], castle: [40, 30], faire: [12, 0], elevator: [31, 24], watertower: [29, 10], roundbarn: [19, 16], schoolhouse: [16, 14], airfield: [20, 0], henge: [8, 0], fiesta: [46, 8] };
/** they pass such things with this much room (m), and balloons, which drift about */
const ROOM_M = 10;
const BALLOON_M = [48, 40];

const beside = (route: Route, d: number, l: number): XZ => {
  const p = routeAt(route, d);
  return [p.x - p.dz * l, p.z + p.dx * l];
};
const turned = ([x, z]: XZ, a: number): XZ => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
const between = (rand: () => number, a: number, b: number) => a + rand() * (b - a);
const flock = (n: number, one: (i: number) => Omit<Member, 'own'>, rand: () => number): Member[] => Array.from({ length: n }, (_, i) => ({ ...one(i), own: rand() }));

/** Does nothing stand in its way, or float there? */
export function clearOf({ route, plan }: Pick<Air, 'route' | 'plan'>, loop: Loop) {
  const near = plan.filter((p) => TALL[p.kind] && Math.hypot(p.x - loop.middle[0], p.z - loop.middle[1]) < loop.reach + Math.max(60, p.r + ROOM_M));
  const balloons = planBalloons(route);
  for (let i = 0; i < loop.n; i++) {
    const [x, y, z] = [loop.xs[i], loop.ys[i], loop.zs[i]];
    // all over an airfield, there may be a plane, and over the faire there are flags
    if (near.some((p) => y < p.y + TALL[p.kind]![0] && (p.outline ? offFrom(p, x, z) : Math.hypot(p.x - x, p.z - z) - TALL[p.kind]![1]) < ROOM_M)) return false;
    if (balloons.some((b) => Math.abs(b.y - y) < BALLOON_M[1] && Math.hypot(b.x - x, b.z - z) < BALLOON_M[0])) return false;
  }
  return true;
}

/** Makes a flock at about d along the road, if there's room for one there. */
type Habit = (o: Air, d: number, rand: () => number) => Flock | undefined;

/** Two arms behind the first of them, one of which may be longer. */
function vee(n: number, apart: number, rand: () => number) {
  const longer = rand() < 0.5 ? 1 : -1;
  const short = Math.floor((n - 1) / 2) - Math.floor(rand() * 3);
  return flock(n, (i) => {
    const both = i <= short * 2;
    const k = both ? Math.ceil(i / 2) : i - short;
    const arm = both ? (i % 2 ? 1 : -1) : longer;
    return { lag: k * apart * 1.05 + (i && between(rand, -0.2, 0.2)), side: arm * k * apart * 0.88, rise: i && between(rand, -0.35, 0.35) };
  }, rand);
}

/** everything that flies high keeps at least this far over the ground, trees and roofs and all (m) */
const LEAST_UP_M = 18;

/** Over the road, `up` above it if the land allows, and back again a little further on. */
function crossing(o: Air, d: number, rand: () => number, up: number): Pick<Flock, 'loop' | 'crosses'> {
  const p = routeAt(o.route, d);
  // straight across, or slantwise from behind you and on ahead
  const [side, a] = [pick(rand, [-1, 1]), between(rand, 0, 1.15)];
  const way: XZ = [-p.dz * side * Math.cos(a) + p.dx * Math.sin(a), p.dx * side * Math.cos(a) + p.dz * Math.sin(a)];
  const [half, r] = [between(rand, 130, 175), between(rand, 58, 74)];
  const loop = new Loop(thereAndBack(p.x, p.z, way, half, r), 20).over(o.ground, LEAST_UP_M, { level: 0.35 });
  // the middle of the first of its straight stretches
  const s = (half / (4 * half + 2 * Math.PI * r)) * loop.lengthM;
  const { x, y, z } = loop.at(s, new THREE.Vector3());
  loop.raise(Math.max(0, p.y + up - y));
  return { loop, crosses: { x, z, s } };
}

/** Round and round beside the road and over it, at least `up` over the land: they come over it, on the far side of their round, as you're coming up to that. */
function circling(o: Air, d: number, rand: () => number, l: number, r: number, wavers: number, up: number): Pick<Flock, 'loop' | 'crosses'> {
  const p = routeAt(o.route, d);
  const [x, z] = beside(o.route, d, l);
  const loop = new Loop(round(x, z, r, wavers, rand() * 6), 15).over(o.ground, up, { level: 0.4 });
  const [ax, az] = [p.x + p.dx * r, p.z + p.dz * r];
  let i = 0;
  for (let k = 1; k < loop.n; k++) if (Math.hypot(loop.xs[k] - ax, loop.zs[k] - az) < Math.hypot(loop.xs[i] - ax, loop.zs[i] - az)) i = k;
  return { loop, crosses: { x: loop.xs[i], z: loop.zs[i], s: (i / loop.n) * loop.lengthM } };
}

const geese: Habit = (o, d, rand) => ({
  kind: 'goose', size: 1.1, tints: ALIKE, pace: 13,
  ...crossing(o, d, rand, between(rand, 27, 35)),
  birds: vee(11 + Math.floor(rand() * 6), spanOf('goose') * 1.1, rand),
  strays: { m: 0.35, upM: 0.3, sec: 6 },
});

/** One behind the other, each a little to the side of the one before it. */
const cranes: Habit = (o, d, rand) => {
  const to = rand() < 0.5 ? 1 : -1;
  return {
    kind: 'crane', size: 1.1, tints: ALIKE, pace: 10.5,
    ...crossing(o, d, rand, between(rand, 24, 31)),
    birds: flock(3 + Math.floor(rand() * 3), (i) => ({ lag: i * 4.2, side: to * i * 2.9, rise: i * 0.3 }), rand),
    strays: { m: 0.6, upM: 0.6, sec: 8 },
  };
};

const hawks: Habit = (o, d, rand) => {
  const n = 1 + +(rand() < 0.6) + +(rand() < 0.25);
  const loop = new Loop(round(...beside(o.route, d, pick(rand, [-1, 1]) * between(rand, 28, 52)), between(rand, 27, 38), 0.08, rand() * 6), 14).over(o.ground, between(rand, 23, 31), { level: 0.6 });
  return { kind: 'hawk', size: 1.15, tints: ALIKE, loop, pace: 10, birds: flock(n, (i) => ({ lag: ((i + rand() * 0.4) / n) * loop.lengthM, side: between(rand, -5, 5), rise: i * between(rand, 4, 7) }), rand), strays: { m: 2.2, upM: 1.6, sec: 9 } };
};

/** On the side where the land falls away, so they're not far above you, nor always. */
const eagles: Habit = (o, d, rand) => {
  const road = routeAt(o.route, d).y;
  const [left, right] = [-70, 70].map((l) => o.ground(...beside(o.route, d, l)));
  const loop = new Loop(round(...beside(o.route, d, (left < right ? -1 : 1) * between(rand, 40, 58)), between(rand, 34, 44), 0.08, rand() * 6), 16).over((x, z) => Math.max(o.ground(x, z), road - 14), between(rand, 26, 36), { level: 1 });
  return { kind: 'eagle', size: 1.15, tints: ALIKE, loop, pace: 11.5, birds: flock(1 + +(rand() < 0.5), (i) => ({ lag: i * loop.lengthM * between(rand, 0.35, 0.6), side: between(rand, -4, 4), rise: i * 6 }), rand), strays: { m: 2, upM: 2, sec: 11 } };
};

/** A loose lot of them that wheel about over the fields and the road. `raven`: larger, and fewer. */
const wheeling = (raven: boolean): Habit => (o, d, rand) => {
  const n = raven ? 3 + Math.floor(rand() * 3) : 10 + Math.floor(rand() * 9);
  return {
    kind: 'crow', size: raven ? 1.45 : 1.15, tints: ALIKE, pace: 8.5,
    ...circling(o, d, rand, pick(rand, [-1, 1]) * between(rand, 8, 32), between(rand, 38, 52), 0.22, between(rand, 17, 22)),
    birds: flock(n, () => ({ lag: between(rand, 0, n * 2.8), side: between(rand, -8, 8), rise: between(rand, -3, 4) }), rand),
    strays: { m: 3, upM: 1.6, sec: 5.5 },
  };
};
const crows = wheeling(false);
const ravens = wheeling(true);

/** A great many small ones, as one cloud that never keeps its shape. */
const starlings: Habit = (o, d, rand) => ({
  kind: 'crow', size: 0.6, tints: ALIKE, pace: 10, swarms: true,
  ...circling(o, d, rand, pick(rand, [-1, 1]) * between(rand, 12, 26), between(rand, 40, 48), 0.22, between(rand, 24, 28)),
  birds: flock(240, () => {
    // all through a ball that's longer than it's wide, thinner toward its edge
    const [a, up, out] = [rand() * 2 * Math.PI, between(rand, -1, 1), rand() ** 0.55];
    const flat = Math.sqrt(1 - up * up) * out;
    return { lag: 17 * flat * Math.cos(a), side: 10 * flat * Math.sin(a), rise: 5.5 * up * out };
  }, rand),
  strays: { m: 1.1, upM: 0.8, sec: 3 },
});

/** Where there's a lake beside the road: along its shore, over the water, the beach and the road by turns. */
const gulls: Habit = (o, d, rand) => {
  const r = between(rand, 28, 38);
  for (let l = 8; l < 170; l += 8)
    for (const side of [1, -1]) {
      const [x, z] = beside(o.route, d, side * l);
      const water = o.terrain.water(x, z);
      if (!water || water.edge > -4) continue;
      const loop = new Loop(round(x, z, r, 0.2, rand() * 6), 13).over((gx, gz) => Math.max(water.level, o.ground(gx, gz)), between(rand, 14, 20), { level: 0.3 });
      const n = 10 + Math.floor(rand() * 5);
      // half of them keep together
      return { kind: 'gull', size: 1.15, tints: ALIKE, loop, pace: 8, birds: flock(n, (i) => ({ lag: rand() * (i % 2 ? 36 : loop.lengthM), side: between(rand, -8, 8), rise: between(rand, -3, 5) }), rand), strays: { m: 3.5, upM: 2, sec: 7 } };
    }
  return undefined;
};

/** Low over a pond, or a pasture with nothing tall on it. */
function swallows(o: Air, p: Placed): Flock {
  const rand = rng(p.seed + 77);
  const { water } = p;
  const rounds = water?.rounds ?? [{ x: p.x, z: p.z, r: p.r * 0.8 }];
  const [a, b] = [rounds[0], rounds[rounds.length - 1]];
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const l = Math.hypot(dx, dz);
  const way: XZ = l ? [dx / l, dz / l] : [Math.sin(p.rot + Math.PI / 2), Math.cos(p.rot + Math.PI / 2)];
  const r = Math.max(...rounds.map((c) => c.r));
  const loop = new Loop(eight(p.x, p.z, way, l / 2 + r * 0.75, r * 0.5), 9).over((x, z) => Math.max(water?.level ?? -Infinity, o.ground(x, z)), water ? 2.6 : 5, { wide: 5, level: 0.2 });
  const n = 5 + Math.floor(rand() * 4);
  return { kind: 'swallow', size: 1.3, tints: ALIKE, loop, pace: 11.5, birds: flock(n, () => ({ lag: rand() * loop.lengthM, side: between(rand, -3, 3), rise: between(rand, -0.6, 2) }), rand), strays: { m: 4, upM: 0.9, sec: 2.6 } };
}

/** Round and round over what's beside the road, having come up from it the way `way` goes, from (x, z), turning to `side` (1 right). */
function awayFrom(o: Pick<Air, 'ground'>, [x, z]: XZ, way: XZ, side: number, pace: number, rand: () => number, up: number) {
  const r = between(rand, 26, 34);
  const far = wentFrom(MEETS_SEC, pace);
  const [qx, qz] = [x + way[0] * far, z + way[1] * far];
  const [ox, oz] = [-way[1] * side, way[0] * side];
  return new Loop((u) => {
    const a = u * 2 * Math.PI;
    const [out, on] = [r * (1 - Math.cos(a)), r * Math.sin(a)];
    return [qx + ox * out + way[0] * on, qz + oz * out + way[1] * on];
  }, 13).over(o.ground, up, { level: 0.4 });
}

/** most are as good as alike, but among pigeons there are dark ones and nearly white ones; and those in Jadewater are all white */
const ALIKE = [0.9, 1.1] as const;
const MIXED: Partial<Record<BirdKind, readonly [number, number]>> = { pigeon: [0.95, 2.1] };
const WHITE = [1.9, 2.3] as const;

/** those that sit on the road: how large they are there and once they fly, and how many (at least, and up to so many more) */
const ON_ROAD: Partial<Record<BirdKind, { sits: number; flies: number; n: [number, number]; pace: number }>> = {
  crow: { sits: 0.7, flies: 1.05, n: [6, 4], pace: 8.5 },
  pigeon: { sits: 0.86, flies: 1.3, n: [9, 7], pace: 9.5 },
  gull: { sits: 0.72, flies: 1, n: [6, 4], pace: 8.5 },
};
/** they keep this far from people, from where roads meet, and from bends that would hide them till you're there (m, and how much the road may turn on the way to them) */
const [CROWD_M, FORK_M, SEEN_FROM_M, TURNS] = [35, 70, 55, 0.6];
/** and off the crosswalks, all of them (m) */
const WALKED_M = 5.5;

/** Would birds be left in peace on the road there, and be seen from far enough off? */
export function quiet(route: Route, d: number) {
  if (route.open && (d < 90 || d > route.lengthM - 90)) return false;
  if (crowdZones(route).some(([a, b]) => within(route, d, a - CROWD_M, b + CROWD_M)) || onCrosswalk(route, d, WALKED_M)) return false;
  if (forksOn(route).some(({ arm }) => within(route, d, Math.min(arm.start, arm.end) - FORK_M, Math.max(arm.start, arm.end) + FORK_M))) return false;
  const [p, q] = [routeAt(route, d), routeAt(route, Math.max(route.open ? 0 : -Infinity, d - SEEN_FROM_M))];
  return p.dx * q.dx + p.dz * q.dz > Math.cos(TURNS);
}

const onRoad = (kind: BirdKind, tints = MIXED[kind] ?? ALIKE): Habit => (o, d, rand) => {
  const { route } = o;
  if (!quiet(route, d)) return undefined;
  const { sits, flies, n: [least, more], pace } = ON_ROAD[kind]!;
  const p = routeAt(route, d);
  // off to the side where the land doesn't rise
  const [left, right] = [-45, 45].map((l) => o.ground(...beside(route, d, l)));
  const side = Math.abs(left - right) < 4 ? pick(rand, [-1, 1]) : left < right ? -1 : 1;
  const n = least + Math.floor(rand() * (more + 1));
  const at = Array.from({ length: n }, (_, i): [number, number, number] => {
    const along = d + between(rand, -4.5, 4.5);
    const [x, z] = beside(route, along, ((i + 0.5 + between(rand, -0.4, 0.4)) / n - 0.5) * 5.8);
    return [x, routeAt(route, along).y + ROAD_UP_M + standsAt(kind) * sits, z];
  });
  const loop = awayFrom(o, [p.x, p.z], turned([p.dx, p.dz], side * 0.75), side, pace, rand, between(rand, 13, 17));
  return {
    kind, size: flies, tints, loop, pace,
    birds: flock(n, () => ({ lag: between(rand, -7, 9), side: between(rand, -5, 5), rise: between(rand, -2, 3) }), rand),
    strays: { m: 1.6, upM: 1, sec: 4 },
    sits: { x: p.x, z: p.z, at, faces: at.map(() => turned([p.dx, p.dz], rand() * 6.28)), leaves: at.map(() => turned([p.dx, p.dz], side * between(rand, 0.45, 1.15))), size: sits, nearM: 12, perPace: 2, pecks: true },
  };
};

/** they sit on wires no further than this from the road, where you'd see them, and nearer than that they'd be over your head; and there are some every so often at most (m) */
const WIRES_M = [13, 47];
const WIRES_EVERY_M = 330;

/** Small black birds side by side on the telegraph wires, wherever those come near the road. */
function* onWires({ route, terrain, ground }: Air): Generator<Flock> {
  const { rail } = terrain;
  if (!rail) return;
  const poles = polesOn(rail, terrain);
  let last = -Infinity;
  for (let i = 1; i < poles.length; i++) {
    const wires = wiresTo(poles[i - 1], poles[i]);
    const d = rail.dAt((poles[i - 1].s + poles[i].s) / 2);
    if (!wires || d < 0 || d - last < WIRES_EVERY_M) continue;
    const p = routeAt(route, d);
    const [from, mid, to] = [wires[0][0], wires[0][Math.floor(wires[0].length / 2)], wires[0][wires[0].length - 1]];
    const l = (mid.z - p.z) * p.dx - (mid.x - p.x) * p.dz;
    if (Math.abs(l) < WIRES_M[0] || Math.abs(l) > WIRES_M[1]) continue;
    last = d;
    const rand = rng(Math.round(d) * 31);
    const kind = 'crow';
    const [sits, side, pace] = [0.5, Math.sign(l), 9];
    const at: [number, number, number][] = [];
    // the two on top, with gaps here and there
    for (const wire of wires.slice(0, 2)) {
      const long = from.distanceTo(to);
      for (let m = between(rand, 0.12, 0.35) * long; m < long * 0.88 && at.length < 20; m += rand() < 0.22 ? between(rand, 1.6, 4) : between(rand, 0.5, 0.85)) {
        const f = (m / long) * (wire.length - 1);
        const { x, y, z } = wire[Math.floor(f)].clone().lerp(wire[Math.floor(f) + 1], f % 1);
        // they've no need to stand up tall
        at.push([x, y + standsAt(kind) * sits * 0.62, z]);
      }
    }
    const face: XZ = [(from.z - to.z) / Math.hypot(to.x - from.x, to.z - from.z), (to.x - from.x) / Math.hypot(to.x - from.x, to.z - from.z)];
    const loop = awayFrom({ ground }, [mid.x, mid.z], turned([p.dx, p.dz], side * 0.5), side, pace, rand, 15);
    yield {
      kind, size: 0.7, tints: ALIKE, loop, pace,
      birds: flock(at.length, () => ({ lag: between(rand, -9, 11), side: between(rand, -6, 6), rise: between(rand, -2.5, 3.5) }), rand),
      strays: { m: 1.8, upM: 1.2, sec: 3.4 },
      // while you can still see them do so, ahead of you
      sits: { x: mid.x, z: mid.z, at, faces: at.map(() => (rand() < 0.8 ? face : [-face[0], -face[1]])), leaves: at.map(() => turned([p.dx, p.dz], side * between(rand, 0, 1.1))), size: sits, nearM: Math.hypot(l, 26 + Math.abs(l)), perPace: 0, pecks: false },
    };
  }
}

/** How many of each there are along a road, spread out evenly over all of it: of those in the air, and of those that wait to be put up. */
interface Many {
  up: [Habit, number][];
  down: [Habit, number][];
}
const ALONG: Record<LandId, Many> = {
  valley: { up: [[geese, 5], [crows, 6], [hawks, 4], [starlings, 1]], down: [[onRoad('crow'), 3], [onRoad('pigeon'), 4]] },
  // open downs, with more sky than anywhere
  rolling: { up: [[geese, 7], [crows, 8], [hawks, 7], [starlings, 2]], down: [[onRoad('crow'), 5], [onRoad('pigeon'), 3]] },
  emberwood: { up: [[eagles, 11], [ravens, 9], [geese, 4]], down: [[onRoad('crow'), 5]] },
  lake: { up: [[hawks, 5], [crows, 4], [geese, 3]], down: [[onRoad('pigeon'), 3]] },
  jade: { up: [[cranes, 7], [hawks, 4], [crows, 4]], down: [[onRoad('pigeon', WHITE), 4]] },
};
/** and along each kilometer of the short roads between them */
const PER_KM: Many = { up: [[crows, 0.8], [hawks, 0.8], [geese, 0.4]], down: [[onRoad('crow'), 0.4]] };

/** those that belong somewhere */
const AT: Partial<Record<LandId, (length: number) => [Habit, number][]>> = {
  // the harbor, the promenade, the north shore, the cliffs and the beach; and pigeons and a gull or two in the town
  lake: (length) => [
    ...[length - 440, length - 330, length - 200, length - 80, 60, 620, 950, 1300, 2300, 3100, 3900, LAKE_AT.falls - 320, LAKE_AT.falls + 330, LAKE_AT.beach - 190, LAKE_AT.beach, LAKE_AT.beach + 210, length - 900].map((d): [Habit, number] => [gulls, d]),
    [onRoad('pigeon'), 215],
    [onRoad('gull'), 760],
    [onRoad('gull'), LAKE_AT.beach - 330],
  ],
  // over the river before the palace
  jade: () => [[cranes, JADE_AT.palace - 420]],
};

/** pastures, that swallows hunt over: every other one of them */
const OPEN: LandmarkKind[] = ['sheep', 'cows', 'horses'];
/** a pond or pasture further from the road than this has none: nobody would see them (m) */
const SWALLOWS_M = 130;
/** if there's no room somewhere, there may be a little way on, or back (m) */
const TRIES_M = [0, 45, -45, 90, -90, 140, -140, 190, -190];

/** All the birds along a road: `own` are the landmarks along that road itself. */
export function flocksBy(o: Air, own: readonly Placed[] = o.plan): Flock[] {
  const { route } = o;
  const { land, link, lengthM } = route;
  const out: Flock[] = [];
  const add = (habit: Habit, d: number, seed: number) => {
    for (const [k, by] of TRIES_M.entries()) {
      const at = route.open ? Math.min(lengthM - 20, Math.max(20, d + by)) : lapPos(route, d + by);
      const made = habit(o, at, rng(Math.round(seed) * 31 + k));
      if (made && clearOf(o, made.loop)) return void out.push(made);
    }
  };
  const { up, down } = link ? PER_KM : ALONG[land];
  for (const [sort, all] of [up, down].entries()) {
    const many = all.map(([habit, n]): [Habit, number] => [habit, link ? Math.max(1, Math.round((n * lengthM) / 1000)) : n]);
    const spread = many.flatMap(([habit, n], k) => Array.from({ length: n }, (_, i) => ({ habit, at: (((i + 0.5) / n + (k + sort * 0.5) * 0.618) % 1) * lengthM }))).sort((a, b) => a.at - b.at);
    // where several come close they make room for each other
    spread.forEach(({ habit, at }, i) => add(habit, at * 0.2 + ((i + 0.5) / spread.length) * lengthM * 0.8, at + 7 + sort));
  }
  if (link) return out;
  for (const [habit, d] of AT[land]?.(lengthM) ?? []) add(habit, d, d + 3);
  const near = own.filter((p) => Math.hypot(p.x - routeAt(route, p.d).x, p.z - routeAt(route, p.d).z) < SWALLOWS_M);
  const over = [...near.filter((p) => p.water), ...near.filter((p) => OPEN.includes(p.kind)).filter((_, i) => i % 2 === 0)];
  for (const p of over) out.push(swallows(o, p));
  if (!o.low) for (const some of onWires(o)) if (clearOf(o, some.loop)) out.push(some);
  return out;
}
