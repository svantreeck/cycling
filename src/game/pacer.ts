/**
 * The pacer: someone your size, on your bike, who rides ahead at the power you pick so you can sit in their draft.
 *
 * They're out in the wind and you aren't, so holding their wheel takes you less: their watts, less what the draft saves.
 * On the flat that's about an eighth off; the slower you both climb the less there is to save, so hills are harder work
 * without their doing any more.
 *
 * Nothing is locked, and they hold their watts: come up short and the gap opens, and the draft fades as it does. Go past
 * and you're in the wind too, so they come back to you. Once they've dropped you they wait, till you're on the wheel
 * again, and they stop and start when you do.
 */
import type { BikeSetup } from './equipment';
import { draftedWatts, steadySpeed, stepSpeed, type Rider } from './physics';

export interface Pacer {
  /** distance along the route (m), like the rider's */
  d: number;
  /** m/s */
  mps: number;
  /** they dropped you, or you've only just met, and they're letting you onto the wheel */
  waiting?: true;
}

/** one bike, tire to tire, and a hand's breadth or two between yours and theirs (m) */
export const BIKE_M = 2.1;
/**
 * How much of your air drag the draft takes away, right on the wheel. A real one takes about twice this, but with nobody
 * to share the work with, their watts should be much like yours: 300 W of theirs takes you 265 or so.
 */
const DRAFT_MAX = 0.14;
/** the draft is full up to this far off the wheel (m), so there's room for legs that aren't quite even, and gone by here */
export const DRAFT_FULL_M = 2.5;
export const DRAFT_END_M = 12;
/** once you've come this far past their back wheel (m), you're in the wind */
const DRAFT_PAST_M = 1;
/** less than this isn't worth calling a draft */
export const DRAFT_MIN = 0.02;

/** The gap to their back wheel from your front one (m): below 0 you overlap, and past two bikes' lengths you lead. */
export const wheelGap = (pacer: Pacer, d: number) => pacer.d - d - BIKE_M;

/** The share of your air drag their draft takes away, by how far off the wheel you are (m). */
export function draftSaving(gap: number): number {
  if (gap <= 0) return DRAFT_MAX * Math.max(0, 1 + gap / DRAFT_PAST_M);
  return DRAFT_MAX * Math.min(1, Math.max(0, (DRAFT_END_M - gap) / (DRAFT_END_M - DRAFT_FULL_M)));
}

export const inDraft = (bike: BikeSetup, saving: number): BikeSetup => (saving > 0 ? { ...bike, cdaFactor: bike.cdaFactor * (1 - saving) } : bike);

/** What the draft saves at this speed (W). */
export const savedWatts = (mps: number, gap: number, rider: Rider, bike: BikeSetup) => draftedWatts(mps, draftSaving(gap), rider, bike);

/** The power that holds their wheel now (W): theirs, less what the draft saves there. */
export const wheelWatts = (watts: number, pacer: Pacer, rider: Rider, bike: BikeSetup) => Math.max(0, watts - draftedWatts(pacer.mps, DRAFT_MAX, rider, bike));

/** they appear this far up the road (m, wheel to wheel), at your speed */
const JOIN_GAP_M = 3;
export const joinPacer = (d: number, mps: number): Pacer => ({ d: d + BIKE_M + JOIN_GAP_M, mps, waiting: true });

/** they give or take this share of their watts between these places (m): being a few under isn't worth losing the wheel over */
const GIVE = 0.03;
const GIVE_M = [0, 3];
/** come past, and they find this much more to stay with you, by this far past (m, as a wheel gap) */
const ANSWER = 0.05;
const ANSWER_M = -2;
/**
 * With you near, they match small changes in your speed, by this share of their watts for each m/s between you, so legs
 * that aren't quite even don't open a gap. It only slows one that's opening: come up short and it still does.
 */
const MATCH = 0.25;
const MATCH_MOST = 0.06;
/** this far back you've been dropped, and they wait until you're this near the wheel again (m) */
export const DROPPED_M = 20;
const BACK_ON_M = 1.5;
/** while they wait, you gain this share of your speed on them, and at most this much (m/s); less over the last few meters */
const WAIT_SHARE = 0.15;
const WAIT_MOST = 1.1;
const WAIT_LAST_M = 8;
/**
 * They never pull away faster than this (m/s). When you're both getting up to speed, from a stop or over the top of a
 * climb, their extra watts would leave you standing: they go with you until you're this near the speed they'll settle at.
 */
const AWAY = 0.8;
const UP_TO_SPEED = [0.6, 0.9];
/** nor do they fall far behind if you ride away (m) */
const TRAIL_M = 16;
/** how fast the waiting and catching up change their speed (m/s² at most) */
const BRAKE = 1.2;
const CHASE = 0.8;
/** they check where you are at least this often (s) */
const LOOK_SEC = 0.5;

const between = (x: number, from: number, to: number) => Math.min(1, Math.max(0, (x - from) / (to - from)));

/** Move them on by `dt` seconds. `you` is where you were and how fast you're going, and `gradePct` is the slope where they are. */
export function stepPacer(pacer: Pacer, watts: number, you: { d: number; mps: number }, dt: number, rider: Rider, bike: BikeSetup, gradePct: number): Pacer {
  // readings can be seconds apart, which is too long to go without looking round
  if (dt > LOOK_SEC) {
    let p = pacer;
    for (let at = 0; at < dt; at += LOOK_SEC) p = stepPacer(p, watts, { d: you.d + you.mps * at, mps: you.mps }, Math.min(LOOK_SEC, dt - at), rider, bike, gradePct);
    return p;
  }
  const gap = wheelGap(pacer, you.d);
  const waiting = gap > (pacer.waiting ? BACK_ON_M : DROPPED_M);
  const slowest = pacer.mps - BRAKE * dt;
  const fastest = pacer.mps + CHASE * dt;
  let mps: number;
  if (waiting) mps = Math.min(fastest, Math.max(slowest, you.mps - Math.min(WAIT_MOST, you.mps * WAIT_SHARE) * (0.15 + 0.85 * between(gap, BACK_ON_M, WAIT_LAST_M))));
  else {
    const give = GIVE * (1 - 2 * between(gap, GIVE_M[0], GIVE_M[1])) + ANSWER * between(-gap, 0, -ANSWER_M);
    const near = 1 - between(Math.abs(gap), 3 * BIKE_M, DRAFT_END_M);
    const match = near * Math.min(MATCH_MOST, Math.max(-MATCH_MOST, (you.mps - pacer.mps) * MATCH));
    mps = stepSpeed(pacer.mps, watts * (1 + give + match), dt, rider, bike, gradePct);
    const most = you.mps + AWAY * between(you.mps / steadySpeed(watts, rider, bike, gradePct), UP_TO_SPEED[0], UP_TO_SPEED[1]);
    if (gap > 0 && mps > most) mps = Math.max(most, Math.min(mps, slowest));
    const behind = -gap - 2 * BIKE_M;
    const least = you.mps + (behind - TRAIL_M) * 0.25;
    if (mps < least) mps = Math.min(least, Math.max(mps, fastest));
  }
  mps = Math.max(0, mps);
  return { d: pacer.d + ((pacer.mps + mps) / 2) * dt, mps, ...(waiting && { waiting }) };
}
