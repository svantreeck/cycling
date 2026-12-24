/**
 * Where the pacer is drawn. Their place comes from the trainer's readings, a few a second, as a gap to yours, and it's
 * the gap that's eased: so on the wheel you both move as one, however the readings come.
 *
 * They ride a little to your left, so you see them past yourself, and move over as you come alongside.
 */
import type { Pacer } from '../game/pacer';
import { wheelGap } from '../game/pacer';

/** how far to your left (m), on their wheel and side by side */
const LINE_L = 0.6;
const ASIDE_L = 1.15;
/** they move over as the wheels come this near to overlapping, and are clear by here (m, wheel gaps) */
const MOVE_FROM_M = 0.1;
const MOVE_BY_M = -0.7;
/** smoothing of the gap and of moving over (per s) */
const GAP_EASE = 3;
const SIDE_EASE = 1.8;
const APPEAR_SEC = 0.9;

export interface PacerState {
  /** distance along the route (m), like the rider's */
  d: number;
  /** m to the right of the middle of the road, so below 0 */
  l: number;
  /** m/s */
  v: number;
  /** 0 (gone) … 1 (all there) */
  there: number;
}

export interface PacerInput {
  dt: number;
  /** the rider as drawn (m) */
  d: number;
  /** the pacer and the rider at the last reading; null when riding alone */
  pacer: Pacer | null;
  routeD: number;
  paused: boolean;
}

export class PacerView {
  private gap = 0;
  private l = -LINE_L;
  private v = 0;
  private there = 0;

  reset() {
    this.there = 0;
  }

  /** Move on by a frame. Null when there's nobody to draw. */
  step({ dt: frame, d, pacer, routeD, paused }: PacerInput): PacerState | null {
    const dt = Math.max(0, frame);
    if (pacer) {
      const gap = pacer.d - routeD;
      const wheel = wheelGap(pacer, routeD);
      const over = Math.min(1, Math.max(0, (MOVE_FROM_M - wheel) / (MOVE_FROM_M - MOVE_BY_M)));
      const l = -(LINE_L + (ASIDE_L - LINE_L) * over);
      const fresh = this.there === 0;
      this.gap += (gap - this.gap) * (fresh ? 1 : 1 - Math.exp(-dt * GAP_EASE));
      this.l += (l - this.l) * (fresh ? 1 : 1 - Math.exp(-dt * SIDE_EASE));
      this.v = paused ? 0 : pacer.mps;
      this.there = Math.min(1, this.there + dt / APPEAR_SEC);
    } else this.there = Math.max(0, this.there - dt / APPEAR_SEC);
    return this.there > 0 ? { d: d + this.gap, l: this.l, v: this.v, there: this.there } : null;
  }
}
