/**
 * The lake route's road, once round Silvermere: through the harbor town and round its square, along the promenade and
 * the north shore, up a zigzag to the clifftop, over the falls, and down to the beach on the south shore.
 *
 * ride3d/lake/land.ts lays the lake and the land out inside it, from the same places.
 */
import { plateau } from './ease';
import { drawLine, nearestAlong, type Corner } from './roadLine';

/** the road goes round this square in the town */
export const SQUARE = { x0: 2200, x1: 2300, z0: -610, z1: -510 };
/** where the road crosses the top of the falls */
export const FALLS = [-2344, 172] as const;
/** the middle of the beach, on the road */
export const BEACH = [176, -640] as const;
/** the town's streets begin and end here */
export const TOWN = { from: [1540, -560], to: [2200, -80] } as const;
/** the zigzag: the foot of the climb, and the top of its last leg */
export const FOOT = [-1420, 764] as const;
export const TOP = [-1650, 962] as const;
/** hairpins are this wide (m) */
const HAIRPIN_M = 10.3;

const CORNERS: Corner[] = [
  // the start line, on the harbor street
  [2050, -560, 0],
  // round the square: left, right, right, right, left
  [2200, -560, 12],
  [2200, -610, 12],
  [2300, -610, 12],
  [2300, -510, 12],
  [2200, -510, 12],
  // the promenade and the north shore
  [2200, -60, 160],
  [2060, 420, 260],
  [1500, 740, 400],
  [600, 800, 900],
  [-300, 690, 900],
  [-1000, 770, 700],
  // the zigzag: two corners to each hairpin
  [-1400, 752, 90],
  [-1600, 862, HAIRPIN_M],
  [-1600, 883, HAIRPIN_M],
  [-1500, 886, HAIRPIN_M],
  [-1500, 907, HAIRPIN_M],
  [-1600, 910, HAIRPIN_M],
  [-1600, 931, HAIRPIN_M],
  [-1500, 934, HAIRPIN_M],
  [-1500, 955, HAIRPIN_M],
  [-1690, 966, 100],
  [-1990, 1010, 170],
  // the clifftop, bending round the cove with the falls in it
  [-2210, 672, 160],
  [-2440, 300, 150],
  [-2200, -20, 180],
  [-1960, -420, 260],
  // the south shore, past the beach, back to the town
  [-1300, -660, 500],
  [-400, -570, 900],
  [500, -680, 900],
  [1150, -650, 700],
  [1480, -560, 300],
];

export const LAKE_LINE = drawLine(CORNERS);
/** how far along the loop the road passes a spot (m) */
export const lakeD = (x: number, z: number) => nearestAlong(LAKE_LINE, x, z);

/** the same places by distance along the loop (m) */
export const LAKE_AT = { foot: lakeD(...FOOT), top: lakeD(...TOP), falls: lakeD(...FALLS), beach: lakeD(...BEACH), town: { from: lakeD(...TOWN.from), to: lakeD(...TOWN.to) } };

/** the last of the climb is steeper (m) */
const KICK_M = 300;

/**
 * The town lies low, right by the water. On either side of it the road is this much higher, since the ground beside it is lower
 * than the road there: it gets there over so much, easing in and out (m).
 */
const BY_TOWN = { up: 1.35, long: 330, ease: 100 };
const BY_TOWN_GRADE = (BY_TOWN.up * 100) / (BY_TOWN.long - BY_TOWN.ease);

/** The gradient in %, but for the way down from the falls, which is whatever brings the lap back to its own height (lakeDescent). */
export function lakeGrade(d: number) {
  const { foot, top, beach, town } = LAKE_AT;
  const roll = Math.sin(d / 420);
  return (
    // dead level in the town, and barely rolling along the shore
    BY_TOWN_GRADE * (plateau(d, town.to, town.to + BY_TOWN.long, BY_TOWN.ease) - plateau(d, town.from - BY_TOWN.long, town.from, BY_TOWN.ease)) -
    0.15 * roll * plateau(d, town.to + BY_TOWN.long, foot, 300) +
    7 * plateau(d, foot, top - KICK_M, 40) +
    10 * plateau(d, top - KICK_M - 20, top + 20, 40) +
    0.3 * roll * plateau(d, top, beach + 330, 300) -
    // down to the beach
    0.95 * plateau(d, beach - 700, beach - 270, 60) +
    0.06 * plateau(d, beach + 180, beach + 610, 60)
  );
}

/** Where the road comes back down: 1 all along the descent, 0 elsewhere. */
export const lakeDescent = (d: number) => plateau(d, LAKE_AT.falls + 130, LAKE_AT.falls + 1880, 120);
