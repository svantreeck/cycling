/**
 * The line along both sides of the road that shows what's coming.
 *
 * - In a workout: the steps ahead, laid out along the road at your current speed, each as high as its target.
 * - Free ride in ERG: the wattage the trainer is holding.
 * - Free ride in Sim: the gradient ahead, coloured from blue (downhill) to red (steep).
 *
 * Behind you, another line trails off: the power you rode at.
 */
import { stepColor, type Step } from '../game/challenges';
import { routeAt, type Route } from '../game/routes';
import { zoneFor } from '../game/zones';

export interface GuideSeg {
  fromM: number;
  toM: number;
  color: string;
  /** height as a fraction of FTP */
  frac: number;
  /** the workout step it shows, so its end can be eased from one update to the next */
  step?: number;
}

/**
 * How high the line (or your power orb) is above the road, in metres, for a fraction of FTP. Measured against the rider on the
 * road bike: 50% FTP (recovery, grey) at the ankle, ~83% (tempo, green) at the hip, threshold at the chest and only
 * the hardest efforts up past the head. Low enough that the scenery beside the road stays in view over them.
 */
export const ANKLE_M = 0.3;
export const HIP_M = 0.93;
const PER_FTP_M = (HIP_M - ANKLE_M) / 0.33;
export const guideHeight = (frac: number) => Math.max(0.15, ANKLE_M + (frac - 0.5) * PER_FTP_M);

/** One sample of what was ridden, every couple of metres. */
export interface TrailPt {
  d: number;
  /** your power as a fraction of FTP */
  frac: number;
  color: string;
}

/** How far ahead the line reaches, in seconds of riding (workouts) or metres (free ride). */
export const AHEAD_SEC = 150;
export const FREE_AHEAD_M = 900;
/** Sim: the gradient is shown in steps this long, fixed to the road so they don't shift as you ride */
const GRADE_STEP_M = 40;
/** below this speed, lay workout steps out as if riding at it, so a slow start still shows what's coming */
const MIN_LAYOUT_MS = 5;

export function gradeColor(g: number) {
  if (g < -2) return '#4fc3f7';
  if (g < 2) return '#9ccc65';
  if (g < 5) return '#ffd54f';
  if (g < 8) return '#ff9800';
  return '#e53935';
}

/** A workout step's target as a fraction of FTP, including the rider's adjustment; sprints show tall. */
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

/**
 * The line ahead of a rider at `d` metres going `v` m/s. In a workout, `d` and the step clock should come from the
 * same moment (the last trainer sample), and `v` should be steady (smoothed), or the step changes wobble about.
 */
export function guideAhead(opts: { route: Route; d: number; v: number; ftp: number; workout?: WorkoutPos | null; ergWatts?: number | null }): GuideSeg[] {
  const { route, d, v, ftp, workout, ergWatts } = opts;
  if (workout) {
    const out: GuideSeg[] = [];
    const speed = Math.max(MIN_LAYOUT_MS, v);
    let from = d;
    let t = 0;
    for (let i = workout.stepIndex; i < workout.steps.length && t < AHEAD_SEC; i++) {
      const st = workout.steps[i];
      const left = Math.max(0, st.durationSec - (i === workout.stepIndex ? workout.stepElapsedSec : 0));
      const len = Math.min(left, AHEAD_SEC - t) * speed;
      out.push({ fromM: from, toM: from + len, color: stepGuideColor(st, ftp, workout.offsetW), frac: stepFrac(st, ftp, workout.offsetW), step: i });
      from += len;
      t += left;
    }
    return out.filter((s) => s.toM > s.fromM);
  }
  if (ergWatts != null) {
    return [{ fromM: d, toM: d + FREE_AHEAD_M, color: zoneFor(ergWatts, ftp).color, frac: ergWatts / ftp }];
  }
  const out: GuideSeg[] = [];
  const start = Math.floor(d / GRADE_STEP_M) * GRADE_STEP_M;
  const end = start + FREE_AHEAD_M;
  for (let m = start; m < end; m += GRADE_STEP_M) {
    const g = routeAt(route, m + GRADE_STEP_M / 2).grade;
    out.push({ fromM: m, toM: Math.min(end, m + GRADE_STEP_M), color: gradeColor(g), frac: Math.max(0.08, g / 10) });
  }
  return out;
}

/** how quickly a step change's position settles onto a new estimate (s) */
const EASE_SEC = 1.5;
/** a jump this big (a skip, or a jump on the workout map) moves the line at once */
const SNAP_M = 150;

/**
 * Eases where each workout step change sits on the road, so the line glides to a new estimate (speed changes, the
 * step clock ticking) instead of jumping. Give it the raw steps every frame.
 */
export class GuideEaser {
  private ends = new Map<number, number>();

  ease(segs: GuideSeg[], dtSec: number, riderD: number): GuideSeg[] {
    if (!segs.length || segs[0].step == null) {
      this.ends.clear();
      return segs;
    }
    const k = 1 - Math.exp(-Math.max(0, dtSec) / EASE_SEC);
    const next = new Map<number, number>();
    const out: GuideSeg[] = [];
    let from = segs[0].fromM;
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
    return out;
  }
}

/** one step's height leads into the next over this distance, so the line never breaks (m) */
const JOIN_M = 5;
/** the pieces follow the road round a bend (m) */
const PIECE_M = 4;

/** A straight piece of the line, from distance d0 to d1 along the road, h0 and h1 above it. */
export interface GuidePiece {
  d0: number;
  d1: number;
  h0: number;
  h1: number;
  color: string;
}

/** The line to draw from the rider on: one unbroken run of pieces, sloping from each step to the next. */
export function guideLine(segs: GuideSeg[], riderD: number): GuidePiece[] {
  const ahead = segs.filter((s) => s.toM > riderD);
  const out: GuidePiece[] = [];
  ahead.forEach((s, i) => {
    // the first is pulled back to the rider, the rest start where the one before ended
    const [from, to] = [i ? ahead[i - 1].toM : riderD, s.toM];
    if (to - from < 0.01) return;
    const h = guideHeight(s.frac);
    const join = Math.min(JOIN_M, to - from) / 2;
    const half = (other?: GuideSeg) => (other ? (h + guideHeight(other.frac)) / 2 : h);
    const [start, end] = [half(ahead[i - 1]), half(ahead[i + 1])];
    const add = (d0: number, d1: number, h0: number, h1: number) => d1 - d0 > 0.001 && out.push({ d0, d1, h0, h1, color: s.color });
    add(from, from + join, start, h);
    for (let d = from + join; d < to - join - 0.001; d += PIECE_M) add(d, Math.min(to - join, d + PIECE_M), h, h);
    add(to - join, to, h, end);
  });
  return out;
}
