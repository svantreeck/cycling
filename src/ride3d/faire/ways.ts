/** Where people walk at the faire: the way up to the castle, which is paved, and the grass they've worn off the meadow. No three.js here. */
import type { Lane, Point } from '../pathPlan';
import type { Worn } from '../worn';
import { ARCH, LISTS, RANGE, WAY_UP, type Faire } from './land';
import { BARRIER } from './tilt';

type Spot = [a: number, l: number];

/** the lane along the stalls: from where the way to the castle leaves it, to the archers (m) */
export const LANE_L = 41;

/** From the lane up to the castle's gate. */
export const castleWay = (faire: Faire): Lane & { d: number } => ({
  corners: WAY_UP.map(([a, l]) => faire.at(a, l)),
  bend: 9,
  paving: 'lane',
  half: 1.1,
  d: faire.d + WAY_UP[0][0],
  open: [true, false],
});

/** what's worn bare: all over round some spots, and along ways from one to the next, so wide to each side (m) */
interface Bare {
  rounds: [...Spot, r: number][];
  ways: [from: Spot, to: Spot, half: number][];
}
const BARE: Bare[] = [
  // before the shop, and from there to the way in and to the lane
  {
    rounds: [[6, 28.4, 3.6], [0.3, 31.4, 2]],
    ways: [[[6, 28], [24, 16.5], 0.9], [[8.5, 27.5], [31, LANE_L - 0.5], 1], [[5, 29], [0.3, 31.4], 0.9]],
  },
  // in through the arch, and along the stalls
  {
    rounds: [[ARCH.a - 1, ARCH.l, 2.6], [47, LANE_L, 3.2]],
    ways: [[[ARCH.a - 3, ARCH.l], [43.5, 18.5], 1.6], [[43.5, 18.5], [47, 28], 1.6], [[47, 28], [47, LANE_L], 1.7]],
  },
  {
    rounds: [[112, LANE_L + 1, 2.4], [60, LANE_L + 1, 2.6]],
    ways: [[[31, LANE_L + 1], [134, LANE_L + 0.4], 1.8]],
  },
  // the tavern, the dance, the minstrels, and the archers
  {
    rounds: [[141, 39, 5.4], [149, 24.5, 5.6], [159.5, 30, 2.6]],
    ways: [[[134, LANE_L + 0.4], [168, 38], 1.6], [[143, 37], [147, 29], 1.3], [[151, 26], [159.5, 30], 1.2]],
  },
  { rounds: [], ways: [[[RANGE.from - 0.6, RANGE.near], [RANGE.from - 0.6, RANGE.far], 1.5]] },
];

/** The land that's trodden down to the earth, a part at a time. */
export const troddenOn = (faire: Faire): Worn[] =>
  BARE.map(({ rounds, ways }) => ({
    rounds: rounds.map(([a, l, r]) => ({ ...faire.at(a, l), r })),
    ways: ways.map(([from, to, half]) => ({ from: faire.at(...from), to: faire.at(...to), half })),
  }));

/** the sand the knights ride on goes this far beyond the barrier's ends, and to each side of it (m) */
const [PAST_M, SAND_HALF_M] = [3.6, 5.3];
export function sandOn(faire: Faire): Worn {
  const [from, to] = [BARRIER.from - PAST_M, BARRIER.to + PAST_M].map((a): Point => faire.at(a, BARRIER.l));
  return { rounds: [], ways: [{ from, to, half: Math.min(SAND_HALF_M, (LISTS.far - LISTS.near) / 2) }] };
}
