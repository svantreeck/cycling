/**
 * What takes the camera from its place behind the rider (chase.ts), and brings it back:
 *
 * - The start: until the ride begins it sees just what's in the picture on Home, and then it moves back to its place.
 * - A junction coming up: it rises, so that you see how the roads part while there's time to choose, and settles again once
 *   you're past.
 * - A rest: when you've stood still for a moment it comes closer and goes slowly round you, for as long as that lasts. With
 *   the first pedal stroke it's back behind you, the shorter way round, before you've picked up speed.
 *
 * Someone who'd rather have less motion gets none of it.
 */
import { smooth } from '../game/ease';
import type { Away } from './chase';

/** from the picture of the start to its place takes it this long (s), once the picture has gone from in front of it: it sees the same until then */
export const START_SEC = 2.8;
const FADES_SEC = 0.35;
/** it rises this gently, and settles (s) */
const RISE_SEC = 3.5;
const SETTLE_SEC = 4;
/** stand this long and it sets off (s), coming closer over so long, and goes once round in this long */
export const REST_SEC = 4;
const CLOSER_SEC = 3.5;
export const ROUND_SEC = 52;
/** it's going round at full speed after some of this (s) */
const GETS_GOING_SEC = 1.6;
/** and it's back behind you after this (s): round first, then away */
export const BACK_SEC = 1.2;
const LEAVES_AT = 0.3;

export interface Now {
  /** the ride hasn't begun: it's still seen as in the picture of the start */
  waits?: boolean;
  /** there's a junction to choose at, or you've just come through one */
  junction: boolean;
  /** the rider has stopped in the middle of a ride */
  standing: boolean;
  /** they'd rather have less motion */
  still: boolean;
}

export class Moments implements Away {
  /** how much the view is still that of the picture of the start, 0…1 */
  start = 0;
  rise = 0;
  close = 0;
  round = 0;
  /** how much of START_SEC is left, and before that a little more */
  private toGo = 0;
  private risen = 0;
  private stood = 0;
  private going = 0;
  /** where it was when it set off back, and how long ago that is */
  private back: { round: number; close: number; sec: number } | null = null;

  /** Straight back behind the rider: they've been put somewhere else. */
  reset() {
    this.start = this.toGo = this.rise = this.close = this.round = this.risen = this.stood = this.going = 0;
    this.back = null;
  }

  update(dt: number, { waits = false, junction, standing, still }: Now) {
    if (still) return this.reset();
    this.toGo = waits ? 1 + FADES_SEC / START_SEC : Math.max(0, this.toGo - dt / START_SEC);
    this.start = smooth(Math.min(1, this.toGo));
    this.risen = Math.min(1, Math.max(0, this.risen + (junction ? dt / RISE_SEC : -dt / SETTLE_SEC)));
    this.rise = smooth(this.risen);
    this.stood = standing ? this.stood + dt : 0;
    if (this.stood >= REST_SEC) this.goRound(dt);
    else if (this.close) this.goBack(dt);
  }

  private goRound(dt: number) {
    if (this.back) this.going = 0;
    this.back = null;
    this.going += dt;
    this.close = smooth(Math.min(1, this.approach(this.close) + dt / CLOSER_SEC));
    this.round += ((2 * Math.PI) / ROUND_SEC) * (1 - Math.exp(-this.going / GETS_GOING_SEC)) * dt;
  }

  /** how far along its way in it is, for how close it has come: `smooth` the other way round */
  private approach(close: number) {
    return 0.5 - Math.sin(Math.asin(1 - 2 * close) / 3);
  }

  private goBack(dt: number) {
    // the shorter way round
    this.back ??= { round: Math.atan2(Math.sin(this.round), Math.cos(this.round)), close: this.close, sec: 0 };
    const { back } = this;
    back.sec += dt;
    const t = Math.min(1, back.sec / BACK_SEC);
    this.round = back.round * (1 - smooth(t));
    this.close = back.close * (1 - smooth((t - LEAVES_AT) / (1 - LEAVES_AT)));
    if (t < 1) return;
    this.back = null;
    this.close = this.round = this.going = 0;
  }
}
