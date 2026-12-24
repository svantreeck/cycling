/**
 * What's coming, which roadPaint.ts paints on the road.
 *
 * - Always: the gradient ahead, coloured from blue (downhill) to red (steep).
 * - In a workout: the steps ahead, laid out along the road at your current speed.
 */
import { stepColor, type Step } from '../game/challenges';
import { routeAt, type Route } from '../game/routes';

/** a stretch of the road, by distance along it (m) */
export interface Stretch {
  fromM: number;
  toM: number;
  color: string;
}

export interface GradeSeg extends Stretch {
  /** the gradient, in % */
  grade: number;
}

export interface GuideSeg extends Stretch {
  /** what to ride at, as a fraction of FTP; null when it's up to you */
  frac: number | null;
  /** the workout step it shows, so its end can be eased from one update to the next */
  step?: number;
}

/** How far ahead the gradient (m) and a workout's steps (seconds of riding) are laid out. */
export const AHEAD_M = 420;
export const AHEAD_SEC = 150;
/** the gradient is shown in steps this long, fixed to the road so they don't shift as you ride */
const GRADE_STEP_M = 40;
/** below this speed, lay workout steps out as if riding at it, so a slow start still shows what's coming */
const MIN_LAYOUT_MS = 5;

/** flat, near enough: up or down by less than this (%) */
const FLAT = 2;
export const isFlat = (g: number) => g >= -FLAT && g < FLAT;

/** The same steps up as down either side of flat, but for the steepest climbs. */
export function gradeColor(g: number) {
  if (g < -8) return '#2a62c9';
  if (g < -5) return '#2f93e0';
  if (g < -FLAT) return '#4fc3f7';
  if (g < FLAT) return '#9ccc65';
  if (g < 5) return '#ffd54f';
  if (g < 8) return '#ff9800';
  return '#e53935';
}

/** A workout step's target as a fraction of FTP, including the rider's adjustment; sprints are all-out. */
export function stepFrac(s: Step, ftp: number, offsetW = 0): number {
  if (s.kind === 'effort' && s.targetPctFtp == null) return 1.5;
  return Math.max(0.05, ((s.targetPctFtp ?? 60) / 100) * ftp + (s.mode === 'erg' ? offsetW : 0)) / ftp;
}

/** A step's colour at the target the rider is actually riding (harder/easier can move it into another zone). */
export function stepGuideColor(s: Step, ftp: number, offsetW = 0): string {
  if (s.mode !== 'erg' || !offsetW || s.targetPctFtp == null) return stepColor(s);
  return stepColor({ ...s, targetPctFtp: stepFrac(s, ftp, offsetW) * 100 });
}

export interface WorkoutPos {
  steps: Step[];
  stepIndex: number;
  stepElapsedSec: number;
  offsetW: number;
}

/** The gradient ahead of a rider at `d` metres. */
export function gradeAhead(route: Route, d: number): GradeSeg[] {
  const out: GradeSeg[] = [];
  for (let m = Math.floor(d / GRADE_STEP_M) * GRADE_STEP_M; m < d + AHEAD_M; m += GRADE_STEP_M) {
    const { grade } = routeAt(route, m + GRADE_STEP_M / 2);
    out.push({ fromM: m, toM: m + GRADE_STEP_M, color: gradeColor(grade), grade });
  }
  return out;
}

/**
 * The targets ahead of a rider at `d` metres going `v` m/s. In a workout, `d` and the step clock should come from the
 * same moment (the last trainer sample), and `v` should be steady (smoothed), or the step changes wobble about.
 */
export function guideAhead(opts: { d: number; v: number; ftp: number; workout: WorkoutPos }): GuideSeg[] {
  const { d, v, ftp, workout } = opts;
  const out: GuideSeg[] = [];
  const speed = Math.max(MIN_LAYOUT_MS, v);
  let from = d;
  let t = 0;
  for (let i = workout.stepIndex; i < workout.steps.length && t < AHEAD_SEC; i++) {
    const st = workout.steps[i];
    const left = Math.max(0, st.durationSec - (i === workout.stepIndex ? workout.stepElapsedSec : 0));
    const len = Math.min(left, AHEAD_SEC - t) * speed;
    out.push({ fromM: from, toM: from + len, color: stepGuideColor(st, ftp, workout.offsetW), frac: st.kind !== 'effort' && st.targetPctFtp == null ? null : stepFrac(st, ftp, workout.offsetW), step: i });
    from += len;
    t += left;
  }
  return out.filter((s) => s.toM > s.fromM);
}

/** how quickly a step change's position settles onto a new estimate (s) */
const EASE_SEC = 1.5;
/** a jump this big (a skip, or a jump on the workout map) moves the paint at once */
const SNAP_M = 150;
/** the drawn rider trails the last trainer sample by a little: a step that has just ended is shown until they reach its end, if that's no further than this (m) */
const TRAIL_M = 25;

/**
 * Eases where each workout step change sits on the road, so the paint glides to a new estimate (speed changes, the
 * step clock ticking) instead of jumping. Give it the raw steps every frame. The paint always starts at the rider as
 * drawn: the raw steps start at the last trainer sample, which moves on only a few times a second.
 */
export class GuideEaser {
  private ends = new Map<number, number>();
  /** the step the rider is in, as last drawn */
  private now: GuideSeg | null = null;

  ease(segs: GuideSeg[], dtSec: number, riderD: number): GuideSeg[] {
    if (!segs.length || segs[0].step == null) {
      this.ends.clear();
      this.now = null;
      return segs;
    }
    const k = 1 - Math.exp(-Math.max(0, dtSec) / EASE_SEC);
    const next = new Map<number, number>();
    const out: GuideSeg[] = [];
    let from = riderD;
    const was = this.now;
    if (was && was.step === segs[0].step - 1 && was.toM > riderD && was.toM - riderD < TRAIL_M) {
      out.push({ ...was, fromM: riderD });
      next.set(was.step, was.toM);
      from = was.toM;
    }
    segs.forEach((s, i) => {
      const prev = this.ends.get(s.step!);
      let to = prev == null || Math.abs(s.toM - prev) > SNAP_M ? s.toM : prev + (s.toM - prev) * k;
      // the step you're in never ends behind you, and the steps never overlap
      to = Math.max(to, from, i === 0 ? riderD + 1 : -Infinity);
      next.set(s.step!, to);
      out.push({ ...s, fromM: from, toM: to });
      from = to;
    });
    this.ends = next;
    this.now = out[0];
    return out;
  }
}
