/** Where the homes of a village stand round its green, and the lanes to their doors, all in the village's own measures (landmarks.ts builds it). */
import type { Route } from '../game/routes';
import { frontDoor } from './houses';
import { rng } from './kit';
import { DOORSTEP } from './openings';
import { nearestAlong, type Paving, type Point } from './pathPlan';
import { OUT_OF_REACH_M } from './wayRound';

/** the cobbled round by the well, in the middle of the green, and where the street from the road comes to it (landmarks.ts DOORS) */
export const WELL = { x: 0, z: 7, round: 2.8 };
/** lamp posts on the green */
export const LAMPS = [
  [-7, 9],
  [7, 9],
  [-3.2, 1.4],
];
/** where each home is, and how far it's turned from facing the road: most look at the green, those by the road the most */
const SPOTS: [x: number, z: number, ry: number][] = [
  [-21, 2, 1],
  [-13, 15, 1.75],
  [13, 15, -1.25],
  [22, 1, -0.4],
  [-20, -15, 0.6],
  [19, -15, -0.6],
];
/** a front garden is this deep, up to its fence, and a cabin has a porch this deep */
export const GARDEN = 3.4;
/** the gap in the fence is twice this wide, for a lane to go through */
export const GATE_HALF = 0.8;
const PORCH = 1.9;
/** no two villages were built alike: a home may be turned this much more or less */
const ASKEW = 0.12;

export interface Home {
  x: number;
  z: number;
  ry: number;
  w: number;
  d: number;
  h: number;
  /** luck for its walls and its roof, 0…1 */
  wall: number;
  roof: number;
  chimney: boolean;
}

/** The homes of the village with this seed. */
export function homesOf(seed: number): Home[] {
  const rand = rng(seed);
  // its own luck, so that the homes stay the size and the color they are
  const askew = rng(seed + 5);
  return SPOTS.map(([x, z, ry]) => ({ x, z, ry: ry + (askew() * 2 - 1) * ASKEW, w: 6 + rand() * 2.5, d: 5 + rand() * 1.5, h: 3.4 + rand() * 1.4, wall: rand(), roof: rand(), chimney: rand() < 0.7 }));
}

/** a lane to a gate comes past the front of the garden and turns in this far from it, or for those behind the green, straight up to it from further off */
const TURN_IN = 1.5;
const STRAIGHT_UP = 3;
/** lanes for the homes at the back leave the others this far from the middle of the green */
const FORK_X = 9.3;
/** where the road doesn't come to it, there's as much of a street as leads to those two (its z) */
export const STREET_TO = 24;
/** the street's cobbles and curb, and a lane's cobbles, to either side of its middle */
const STREET_HALF = 1.1;
const LANE_HALF = 0.5;

/** a lane goes in under the doorstep a little, so that no grass shows between them */
const TUCKED = 0.06;

/** Do lanes lead to the homes of this village? One that's only seen from far off has none. */
export const hasLanes = (route: Route, { x, z, d }: Point & { d: number }) => Math.abs(nearestAlong(route, x, z, d).l) < OUT_OF_REACH_M;

/** the spot this far from `a` on the way to `b` */
const toward = (a: Point, b: Point, m: number): Point => {
  const long = Math.hypot(b.x - a.x, b.z - a.z);
  return { x: a.x + ((b.x - a.x) * m) / long, z: a.z + ((b.z - a.z) * m) / long };
};

/** a way to a home from corner to corner, of one paving all along it */
export interface HomeLane {
  corners: Point[];
  paving: Paving;
}

/**
 * A lane to the doorstep of each home: from the well to those on either side of the green, and from the street to those
 * along it. The homes behind have stepping stones instead, all the way from the lane that goes by. `street` is that, or as
 * much as there is.
 */
export function lanesOf(homes: Home[], street: Point[], gardens: boolean): HomeLane[] {
  const [gate, step] = gardens ? [GARDEN, DOORSTEP] : [PORCH, PORCH];
  /** a spot in front of a home's door, `out` from its gate */
  const before = ({ x, z, ry, w, d }: Home, out: number): Point => {
    const [l, m] = [frontDoor(w), d / 2 + gate + out];
    return { x: x + l * Math.cos(ry) + m * Math.sin(ry), z: z - l * Math.sin(ry) + m * Math.cos(ry) };
  };
  const atDoor = (home: Home) => before(home, step - gate - TUCKED);
  const [left, leftFront, rightFront, right, leftBack, rightBack] = homes;
  const beside = [[left, leftBack], [right, rightBack]].flatMap(([near, back]) => {
    const turn = before(near, TURN_IN);
    const from = toward(WELL, turn, WELL.round + 0.1);
    const fork = toward(from, turn, ((FORK_X - Math.abs(from.x)) / Math.abs(turn.x - from.x)) * Math.hypot(turn.x - from.x, turn.z - from.z));
    const up = before(back, STRAIGHT_UP);
    return [
      { corners: [from, turn, atDoor(near)], paving: 'lane' as const },
      { corners: [toward(fork, up, LANE_HALF), up, atDoor(back)], paving: 'steps' as const },
    ];
  });
  const along = [leftFront, rightFront].map((home) => {
    const turn = before(home, TURN_IN);
    const off = (p: Point) => Math.hypot(p.x - turn.x, p.z - turn.z);
    const from = street.reduce((a, b) => (off(b) < off(a) ? b : a));
    return { corners: [toward(from, turn, STREET_HALF), turn, atDoor(home)], paving: 'lane' as const };
  });
  return [...beside, ...along];
}
