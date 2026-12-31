/**
 * A workout's steps while it's being ridden. The rider can change what's to come: skip ahead, start the step over, go back
 * to one they skipped and on from there, or ride a finished one once more and then carry on where they were. Each change
 * makes a new list, so that undoing one is a matter of taking the old list back.
 */
import type { Step } from './challenges';

export interface RunStep extends Step {
  /** its own number, wherever it is in the list */
  id: number;
  /** passed over, so there's still something to go back to */
  skipped?: true;
  /** put in by the rider. The workout is complete without it */
  extra?: true;
  /** so much of it was ridden before it was left for another (ms) */
  hadMs?: number;
}

/** What has become of a step so far. */
export type StepState = 'todo' | 'now' | 'done' | 'skipped';

/** What picking a step does. After the last one there's another stop, which ends the cool-down. */
export type Change = 'skip' | 'over' | 'back' | 'again' | 'finish';

export const listOf = (steps: readonly Step[]): RunStep[] => steps.map((s, id) => ({ ...s, id }));

/** The step at `i` for a rider who is in the one at `at`. */
export const stateOf = (steps: readonly RunStep[], at: number, i: number): StepState => (i === at ? 'now' : i > at ? 'todo' : steps[i].skipped ? 'skipped' : 'done');

/** What there is to ride of a step that's still to come (s). */
export const restOf = ({ durationSec, hadMs = 0 }: Step & { hadMs?: number }) => Math.max(0, durationSec - hadMs / 1000);

/** What there is to ride from the step at `at`, `leftSec` before its end, to the end of the workout (s). */
export const toTheEnd = (steps: readonly RunStep[], at: number, leftSec: number) => steps.slice(at + 1).reduce((a, s) => a + restOf(s), leftSec);

/** From tempo up (% of FTP), one step after another needs an easy one between them. */
const HARD_PCT = 76;
const isHard = (s: Step) => s.kind === 'effort' || (s.targetPctFtp ?? 0) >= HARD_PCT;
const EASY: Step = { label: 'Easy', kind: 'rest', durationSec: 120, mode: 'erg', targetPctFtp: 50 };

/** Left with no more than this to go, a step counts as ridden: the last tenth, but no more than so many seconds. */
const LAST_SEC = 10;
export const nearlyDone = (s: Step, leftSec: number) => leftSec <= Math.min(LAST_SEC, s.durationSec / 10);

/** as if it had never been ridden or skipped */
const fresh = ({ skipped: _, hadMs: __, ...s }: RunStep): RunStep => s;

/** Ahead to `to`, over everything from `from` on. */
export const skipTo = (steps: RunStep[], from: number, to: number) => steps.map((s, i): RunStep => (i >= from && i < to ? { ...s, skipped: true } : s));

/** Back to `to`, and on from there. What was put in since then has been ridden, and nobody asks for it again. */
export const backTo = (steps: RunStep[], to: number) => [...steps.slice(0, to), ...steps.slice(to).filter((s, i) => i === 0 || !s.extra).map(fresh)];

/**
 * The step at `pick` once more, next at `at`, before the one that's there. If one hard step would come right after another,
 * the easy one that follows it in the workout comes along; where the workout itself rides on hard, so does this.
 */
export function onceMore(steps: RunStep[], pick: number, at: number): RunStep[] {
  const again = steps[pick];
  const add: Step[] = [again];
  const after = steps.slice(pick + 1).find((s) => !s.extra);
  if (isHard(again) && steps[at] && isHard(steps[at]) && after && !isHard(after)) add.push(after.kind === 'rest' ? after : EASY);
  const id = Math.max(...steps.map((s) => s.id)) + 1;
  return [...steps.slice(0, at), ...add.map((s, i): RunStep => ({ ...fresh({ ...s, id: id + i }), extra: true })), ...steps.slice(at)];
}

/** The step at `at` is left for another, `hadMs` into it. It's taken up again there; an easy one starts over, as the rest after the other. */
export const leaveAt = (steps: RunStep[], at: number, hadMs: number) => steps.map((s, i): RunStep => (i !== at ? s : isHard(s) ? { ...fresh(s), hadMs } : fresh(s)));

/** What to call a step in a sentence: "threshold 2", "the easy step". */
export function stepName({ kind, label }: Step): string {
  if (kind === 'rest' || label === EASY.label) return 'the easy step';
  if (kind === 'cooldown') return 'the cool-down';
  if (kind === 'warmup') return label === 'Opener' ? 'the opener' : 'the warm-up';
  const name = label
    .split(':')[0]
    .replace(/ · (?=\d+\/)/, ', number ')
    .replace(' · ', ', ')
    .replace(/(\d+)\/\d+/g, '$1');
  // but not VO₂max
  return name.replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase());
}

/** The same on its own: "Threshold 2", "Easy step". */
export const stepTitle = (s: Step) => stepName(s).replace(/^the /, '').replace(/^./, (c) => c.toUpperCase());
