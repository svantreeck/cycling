import { pedalingAt } from '../ble/trainer';
import { isTest, type Challenge, type Step } from './challenges';
import { backTo, leaveAt, listOf, nearlyDone, onceMore, skipTo, stepName, type Change, type RunStep } from './stepList';

/** One reading from the trainer. */
export interface Reading {
  /** ms timestamp */
  t: number;
  power: number;
  cadence: number;
  /** the trainer doesn't measure cadence */
  noCadence?: true;
}

export type TrainerCommand = { type: 'erg'; watts: number } | { type: 'free' };

export type RunStatus = 'running' | 'cooldown' | 'done';

export interface RunResult {
  passed: boolean;
  aborted: boolean;
  reason: string;
  /** ramp test outputs */
  bestMinutePower?: number;
  newFtp?: number;
  rampStepsCompleted?: number;
}

export interface RunSnapshot {
  challengeId: string;
  status: RunStatus;
  /** where it is in the run's own list of steps */
  stepIndex: number;
  step: RunStep;
  stepElapsedSec: number;
  stepRemainingSec: number;
  totalElapsedSec: number;
  targetWatts: number | null;
  /** ramp test only: seconds cadence has been below the crack threshold, and the best minute so far (W; 0 until there's been one) */
  crackSec: number;
  bestMinute: number;
  /** workouts only: the clock is stopped (rider stopped pedaling, or paused it) */
  paused: boolean;
  /** workouts only: the rider paused it from a controller or the screen */
  manualPause: boolean;
  /** workouts only: the rider's watt adjustment to every ERG target (shifting, harder/easier) */
  offsetW: number;
  /** workouts only: set for a short while after going to another step, with the name of the one that undoing it goes back to */
  undo: { to: string } | null;
  result: RunResult | null;
}

/** Below this cadence in a ramp step for CRACK_SEC, the rider has "cracked": the test is over. */
export const CRACK_CADENCE = 50;
export const CRACK_SEC = 5;
/** The ramp test sets your FTP to this share of your best average over this long. */
const FTP_SHARE = 0.75;
const FTP_WINDOW_SEC = 60;
export const ftpFrom = (bestMinute: number) => Math.round(bestMinute * FTP_SHARE);
/** Workouts pause their clock below this cadence (rider stopped for a drink, etc.). */
export const PAUSE_CADENCE = 20;
/** Ignore gaps longer than this (e.g. Bluetooth hiccup) when integrating time. */
const MAX_DT_MS = 5000;
/** Going to another step can be undone for this many seconds of riding (paused time doesn't count). */
export const UNDO_WINDOW_SEC = 20;

/** Where the rider was before that, so undo can put them back exactly. */
interface UndoPoint {
  steps: RunStep[];
  stepIndex: number;
  stepElapsedMs: number;
  status: RunStatus;
  result: RunResult | null;
  /** totalElapsedMs when they went */
  atMs: number;
}

/** What a step asks for at an FTP and the rider's adjustment (W), or null where it's up to them. */
export const stepWatts = (s: Step, ftp: number, offsetW = 0): number | null => (s.targetPctFtp == null ? null : Math.max(0, Math.round((s.targetPctFtp / 100) * ftp + offsetW)));

interface Pt {
  t: number;
  power: number;
  dt: number;
}

/** Ramp steps a test needs before it can set an FTP. */
export const RAMP_MIN_STEPS = 3;

/**
 * Runs a workout or the ramp test against a stream of trainer samples.
 * Contains no React or Bluetooth code: feed it samples, and it returns trainer commands.
 */
export class ChallengeRun {
  /** set by the store: the workout id earning today's bonus when this run started */
  bonusId: string | undefined;
  readonly challenge: Challenge;
  readonly ftp: number;

  /** the workout's steps, with what the rider has changed about them. Another list after each change (stepList.ts) */
  steps: RunStep[];
  private stepIndex = 0;
  private stepElapsedMs = 0;
  private totalElapsedMs = 0;
  private lastT: number | null = null;
  private lowCadenceMs = 0;
  private status: RunStatus = 'running';
  private result: RunResult | null = null;
  private pts: Pt[] = [];
  private bestMinute = 0;
  private rampStepsCompleted = 0;
  private needCommand = true;
  private paused = false;
  private manualPause = false;
  /** rider's watt adjustment to ERG targets (shifting and harder/easier both move it, like free-ride ERG) */
  private offsetW = 0;
  private undoPoint: UndoPoint | null = null;

