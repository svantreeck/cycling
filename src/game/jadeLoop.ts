/**
 * Jadewater's road, which there's only in the world (world/roads.ts), north-west of the lake: through a street hung with
 * lanterns, bamboo woods and up to a temple, then down past the ninjas' camp, over a river and along the palace moat.
 *
 * Places are as on the world's map, x going east and z south. ride3d/jade/land.ts lays out the land it goes through, from
 * the same places.
 */
import { bump, plateau } from './ease';
import { drawLine, nearestAlong, type Corner } from './roadLine';
import type { RouteDef } from './routes';

const CORNERS: Corner[] = [
  // the start line, heading north up the street
  [-2900, -1880, 0],
  [-2900, -2540, 300],
  // through the bamboo
  [-3330, -2990, 320],
  [-3170, -3620, 330],
  // up to the temple
  [-2560, -3560, 330],
  [-2230, -4080, 300],
  [-1560, -4030, 330],
  // down through the pines, past the camp
  [-1230, -3500, 330],
  [-620, -3560, 330],
  [-330, -3010, 300],
  // over the river, and straight along the moat
  [-590, -2640, 250],
  [-590, -1860, 330],
  // back over the tea hills
  [-760, -1330, 240],
  [-1260, -1330, 260],
  [-1680, -1600, 330],
  [-2170, -1260, 300],
  [-2720, -1330, 260],
  [-2900, -1660, 200],
];

export const JADE_LINE = drawLine(CORNERS.map(([x, z, r]) => [-x, -z, r]));
/** how far along the loop the road passes a spot on the map (m) */
export const jadeD = (x: number, z: number) => nearestAlong(JADE_LINE, -x, -z);

const CLIMB = { foot: 2250, long: 1150 };
/** by distance along the loop (m) */
export const JADE_AT = {
  foot: CLIMB.foot,
  /** the temple is at the top */
  top: CLIMB.foot + CLIMB.long,
  camp: Math.round(jadeD(-960, -3530)),
  bridge: Math.round(jadeD(-540, -2720)),
  /** the middle of the palace's front */
  palace: Math.round(jadeD(-590, -2150)),
};

/** The gradient in %, but for the way down from the temple, which is whatever brings the lap back to its own height (jadeDescent). */
function jadeGrade(d: number) {
  const { foot, top, palace } = JADE_AT;
  const { lengthM } = JADE_LINE;
  return (
    // the bamboo woods go up and down a little
    2 * Math.sin((d - 620) / 118) * plateau(d, 620, foot - 60, 160) +
    // steady up to the temple
    4.6 * plateau(d, foot, top, 110) +
    // two rises among the tea, one after the other
    3.2 * (bump(d, palace + 1150, 150) - bump(d, palace + 1530, 150) + bump(d, palace + 2150, 160) - bump(d, palace + 2560, 160)) * plateau(d, palace + 700, lengthM - 250, 100)
  );
}
/** Where the road comes back down: 1 all along the descent, 0 elsewhere. */
const jadeDescent = (d: number) => plateau(d, JADE_AT.top + 420, JADE_AT.bridge - 330, 260);

export const JADE_DEF: RouteDef = {
  id: 'jade',
  name: 'Jadewater Gardens',
  region: 'The Lantern Hills',
  blurb: 'A bit of everything: bamboo woods, one steady hill to a temple, and flat roads along the palace moat.',
  lengthM: JADE_LINE.lengthM,
  grade: jadeGrade,
  closing: jadeDescent,
  path: JADE_LINE,
  stepM: 2.5,
  segments: [
    { kind: 'hill', name: 'Temple Rise', startM: JADE_AT.foot, endM: JADE_AT.top },
    { kind: 'sprint', name: 'Palace Straight', startM: JADE_AT.palace - 150, endM: JADE_AT.palace + 150 },
  ],
  baseAltM: 204,
  scenery: { hills: 0.9 },
};
