/**
 * How far off a place on the road is, for someone riding toward it: in seconds, or by the distance when they've all but
 * stopped. It counts down evenly, a number each second, and is at 1 when they get there.
 *
 * What it's worked out from isn't even: the speed is never quite the same for two readings. So it goes by the speed of the
 * last few seconds, a number that has been said stands until its second is over, and it goes back up only for someone who
 * has really slowed down.
 */
import type { SpeedUnit } from '../../units';
import { toGo } from './words';

/** slower than this (m/s) seconds say nothing, until they're clearly riding again */
const CRAWLS = { from: 2, till: 3 };
/** the speed is averaged over about this long (ms) */
const EVENS_MS = 2500;
/** the count goes back up once it's off by more than this (s) */
const BACK_SEC = 2;

/** a number, and what it is */
export interface Off {
  n: string;
  unit: string;
}

export class Nearing {
  /** the place it's about, and what was last said of it */
  private of: unknown = null;
  private sec = Infinity;
  private crawls = false;
  private mps = 0;
  private at = 0;

  /** At `now` (ms) there's `leftM` to go to the place `of`, at `mps`. */
  say(of: unknown, leftM: number, mps: number, unit: SpeedUnit, now: number): Off {
    if (of !== this.of) {
      this.of = of;
      this.crawls = false;
      this.sec = Infinity;
      this.mps = mps;
    }
    this.mps += (mps - this.mps) * (1 - Math.exp(-Math.max(0, now - this.at) / EVENS_MS));
    this.at = now;
    this.crawls = mps < (this.crawls ? CRAWLS.till : CRAWLS.from);
    if (this.crawls) {
      this.sec = Infinity;
      const [n, u] = toGo(leftM, unit).split(' ');
      return { n, unit: u };
    }
    const sec = Math.max(0, leftM / this.mps);
    const whole = Math.max(1, Math.ceil(sec));
    if (whole < this.sec || sec > this.sec + BACK_SEC) this.sec = whole;
    return { n: String(this.sec), unit: 'sec' };
  }
}

const WHOLE: Record<string, [one: string, more: string]> = { sec: ['second', 'seconds'], ft: ['foot', 'feet'], m: ['meter', 'meters'], mi: ['mile', 'miles'], km: ['kilometer', 'kilometers'] };
/** The same as it's read out: "9 seconds". */
export const readOut = ({ n, unit }: Off) => `${n} ${WHOLE[unit][n === '1' ? 0 : 1]}`;
