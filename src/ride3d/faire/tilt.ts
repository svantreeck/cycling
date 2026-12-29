/**
 * How two knights ride at each other along the barrier, each with it on their left: they set off from its two ends, meet in
 * the middle, slow down, and turn round its far end, to come back on the other side. No three.js here.
 */
import { smooth } from '../../game/ease';
import { LISTS } from './land';

const MIDDLE_A = (LISTS.from + LISTS.to) / 2;
/** the barrier is along here, between these */
export const BARRIER = { l: (LISTS.near + LISTS.far) / 2, from: MIDDLE_A - 25, to: MIDDLE_A + 25 };
/** they ride straight on for so long, and round its end so far out from it; in the middle they come this near it (m) */
const LONG_M = 54;
const [WIDE_M, CLOSE_M] = [2.5, 1.25];
/** they've closed in on it after so much, and leave it again over as much (m) */
const CLOSES_M = 15;
const ROUND_M = Math.PI * WIDE_M;
const WAY_M = LONG_M + ROUND_M;

/** they gallop at this (m/s), get there by so much, and rein in from so far on (m/s², m); round the end they walk */
const [GALLOP, FASTER, REIN_M, WALK] = [9.6, 3.5, 32, 2.4];
/** the last of it, over which they come to stand (m) */
const STOPS_M = 1.6;
/** how fast they go, so far along their way */
function speedAt(s: number) {
  const slows = (GALLOP ** 2 - WALK ** 2) / (LONG_M - REIN_M);
  const v = Math.min(Math.sqrt(2 * FASTER * (s + 0.02)), GALLOP, s < REIN_M ? GALLOP : Math.sqrt(Math.max(WALK ** 2, GALLOP ** 2 - slows * (s - REIN_M))));
  return s > WAY_M - STOPS_M ? Math.min(v, Math.max(0.12, WALK * Math.sqrt((WAY_M - s) / STOPS_M))) : v;
}
/** where they've got to at even steps of time */
const STEP_S = 1 / 30;
const GONE = (() => {
  const out = [0];
  while (out[out.length - 1] < WAY_M - 0.02) out.push(out[out.length - 1] + speedAt(out[out.length - 1]) * STEP_S);
  return Float32Array.from(out);
})();

/** how long all of that takes, and when they meet (s) */
export const RIDE_S = (GONE.length - 1) * STEP_S;
export const MEET_S = GONE.findIndex((s) => s >= LONG_M / 2) * STEP_S;

/** how far along their way they are `t` seconds after they set off (m) */
export function goneAt(t: number) {
  const at = Math.min(GONE.length - 1, Math.max(0, t / STEP_S));
  const i = Math.min(GONE.length - 2, Math.floor(at));
  return GONE[i] + (GONE[i + 1] - GONE[i]) * (at - i);
}

export interface Fix {
  a: number;
  l: number;
  /** 0 is along the road, and to the left of that is more */
  way: number;
}
const out = (s: number) => CLOSE_M + (WIDE_M - CLOSE_M) * (1 - smooth(Math.min(s, LONG_M - s) / CLOSES_M));
/** Where someone is `s` meters along it: on the road's side of the barrier, going as the road does, or `back` on its other side. */
export function wayAt(s: number, back: boolean, fix: Fix) {
  const { l } = BARRIER;
  const side = back ? -1 : 1;
  if (s <= LONG_M) {
    const x = s - LONG_M / 2;
    const far = out(s);
    // it turns in and out a little with its way
    const turns = Math.atan2(out(Math.min(LONG_M, s + 0.5)) - out(Math.max(0, s - 0.5)), 1);
    fix.a = MIDDLE_A + side * x;
    fix.l = l - side * far;
    fix.way = (back ? Math.PI : 0) - turns;
    return fix;
  }
  const turn = Math.min(Math.PI, (s - LONG_M) / WIDE_M);
  fix.a = MIDDLE_A + side * (LONG_M / 2 + Math.sin(turn) * WIDE_M);
  fix.l = l - side * Math.cos(turn) * WIDE_M;
  fix.way = (back ? Math.PI : 0) + turn;
  return fix;
}

/** the rider's here when the knights meet, so that they see it (m) */
const SEEN_A = 60;
/** they rest at least so long before they ride again (s), and wait for a rider who'll be there within the second */
const [RESTS_S, WAITS_S] = [7, 45];
/** Is it time to set off, after a rest of so long, with the rider at `a` and going at `v` m/s? */
export function itsTime(rests: number, a: number, v: number) {
  const until = (SEEN_A - a) / Math.max(v, 2.5);
  // they'd come too late for this one, or there's time for another first
  if (until < MEET_S - 1.5 || until > WAITS_S) return rests > RESTS_S;
  return until <= MEET_S;
}
