/** How smoothly the 3D view has been drawn over a ride: now, on average, and at its worst. */
import type { Detail } from './quality';

/** frame times are counted in steps this fine (ms), and anything over the last step counts there: an hour is 200,000 frames */
const STEP_MS = 0.5;
const STEPS = 2000;
/** "now" is the last second */
const RECENT_MS = 1000;

export interface FrameRates {
  now: number;
  /** null until some of the ride has been drawn that wasn't paused */
  average: number | null;
  /** the frame rate over the slowest one frame in a hundred */
  low: number | null;
}

export class FrameLog {
  /** what it's being drawn with */
  detail?: Detail;
  /** what draws it: the older one is for browsers without the newer */
  by?: 'WebGPU' | 'WebGL';
  private ride: number | null = null;
  private counts = new Uint32Array(STEPS);
  private sums = new Float64Array(STEPS);
  private frames = 0;
  private totalMs = 0;
  private recent: number[] = [];
  private recentMs = 0;

  /** One frame of a ride, and how long since the one before it. A new ride starts the count again. While `paused`, it only counts for how it is now: fewer are drawn then, on purpose. */
  add(ride: number, ms: number, paused = false) {
    if (ride !== this.ride) this.reset(ride);
    if (!(ms > 0)) return;
    if (!paused) {
      const step = Math.min(STEPS - 1, Math.floor(ms / STEP_MS));
      this.counts[step]++;
      this.sums[step] += ms;
      this.frames++;
      this.totalMs += ms;
    }
    this.recent.push(ms);
    this.recentMs += ms;
    while (this.recent.length > 1 && this.recentMs - this.recent[0] >= RECENT_MS) this.recentMs -= this.recent.shift()!;
  }

  /** The frame rates of a ride so far, or null if none of it has been drawn. */
  rates(ride: number): FrameRates | null {
    if (ride !== this.ride || !this.recent.length) return null;
    const now = (this.recent.length / this.recentMs) * 1000;
    if (!this.frames) return { now, average: null, low: null };
    return { now, average: (this.frames / this.totalMs) * 1000, low: this.low() };
  }

  private low() {
    const want = Math.max(1, Math.round(this.frames / 100));
    let left = want;
    let ms = 0;
    for (let i = STEPS - 1; i >= 0 && left > 0; i--) {
      if (!this.counts[i]) continue;
      const take = Math.min(left, this.counts[i]);
      ms += (this.sums[i] / this.counts[i]) * take;
      left -= take;
    }
    return (want / ms) * 1000;
  }

  private reset(ride: number) {
    this.ride = ride;
    this.counts.fill(0);
    this.sums.fill(0);
    this.frames = this.totalMs = this.recentMs = 0;
    this.recent = [];
  }
}

/** The ride being drawn, or the last one. Kept whether or not it's showing, so turning it on part-way has the whole ride. */
export const frameLog = new FrameLog();
