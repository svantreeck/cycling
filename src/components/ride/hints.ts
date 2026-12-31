/**
 * When a press of + or B would help, it's said beside that button: the right gear for the legs, or a few watts less when a
 * step is too much. Only what the rider can do something about, only when it has gone on for a moment, and not again and
 * again: someone who leaves it alone knows what they're doing.
 */

export interface Riding {
  /** null with a trainer that can't tell */
  rpm: number | null;
  watts: number;
  ftp: number;
  /** there's a Click and shifting is felt, and this is the gear: then it can be too big or too small */
  gear: number | null;
  most: number;
  /** the trainer holds these watts, since so many seconds; and in a workout they go for every step */
  target: number | null;
  since: number;
  everyStep: boolean;
}

export interface Hint {
  press: 'up' | 'down';
  say: string;
  why: string;
}
type Need = 'bigger' | 'smaller' | 'less';

/** heavy going and spinning out, and where the legs are fine again (rpm) */
const HEAVY = { from: 72, till: 76 };
const FAST = { from: 103, till: 99 };
/** hardly turning isn't riding (rpm), and nor is soft-pedaling, below this share of FTP */
const TURNING_RPM = 35;
const WORKING = 0.45;
/** held watts are too much when the legs all but stall (rpm), or don't make this share of them */
const STALLS = { from: 60, till: 66 };
const MAKES = { from: 0.88, till: 0.95 };
/** a new step takes this long to settle into (s) */
const SETTLES_SEC = 12;

/** What would help now, if anything; one that's been said (`was`) goes on until it's clearly over. */
export function needOf({ rpm, watts, ftp, gear, most, target, since }: Riding, was: Need | null): Need | null {
  if (target != null) {
    if (since < SETTLES_SEC) return null;
    const end = was === 'less' ? 'till' : 'from';
    const stalls = rpm != null && rpm > 0 && rpm < STALLS[end];
    return stalls || (watts > 0 && watts < target * MAKES[end]) ? 'less' : null;
  }
  if (gear == null || rpm == null || rpm < TURNING_RPM) return null;
  if (gear > 1 && watts >= ftp * WORKING && rpm < HEAVY[was === 'smaller' ? 'till' : 'from']) return 'smaller';
  return gear < most && rpm > FAST[was === 'bigger' ? 'till' : 'from'] ? 'bigger' : null;
}

const wordsFor = (need: Need, { rpm, everyStep }: Riding, stepW: number): Hint =>
  need === 'less'
    ? { press: 'down', say: 'Too much?', why: everyStep ? `Take ${stepW} W off every step` : `Take ${stepW} W off` }
    : need === 'smaller'
      ? { press: 'down', say: 'Shift down', why: `${Math.round(rpm!)} rpm is heavy going` }
      : { press: 'up', say: 'Shift up', why: `${Math.round(rpm!)} rpm is spinning out` };

/** it has to have gone on for this long (ms), and is said for no longer than this; then there's quiet for a while */
const LASTS_MS = 3000;
const SAID_MS = 12_000;
const QUIET_MS = 120_000;

/** Says a hint at the right moment, and takes it back. */
export class Hints {
  private need: Need | null = null;
  private from = 0;
  private said = 0;
  private quiet = -Infinity;
  private hint: Hint | null = null;

  constructor(private stepW: number) {}

  /** Start afresh: something else has the rider's attention, or they've just pressed a button. */
  hush() {
    this.need = null;
    this.hint = null;
  }

  update(r: Riding, now: number): Hint | null {
    const need = needOf(r, this.hint && this.need);
    if (need !== this.need) {
      this.need = need;
      this.from = now;
      this.hint = null;
    }
    if (!need || now < this.quiet) return (this.hint = null);
    // the number in it stays as it was: it's there to be read
    if (!this.hint && now - this.from >= LASTS_MS) {
      this.hint = wordsFor(need, r, this.stepW);
      this.said = now;
    }
    if (this.hint && now - this.said > SAID_MS) {
      this.quiet = now + QUIET_MS;
      this.hint = null;
    }
    return this.hint;
  }
}