  constructor(challenge: Challenge, ftp: number) {
    this.challenge = challenge;
    this.ftp = ftp;
    this.steps = listOf(challenge.steps);
  }

  get done() {
    return this.status === 'done';
  }

  get currentStep(): RunStep {
    return this.steps[Math.min(this.stepIndex, this.steps.length - 1)];
  }

  /** Commands to apply right now (e.g. at start or after reconnect). */
  currentCommand(): TrainerCommand {
    const s = this.currentStep;
    if (this.status === 'done') return { type: 'free' };
    if (this.manualPause) return { type: 'free' };
    const watts = s.mode === 'erg' ? stepWatts(s, this.ftp, this.offsetW) : null;
    return watts == null ? { type: 'free' } : { type: 'erg', watts };
  }

  // ---- rider controls (workouts only; the ramp test stays fixed) --------------------------

  get adjustable() {
    return !isTest(this.challenge) && this.status !== 'done';
  }

  /** Harder/easier or shifting in ERG: move every target by the same watts (−100…+100 W). */
  nudgeWatts(deltaW: number): TrainerCommand[] {
    if (!this.adjustable) return [];
    this.offsetW = Math.max(-100, Math.min(100, this.offsetW + deltaW));
    return this.ergRefresh();
  }

  /** The last stop there is to pick: the last step or, once all that's asked for is done, the end of the workout after it. */
  get lastPick() {
    return this.steps.length - (this.status === 'cooldown' ? 0 : 1);
  }

  /** What picking the step at `index` would do, or null where there's nothing to pick. */
  changeAt(index: number): Change | null {
    if (!this.adjustable || !(index >= 0 && index <= this.lastPick)) return null;
    if (index === this.steps.length) return 'finish';
    if (index >= this.stepIndex) return index === this.stepIndex ? 'over' : 'skip';
    return this.steps[index].skipped ? 'back' : 'again';
  }

  /** Do that: skip ahead, start over, go back, ride one once more, or finish. All but the last can be undone for a while. */
  goTo(index: number): TrainerCommand[] {
    const change = this.changeAt(index);
    if (!change) return [];
    this.saveUndo();
    // someone who has paused picks a step to carry on with it
    this.manualPause = this.paused = false;
    const at = this.stepIndex;
    // one that's all but over has been ridden: it isn't hollow, and there's no coming back to it
    const next = nearlyDone(this.currentStep, this.stepLeftSec) ? at + 1 : at;
    switch (change) {
      case 'finish':
        return this.passTo(index);
      case 'skip':
        this.steps = skipTo(this.steps, next, index);
        return this.passTo(index);
      case 'again':
        this.steps = onceMore(next > at ? this.steps : leaveAt(this.steps, at, this.stepElapsedMs), index, next);
        return this.passTo(next);
      case 'back':
        this.steps = backTo(this.steps, index);
    }
    if (this.steps.slice(index).some(isScored)) {
      this.result = null;
      this.status = 'running';
    }
    // from the top, also when it was left half way before
    this.stepIndex = index;
    this.stepElapsedMs = this.lowCadenceMs = 0;
    return [this.currentCommand()];
  }

  /** On to the next step, or after the last one out of the workout. */
  skip(): TrainerCommand[] {
    if (!this.adjustable) return [];
    return this.stepIndex + 1 < this.steps.length ? this.goTo(this.stepIndex + 1) : this.passTo(this.steps.length);
  }

  /** True while the last change can still be undone. */
  get canUndo() {
    return this.undoPoint != null && this.status !== 'done' && this.totalElapsedMs - this.undoPoint.atMs < UNDO_WINDOW_SEC * 1000;
  }

  /** Put the rider back exactly where they were before the last change. */
  undo(): TrainerCommand[] {
    if (!this.adjustable || !this.canUndo) return [];
    const u = this.undoPoint!;
    this.undoPoint = null;
    this.steps = u.steps;
    this.stepIndex = u.stepIndex;
    this.stepElapsedMs = u.stepElapsedMs;
    this.status = u.status;
    this.result = u.result;
    this.lowCadenceMs = 0;
    return [this.currentCommand()];
  }

  private saveUndo() {
    // Undoing a chain of quick skips goes all the way back to where the first one started.
    if (this.canUndo) {
      this.undoPoint!.atMs = this.totalElapsedMs;
      return;
    }
    this.undoPoint = { steps: this.steps, stepIndex: this.stepIndex, stepElapsedMs: this.stepElapsedMs, status: this.status, result: this.result, atMs: this.totalElapsedMs };
  }

