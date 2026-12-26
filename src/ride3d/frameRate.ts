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

/** What a frame takes, on average over the ride and for the slowest 1% (ms): for our own code, and for the graphics card. */
export interface Work {
  js: { now: number; average: number; slow: number } | null;
  /** now and then one is timed, only while the frame rate is showing (GpuClock) */
  gpu: { now: number; average: number } | null;
}

/** How long each of many things took, added up in steps so that an hour of them takes no more room than a minute. */
class Tally {
  private counts = new Uint32Array(STEPS);
  private sums = new Float64Array(STEPS);
  private total = 0;
  private recent: number[] = [];
  n = 0;

  /** `recentFor` says how much of what was added last is "now": as many as add up to this (ms), or this many */
  constructor(private recentFor: { ms: number } | { n: number }) {}

  /** `kept`: does it count for the whole ride too? */
  add(ms: number, kept = true) {
    if (kept) {
      const step = Math.min(STEPS - 1, Math.floor(ms / STEP_MS));
      this.counts[step]++;
      this.sums[step] += ms;
      this.n++;
      this.total += ms;
    }
    const { recent, recentFor } = this;
    recent.push(ms);
    if ('n' in recentFor) recent.splice(0, recent.length - recentFor.n);
    else for (let sum = recent.reduce((a, x) => a + x, 0); recent.length > 1 && sum - recent[0] >= recentFor.ms; ) sum -= recent.shift()!;
  }

  /** the average of what was added last, or null if nothing was */
  get now() {
    return this.recent.length ? this.recent.reduce((a, x) => a + x, 0) / this.recent.length : null;
  }
  get average() {
    return this.total / this.n;
  }
  /** the average of the slowest one in a hundred */
  get slow() {
    const want = Math.max(1, Math.round(this.n / 100));
    let left = want;
    let ms = 0;
    for (let i = STEPS - 1; i >= 0 && left > 0; i--) {
      if (!this.counts[i]) continue;
      const take = Math.min(left, this.counts[i]);
      ms += (this.sums[i] / this.counts[i]) * take;
      left -= take;
    }
    return ms / want;
  }
}

export class FrameLog {
  /** what it's being drawn with */
  detail?: Detail;
  /** what draws it: the older one is for browsers without the newer */
  by?: 'WebGPU' | 'WebGL';
  /** about how much of the graphics card's memory it takes */
  mb?: number;
  private ride: number | null = null;
  private frames!: Tally;
  private js!: Tally;
  private gpu!: Tally;

  constructor() {
    this.reset(null);
  }

  /** One frame of a ride, and how long since the one before it. A new ride starts the count again. While `paused`, it only counts for how it is now: fewer are drawn then, on purpose. */
  add(ride: number, ms: number, paused = false) {
    if (ride !== this.ride) this.reset(ride);
    if (ms > 0) this.frames.add(ms, !paused);
  }

  /** How long our code took over one. */
  tookJs(ride: number, ms: number, paused = false) {
    if (ride === this.ride) this.js.add(ms, !paused);
  }
  /** How long the graphics card took over one. */
  tookGpu(ride: number, ms: number, paused = false) {
    if (ride === this.ride) this.gpu.add(ms, !paused);
  }

  /** The frame rates of a ride so far, or null if none of it has been drawn. */
  rates(ride: number): FrameRates | null {
    const { frames } = this;
    if (ride !== this.ride || frames.now === null) return null;
    const now = 1000 / frames.now;
    return frames.n ? { now, average: 1000 / frames.average, low: 1000 / frames.slow } : { now, average: null, low: null };
  }

  /** What its frames took so far. */
  work(ride: number): Work {
    const { js, gpu } = this;
    if (ride !== this.ride) return { js: null, gpu: null };
    return {
      js: js.now !== null && js.n ? { now: js.now, average: js.average, slow: js.slow } : null,
      gpu: gpu.now !== null && gpu.n ? { now: gpu.now, average: gpu.average } : null,
    };
  }

  private reset(ride: number | null) {
    this.ride = ride;
    this.frames = new Tally({ ms: RECENT_MS });
    this.js = new Tally({ n: 30 });
    this.gpu = new Tally({ n: 4 });
  }
}

/**
 * Times what the graphics card takes over a frame. It's handed the next one while it's still busy with the last, so from
 * handing one over to when it's done is mostly waiting: two in a row are timed, and the second counts from when the first was done.
 */
export class GpuClock {
  private before?: Promise<number>;
  private busy = false;
  private at = -Infinity;

  /** After each frame: `drawn` resolves once it's done, if the browser can say. Every so often (ms), `took` is told how long one took. */
  frame(drawn: () => Promise<unknown> | undefined, took: (ms: number) => void, every: number, clock = () => performance.now()) {
    const { before } = this;
    if (!before && (this.busy || clock() - this.at < every)) return;
    const handed = clock();
    const done = drawn()?.then(clock);
    if (!done) return;
    if (!before) {
      [this.before, this.busy, this.at] = [done, true, handed];
      return;
    }
    this.before = undefined;
    void Promise.all([before, done])
      .then(([a, b]) => took(b - Math.max(a, handed)))
      // the graphics card was lost
      .catch(() => {})
      .finally(() => (this.busy = false));
  }
}

/** The ride being drawn, or the last one. Kept whether or not it's showing, so turning it on part-way has the whole ride. */
export const frameLog = new FrameLog();
