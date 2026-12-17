/**
 * What the glowing walls beside the road show.
 *
 * - In a workout: the steps ahead, laid out along the road at your current speed, each as tall as its target.
 * - Free ride in ERG: the wattage the trainer is holding.
 * - Free ride in Sim: the gradient ahead, coloured from blue (downhill) to red (steep).
 *
 * Behind you, a trail records the wall you rode past and your own power, so you can see how you did.
 */
import type { Step } from '../game/challenges';
import { routeAt, type Route } from '../game/routes';
import { zoneFor } from '../game/zones';
import { stepColor } from '../components/WorkoutProfile';

export interface WallSeg {
  fromM: number;
  toM: number;
  color: string;
  /** height as a fraction of FTP */
  frac: number;
}

/** One sample of what was ridden, every couple of metres. */
export interface TrailPt {
  d: number;
  /** your power as a fraction of FTP */
  frac: number;
  color: string;
  /** the wall you rode past */
  wallFrac: number;
  wallColor: string;
}

/** How far ahead the walls reach, in seconds of riding (workouts) or metres (free ride). */
export const AHEAD_SEC = 150;
export const FREE_AHEAD_M = 900;
/** walls are rebuilt only when they move by this much, so the geometry isn't remade every frame */
const QUANT_M = 4;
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

export interface WorkoutPos {
  steps: Step[];
  stepIndex: number;
  stepElapsedSec: number;
  offsetW: number;
}

const q = (m: number) => Math.round(m / QUANT_M) * QUANT_M;

/** The walls ahead of a rider at `d` metres going `v` m/s. */
export function wallsAhead(opts: { route: Route; d: number; v: number; ftp: number; workout?: WorkoutPos | null; ergWatts?: number | null }): WallSeg[] {
  const { route, d, v, ftp, workout, ergWatts } = opts;
  if (workout) {
    const out: WallSeg[] = [];
    const speed = Math.max(MIN_LAYOUT_MS, v);
    let from = d;
    let t = 0;
    for (let i = workout.stepIndex; i < workout.steps.length && t < AHEAD_SEC; i++) {
      const st = workout.steps[i];
      const left = Math.max(0, st.durationSec - (i === workout.stepIndex ? workout.stepElapsedSec : 0));
      const len = Math.min(left, AHEAD_SEC - t) * speed;
      out.push({ fromM: q(from), toM: q(from + len), color: stepColor(st), frac: stepFrac(st, ftp, workout.offsetW) });
      from += len;
      t += left;
    }
    return out.filter((s) => s.toM > s.fromM);
  }
  if (ergWatts != null) {
    return [{ fromM: q(d), toM: q(d) + FREE_AHEAD_M, color: zoneFor(ergWatts, ftp).color, frac: ergWatts / ftp }];
  }
  const out: WallSeg[] = [];
  const start = q(d);
  const end = start + FREE_AHEAD_M;
  for (let m = start; m < end; m += 40) {
    const g = routeAt(route, m + 20).grade;
    out.push({ fromM: m, toM: Math.min(end, m + 40), color: gradeColor(g), frac: Math.max(0.08, g / 10) });
  }
  return out;
}

/** The wall at the rider's position right now (for the trail). */
export function wallAt(segs: WallSeg[], d: number): WallSeg | undefined {
  return segs.find((s) => s.fromM <= d + QUANT_M && s.toM > d) ?? segs[0];
}
