/**
 * How often a ride is drawn: not at every chance a fast screen gives, which would only be heat. Computers draw up to 120
 * frames a second as long as they come evenly, and otherwise as many as an iPad or iPhone, which stay under 100: every
 * other frame of a 120 Hz screen.
 */

/** at least this long from one frame to the next (ms): a little under what's meant, as they never land exactly */
const FAST_MS = 7.5;
const CALM_MS = 10;
/** at the fast rate, one that took this long came late (ms) */
const LATE_MS = 12;
/** they're judged this many at a time, about two seconds, and so many of them may be late */
const JUDGED = 240;
const LATE = 0.12;
/** it tries the fast rate again after this long (ms), and twice as long each time that comes to nothing */
const AGAIN_MS = 60_000;

export class Beat {
  private n = 0;
  private late = 0;
  private wait = AGAIN_MS;
  private fast: boolean;
  /** when to try the fast rate again */
  private again = Infinity;

  constructor(private mayBeFast: boolean) {
    this.fast = mayBeFast;
  }

  /** At least this long between two frames (ms). */
  get ms() {
    return this.fast ? FAST_MS : CALM_MS;
  }

  /** One of the ride's frames was drawn `now`, `gap` after the one before it (ms). */
  add(now: number, gap: number) {
    if (!this.fast) {
      if (this.mayBeFast && now >= this.again) this.fast = true;
      return;
    }
    this.n++;
    if (gap > LATE_MS) this.late++;
    if (this.n < JUDGED) return;
    if (this.late > JUDGED * LATE) {
      this.fast = false;
      this.again = now + this.wait;
      this.wait *= 2;
    }
    this.n = this.late = 0;
  }
}