  private get stepLeftSec() {
    return Math.max(0, this.currentStep.durationSec - this.stepElapsedMs / 1000);
  }

  /** Into the step at `index`, `carryMs` after it began. One that was left for another goes on from there. */
  private enter(index: number, carryMs = 0): TrainerCommand[] {
    this.stepIndex = index;
    this.stepElapsedMs = carryMs + (this.steps[index].hadMs ?? 0);
    this.lowCadenceMs = 0;
    return [this.currentCommand()];
  }

  /** Past every step up to the one at `index`, all of them over with, and into that one. After the last, the workout is done. */
  private passTo(index: number): TrainerCommand[] {
    for (; this.stepIndex < Math.min(index, this.steps.length); this.stepIndex++) this.onStepFinished(this.currentStep);
    if (index < this.steps.length) return this.enter(index);
    this.stepIndex = this.steps.length - 1;
    this.finishNaturally();
    return [{ type: 'free' }];
  }

  /** Pause/resume the workout clock. While paused the trainer is released so the rider can soft-pedal. */
  setPaused(on: boolean): TrainerCommand[] {
    if (!this.adjustable || this.manualPause === on) return [];
    this.manualPause = on;
    this.paused = on;
    return [this.currentCommand()];
  }

  /** True while the current step is under ERG control (so shifting should nudge watts, not change gear). */
  get ergActive() {
    const s = this.currentStep;
    return this.status !== 'done' && !this.manualPause && s.mode === 'erg' && s.targetPctFtp != null;
  }

  private ergRefresh(): TrainerCommand[] {
    return this.ergActive ? [this.currentCommand()] : [];
  }

  /** Call after a reconnect: forget the sample clock (so the gap isn't counted) and re-send the target. */
  resume(): TrainerCommand[] {
    this.lastT = null;
    this.lowCadenceMs = 0;
    this.needCommand = false;
    return [this.currentCommand()];
  }

  start(): TrainerCommand[] {
    this.needCommand = false;
    return [this.currentCommand()];
  }

  update(sample: Reading): TrainerCommand[] {
    if (this.status === 'done') return [];
    const cmds: TrainerCommand[] = [];
    if (this.needCommand) {
      this.needCommand = false;
      cmds.push(this.currentCommand());
    }
    if (this.lastT == null) {
      this.lastT = sample.t;
      return cmds;
    }
    const dt = Math.min(Math.max(0, sample.t - this.lastT), MAX_DT_MS);
    this.lastT = sample.t;
    if (dt === 0) return cmds;

    // Workouts can't be failed: stopping pedaling (or pausing) just stops the clock.
    this.paused = !isTest(this.challenge) && (this.manualPause || !pedalingAt(sample, PAUSE_CADENCE));
    if (this.paused) return cmds;

    const step = this.currentStep;
    this.stepElapsedMs += dt;
    this.totalElapsedMs += dt;

    if (this.status === 'running') {
      if (isTest(this.challenge) && step.kind === 'work') this.trackRamp(sample, dt);
      if (this.isDone()) return [...cmds, { type: 'free' }];
    }
    if (this.needCommand) {
      this.needCommand = false;
      cmds.push(this.currentCommand());
    }

    // Advance through steps (possibly several if dt was large).
    while (!this.done && this.stepElapsedMs >= this.currentStep.durationSec * 1000) {
      const finished = this.currentStep;
      const carryMs = this.stepElapsedMs - finished.durationSec * 1000;
      this.onStepFinished(finished);
      if (this.isDone()) return [...cmds, { type: 'free' }];
      if (this.stepIndex + 1 >= this.steps.length) {
        this.finishNaturally();
        return [...cmds, { type: 'free' }];
      }
      cmds.push(...this.enter(this.stepIndex + 1, carryMs));
    }
    return cmds;
  }

  /** User pressed Finish/Abort. During cooldown this keeps the already-decided result. */
  abort(): TrainerCommand[] {
    if (this.status === 'done') return [];
    if (this.result) {
      this.status = 'done';
    } else if (isTest(this.challenge)) {
      // "I'm done" during a ramp test: score it and roll into the cooldown.
      this.endRamp('You stopped the test.', true);
      this.needCommand = false;
      return [this.currentCommand()];
    } else {
      this.result = { passed: false, aborted: true, reason: 'Workout ended early.' };
      this.status = 'done';
    }
    return [{ type: 'free' }];
  }

  /** The ride is over: stop altogether. A ramp test is scored first, without its cooldown. */
  end(): TrainerCommand[] {
    this.abort();
    return this.done ? [{ type: 'free' }] : this.abort();
  }

