/**
 * Emberwood's road: along the valley floor, then Emberpeak, a long steady climb with two sets of switchbacks to a ski
 * village at the top, and back down the near side in long bends, so that the lap stays by the lake on the map.
 *
 * ride3d/ember/land.ts lays out the mountain it goes over, from the same places.
 */
import { bump, plateau } from './ease';
import { drawLine, nearestAlong, type Corner } from './roadLine';

/** hairpins are this wide (m) */
const HAIRPIN_M = 13;

/** A set of switchbacks: `bends` hairpins between legs that go back and forth across the slope. */
export interface Switchbacks {
  /** where the first leg starts, and the way it goes (degrees from +x round to -z: east is 0 and north 90) */
  x: number;
  z: number;
  way: number;
  bends: number;
  /** how long each leg is, and how far up the slope it gets besides the width of the hairpins (m) */
  legM: number;
  upM: number;
}

export const LOWER: Switchbacks = { x: -800, z: -260, way: 4, bends: 4, legM: 290, upM: 22 };
export const UPPER: Switchbacks = { x: 720, z: -1040, way: 28, bends: 4, legM: 230, upM: 20 };

/** a spot by a set of switchbacks: `along` its first leg, and `up` the slope from it */
export function fromSwitchbacks({ x, z, way }: Switchbacks, along: number, up: number): [number, number] {
  const [c, s] = [Math.cos((way * Math.PI) / 180), Math.sin((way * Math.PI) / 180)];
  return [x + along * c - up * s, z - along * s - up * c];
}
/** and the other way round */
export function toSwitchbacks({ x, z, way }: Switchbacks, px: number, pz: number) {
  const [c, s] = [Math.cos((way * Math.PI) / 180), Math.sin((way * Math.PI) / 180)];
  return { along: (px - x) * c - (pz - z) * s, up: -(px - x) * s - (pz - z) * c };
}
/** how far up the slope the last leg ends (m) */
export const switchbacksUp = ({ bends, upM }: Switchbacks) => bends * (upM + 2 * HAIRPIN_M) + upM;

/** two corners to each hairpin */
const corners = (s: Switchbacks): Corner[] =>
  Array.from({ length: s.bends }, (_, i): Corner[] => {
    const along = i % 2 ? 0 : s.legM;
    const up = i * (s.upM + 2 * HAIRPIN_M) + s.upM;
    return [up, up + 2 * HAIRPIN_M].map((u) => [...fromSwitchbacks(s, along, u), HAIRPIN_M] as Corner);
  }).flat();

const CORNERS: Corner[] = [
  // the start line, heading west along the valley
  [1900, 1053, 0],
  [1250, 990, 500],
  [700, 760, 400],
  [120, 960, 400],
  [-500, 860, 350],
  [-860, 420, 300],
  // up through the forest
  [-1010, -30, 250],
  [-900, -262, 110],
  ...corners(LOWER),
  // round the shoulder of the mountain, over the gorge
  [-560, -522, 60],
  [-180, -560, 260],
  [120, -760, 220],
  [520, -930, 260],
  ...corners(UPPER),
  // over the snow to the pass, and through the village
  [900, -1330, 60],
  [1160, -1500, 160],
  [1330, -1800, 200],
  [1750, -1960, 260],
  [2350, -1900, 220],
  // down the near side, back and forth across the slope above the valley
  [2790, -2010, 190],
  [2900, -1500, 160],
  [2400, -1330, 240],
  [1960, -1420, 110],
  [1880, -1040, 130],
  [2380, -950, 260],
  [2910, -1060, 130],
  [2940, -640, 140],
  [2300, -500, 200],
  [2020, -130, 170],
  [2480, 100, 240],
  [2900, 160, 200],
  // and back along the valley
  [2980, 680, 240],
  // in line with the start
  [2560, 1117, 300],
];

/** the slope it winds down, from side to side and from top to bottom */
export const DESCENT = { x0: 1900, x1: 2940, z0: -1800, z1: 100 };

export const EMBER_LINE = drawLine(CORNERS);
/** how far along the loop the road passes a spot (m) */
export const emberD = (x: number, z: number) => nearestAlong(EMBER_LINE, x, z);

/** the climb is this long: at 185 W a big rider is on it for over half an hour, and a small strong one for 20 minutes */
const CLIMB_M = 6000;
const FOOT_D = Math.round(emberD(-860, 470) / 10) * 10;
/** the middle of each hairpin, in order up the climb (m) */
export const BENDS = [LOWER, UPPER].flatMap((s) =>
  Array.from({ length: s.bends }, (_, i) => emberD(...fromSwitchbacks(s, i % 2 ? 0 : s.legM, i * (s.upM + 2 * HAIRPIN_M) + s.upM + HAIRPIN_M))),
);
/** where each set starts and ends */
export const SWITCHBACKS_AT = [LOWER, UPPER].map((s) => [emberD(s.x, s.z), emberD(...fromSwitchbacks(s, s.bends % 2 ? 0 : s.legM, switchbacksUp(s)))] as const);

/** by distance along the loop (m) */
export const EMBER_AT = { foot: FOOT_D, top: FOOT_D + CLIMB_M, sprint: Math.floor(EMBER_LINE.lengthM / 50) * 50 - 600 };
/** the boards up the climb that count down the kilometers to the top, by how many are left */
export const KM_BOARDS = [5, 4, 3, 2, 1].map((left) => ({ left, d: EMBER_AT.top - left * 1000 }));

/** past the top the road is level through the village for this long, and it's all downhill from there to the valley (m) */
const VILLAGE_M = 560;
const VALLEY_D = Math.round(emberD(2620, 120));

/** The gradient in %, but for the way down, which is whatever brings the lap back to its own height (emberDescent). */
export function emberGrade(d: number) {
  const { foot, top } = EMBER_AT;
  const valley = 1 - plateau(d, foot - 250, VALLEY_D + 200, 200);
  return (
    // up and down a little along the valley, with two rises before the run-in to the line
    valley * plateau(d, 100, EMBER_LINE.lengthM - 100, 200) * (0.7 * Math.sin(d / 230) + 0.5 * Math.sin(d / 97 + 1)) +
    3.1 * (bump(d, VALLEY_D + 420, 150) - bump(d, VALLEY_D + 760, 150) + bump(d, VALLEY_D + 1030, 110) - bump(d, VALLEY_D + 1270, 110)) +
    // Emberpeak: steady, to hold one power all the way up, and a little steeper in the second half
    4.6 * plateau(d, foot, top, 120) +
    0.95 * plateau(d, foot + 2800, top, 250) +
    0.2 * Math.sin((d - foot) / 160) * plateau(d, foot + 200, top - 200, 300)
  );
}

/** Where the road comes back down: 1 all along the descent, 0 elsewhere. */
export const emberDescent = (d: number) => plateau(d, EMBER_AT.top + VILLAGE_M, VALLEY_D, 350);
