/**
 * How each bike is laid out: where its wheels, saddle and head tube are, from its angles. Racy bikes are short and steep,
 * with low bars; relaxed ones are long and slack, which makes them steady. In meters, from a little over the ground up:
 * see RAISE_M.
 */
import * as THREE from 'three/webgpu';
import type { Gear } from '../game/look';
import { v } from './riderParts';

/** the axles' height, and the outside of a tire */
export const AXLE_Y = 0.34;
export const TIRE_R = 0.357;
/** tires reach further down than that, so for them to stand on the ground the whole bike goes up by this much */
export const RAISE_M = TIRE_R - AXLE_Y;
export const CRANK_R = 0.17;
/** the front of the shoe from the pedal axle */
export const TOE = 0.105;

interface Layout {
  /** the axles' distance along the bike */
  rear: number;
  front: number;
  /** the head tube's angle from the ground (degrees), how far ahead of its line the front axle is, and its two ends' heights */
  head: number;
  rake: number;
  top: number;
  low: number;
  /** how far forward the saddle and hips are from the road bike's (a steeper seat tube), and the hips' height */
  forward: number;
  hip: number;
  /** the height of the seat tube's top, and of where the stays meet it */
  seat: number;
  stay: number;
  /** the bottom bracket's height */
  bb: number;
  /** the bars from where they are on the road bike (or, with aero bars, on the TT bike), and the rider's shoulders */
  bars: [number, number];
  shoulder: [number, number];
}

const ROAD: Layout = { rear: -0.5, front: 0.575, head: 73, rake: 0.045, top: 0.86, low: 0.72, forward: 0, hip: 0.98, seat: 0.8, stay: 0.775, bb: 0.29, bars: [0, 0], shoulder: [1.33, 0.2] };
const TT: Layout = { rear: -0.43, front: 0.58, head: 75.5, rake: 0.04, top: 0.806, low: 0.735, forward: 0.05, hip: 0.973, seat: 0.715, stay: 0.63, bb: 0.29, bars: [0, 0.02], shoulder: [1.12, 0.4] };
const LAYOUTS: Record<Gear['frame'], Layout> = {
  road: ROAD,
  climb: { ...ROAD, rear: -0.46, front: 0.57, head: 73.5, forward: 0.01, seat: 0.7, stay: 0.685, shoulder: [1.33, 0.205] },
  aero: { ...ROAD, rear: -0.434, front: 0.575, head: 74.5, rake: 0.04, top: 0.82, low: 0.735, forward: 0.025, seat: 0.715, stay: 0.63, bars: [-0.043, 0.014], shoulder: [1.275, 0.262] },
  tt: TT,
  steel: { ...ROAD, front: 0.6, head: 71.5, rake: 0.06, forward: -0.005 },
  // long and slack, with the cranks hung low between the wheels, and clear of the rider's toes
  cobbles: { ...ROAD, rear: -0.485, front: 0.618, head: 70.5, rake: 0.055, low: 0.745, forward: -0.01, hip: 0.952, seat: 0.7, stay: 0.685, bb: 0.262, shoulder: [1.31, 0.195] },
  track: { ...TT, front: 0.575, head: 76 },
};

export function bikeGeometry(frame: Gear['frame']) {
  const g = LAYOUTS[frame];
  const bb = v(0, g.bb, -0.03);
  const saddleY = g.hip - 0.085;
  // the seat tube points at the saddle
  const post = v(0, saddleY - 0.03, -0.225 + g.forward);
  const seatAt = (y: number) => bb.clone().lerp(post, (y - bb.y) / (post.y - bb.y));
  /** the line the fork turns about */
  const headAt = (y: number) => v(0, y, g.front - g.rake - (y - AXLE_Y) / Math.tan(THREE.MathUtils.degToRad(g.head)));
  const rear = v(0, AXLE_Y, g.rear);
  const front = v(0, AXLE_Y, g.front);
  const headLow = headAt(g.low);
  const stay = seatAt(g.stay);
  return {
    bb,
    rear,
    front,
    post,
    saddleY,
    forward: g.forward,
    hips: v(0, g.hip, -0.2 + g.forward),
    shoulder: v(0, ...g.shoulder),
    seat: seatAt(g.seat),
    headAt,
    headTop: headAt(g.top),
    headLow,
    /** what runs either side of the wheels, down to the axles (`x` is 1 on the left, -1 on the right): the fork's legs… */
    fork: (x: number) => [headAt(headLow.y - 0.008).setX(x * 0.042), headAt(0.56).add(v(x * 0.052, 0, 0.004)), front.clone().setX(x * 0.056)],
    /** …and the stays */
    chainstay: (x: number) => [v(x * 0.032, bb.y + 0.002, -0.06), rear.clone().setX(x * 0.06)],
    seatstay: (x: number) => [v(x * 0.02, stay.y, stay.z + 0.005), rear.clone().setX(x * 0.06)],
    /** where the down tube meets the head tube */
    downTop: headAt(g.low + 0.025),
    bars: v(0, ...g.bars),
  };
}
export type BikeGeometry = ReturnType<typeof bikeGeometry>;