  snapshot(): RunSnapshot {
    const step = this.currentStep;
    const target = step.mode === 'erg' && !this.manualPause ? stepWatts(step, this.ftp, this.offsetW) : null;
    return {
      challengeId: this.challenge.id,
      status: this.status,
      stepIndex: this.stepIndex,
      step,
      stepElapsedSec: this.stepElapsedMs / 1000,
      stepRemainingSec: this.stepLeftSec,
      totalElapsedSec: this.totalElapsedMs / 1000,
      targetWatts: target,
      crackSec: this.lowCadenceMs / 1000,
      bestMinute: Math.round(this.bestMinute),
      paused: this.paused,
      manualPause: this.manualPause,
      offsetW: this.offsetW,
      undo: this.canUndo ? { to: stepName(this.undoPoint!.steps[this.undoPoint!.stepIndex]) } : null,
      result: this.result,
    };
  }

  // ---- internals ----------------------------------------------------------

  private isDone() {
    return this.status === 'done';
  }

  /** During the ramp: has the rider cracked, and what's their best minute so far? */
  private trackRamp(sample: Reading, dt: number) {
    // without a cadence, the power falling well short of the target says the same
    const target = stepWatts(this.currentStep, this.ftp) ?? 0;
    this.lowCadenceMs = pedalingAt(sample, CRACK_CADENCE, target / 2) ? 0 : this.lowCadenceMs + dt;
    if (this.lowCadenceMs >= CRACK_SEC * 1000) return this.endRamp('You cracked. Nice work.', true);
    this.pts.push({ t: sample.t, power: sample.power, dt });
    const avg = this.rollingAvg(FTP_WINDOW_SEC);
    if (avg != null && avg > this.bestMinute) this.bestMinute = avg;
  }

  private onStepFinished(step: RunStep) {
    if (isTest(this.challenge) && step.kind === 'work') this.rampStepsCompleted += 1;

    const remainingScored = this.steps.slice(this.stepIndex + 1).some(isScored);
    if (this.result || remainingScored) return;

    // That was the last scored step.
    if (isTest(this.challenge)) return this.endRamp('You finished every ramp step.', false);
    this.result = { passed: true, aborted: false, reason: 'Workout complete. Nice training!' };
    this.status = 'cooldown';
  }

  /** @param skip jump straight to the cooldown (mid-step crack/stop) vs. letting the step loop advance naturally */
  private endRamp(reason: string, skip: boolean) {
    const best = this.bestMinute;
    const newFtp = best > 0 ? ftpFrom(best) : undefined;
    const passed = this.rampStepsCompleted >= RAMP_MIN_STEPS && newFtp != null;
    this.result = {
      passed,
      aborted: false,
      // Only a test that counts changes the FTP, so only then name a new one.
      reason: passed
        ? `${reason} Best minute: ${Math.round(best)} W, so your new FTP is ${newFtp} W.`
        : `${reason} That was too early to set an FTP (ride at least ${RAMP_MIN_STEPS} ramp steps), so yours stays at ${this.ftp} W.`,
      bestMinutePower: best > 0 ? Math.round(best) : undefined,
      newFtp,
      rampStepsCompleted: this.rampStepsCompleted,
    };
    this.status = 'cooldown';
    if (skip) this.skipToCooldown();
  }

  private skipToCooldown() {
    const idx = this.steps.findIndex((s, i) => i > this.stepIndex && s.kind === 'cooldown');
    if (idx === -1) {
      this.status = 'done';
      return;
    }
    this.stepIndex = idx;
    this.stepElapsedMs = 0;
    this.needCommand = true;
  }

  private finishNaturally() {
    if (!this.result) this.result = { passed: true, aborted: false, reason: 'Done.' };
    this.status = 'done';
  }

  private rollingAvg(windowSec: number): number | null {
    const windowMs = windowSec * 1000;
    let covered = 0;
    let sum = 0;
    for (let i = this.pts.length - 1; i >= 0 && covered < windowMs; i--) {
      const p = this.pts[i];
      const use = Math.min(p.dt, windowMs - covered);
      sum += p.power * use;
      covered += use;
    }
    // trim old points
    while (this.pts.length > 2000) this.pts.shift();
    if (covered < windowMs - 1) return null;
    return sum / covered;
  }
}

/** Steps that count toward the result (warm-ups and cool-downs don't, nor does what the rider has put in). */
const isScored = (s: RunStep) => !s.extra && (s.kind === 'work' || s.kind === 'rest' || s.kind === 'effort');
