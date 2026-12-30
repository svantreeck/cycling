/** How the balloons of the festival go up and down, and when their burners are lit. No three.js here, so that it can be tested. */
import { smooth } from '../../game/ease';
import { DOWNWIND } from '../wind';

/** those on ropes go this high (m), with a rest at the top and at the foot, and are back where they were after so long (s) */
export const TETHER = { high: 19, every: 84, rests: 0.2 };

/** How high one on ropes is at a time (m). */
export function tetheredUp(time: number, phase: number) {
  const t = (((time + phase) / TETHER.every) % 1) * 2;
  const way = t < 1 ? t : 2 - t;
  return TETHER.high * smooth((way - TETHER.rests) / (1 - 2 * TETHER.rests));
}

/** a burner is lit about once in so long (s), and dies down in the second */
const FIRES = { every: 9, for: 2.4, dies: 0.35 };
/** How hard a burner burns at a time, 0…1. */
export function burning(time: number, phase: number) {
  // now and then twice as long
  const n = Math.floor((time + phase) / FIRES.every);
  const t = time + phase - n * FIRES.every;
  const long = FIRES.for * (n % 3 ? 1 : 1.8);
  return Math.min(1, t / 0.15) * (1 - smooth((t - long) / FIRES.dies));
}

/** the one that takes off goes up this high (m), this fast, and comes down again this fast once nobody's near (m/s) */
export const LAUNCH = { high: 85, up: 1.5, down: 2.5 };
/** it sets out with the rider this far before the festival, and comes back with them further off than the second (m) */
export const SETS_OUT_M = 270;
export const COMES_BACK_M = 800;
/** it picks up speed, and slows down, over this much of its way (m) */
const PICKS_UP_M = 9;

/** How far up it is a moment later. `goes`: it's on its way up. */
export function climbed(up: number, goes: boolean, dt: number) {
  const left = goes ? LAUNCH.high - up : up;
  const gone = LAUNCH.high - left;
  const share = Math.min(1, 0.12 + Math.min(left, gone) / PICKS_UP_M);
  const by = (goes ? LAUNCH.up : -LAUNCH.down) * share * dt;
  return Math.min(LAUNCH.high, Math.max(0, up + by));
}

/** The wind takes it so far by the time it's `up` m high (m): hardly at all until it's over the others, and then over the road, ahead of you. */
export const drifted = (up: number) => 0.03 * up * up;
/** where that is from where it stood, x and z */
export const blown = (up: number) => DOWNWIND.map((w) => (w / Math.hypot(...DOWNWIND)) * drifted(up)) as [number, number];
