/** What the ride's screen says about a workout's steps: the one that's picked, and the one that comes next. */
import { stepWatts, type ChallengeRun } from '../../game/challengeEngine';
import type { Step } from '../../game/challenges';
import { restOf, stepName, stepTitle, toTheEnd, type RunStep } from '../../game/stepList';
import type { GameState } from '../../store/gameStore';
import { clock } from '../../units';

/** What A does with the step at `pick`, as its button says it. */
export function offerFor(run: ChallengeRun, pick: number): { say: string; why: string } | null {
  const step = run.steps[pick];
  const name = step ? stepName(step) : '';
  const between = pick - run.snapshot().stepIndex - 1;
  switch (run.changeAt(pick)) {
    case 'skip':
      return { say: 'Skip ahead', why: between ? `to ${name}, passing ${between} more` : `to ${name}` };
    case 'over':
      return { say: 'Start over', why: `${name} from the top` };
    case 'back':
      return { say: 'Go back', why: `to ${name}, and on from there` };
    case 'again':
      return { say: 'Once more', why: `${name}, then carry on` };
    case 'finish':
      return { say: 'Finish', why: 'without the rest of the cool-down' };
    default:
      return null;
  }
}

const wattsOf = (s: Step, ftp: number, offsetW: number) => (s.mode === 'erg' ? stepWatts(s, ftp, offsetW) : null);

/** A step by itself: "Threshold 2, 10:00 at 216 W". */
export function stepFacts(s: RunStep, ftp: number, offsetW: number): string {
  const watts = wattsOf(s, ftp, offsetW);
  return `${stepTitle(s)}, ${clock(restOf(s))} ${watts != null ? `at ${watts} W` : s.kind === 'effort' ? 'all out' : 'as you like'}`;
}

/** "4 minutes", "30 seconds", and as a clock where it's neither. */
export function howLong(sec: number): string {
  const s = Math.round(sec);
  const [n, unit] = s < 60 ? [s, 'second'] : [s / 60, 'minute'];
  return Number.isInteger(n) ? `${n} ${unit}${n === 1 ? '' : 's'}` : clock(s);
}

/** the next step is up from so long before it begins until so long after (s) */
const NEXT = { before: 5, after: 2 };

/** The step that's about to begin, and then that it has: the watts to ride it at, and for how long. */
export function nextWords({ run, runSnap: snap }: Pick<GameState, 'run' | 'runSnap'>) {
  if (!run || !snap || snap.status === 'done' || snap.paused) return null;
  const { step: now, stepIndex: at } = snap;
  const next = run.steps[at + 1];
  const soon = snap.stepRemainingSec <= NEXT.before && !!next;
  // after a change by the rider, what they did is up instead
  const begun = at > 0 && !snap.undo && snap.stepElapsedSec - (now.hadMs ?? 0) / 1000 < NEXT.after;
  if (!soon && !begun) return null;
  const step = soon ? next : now;
  const watts = wattsOf(step, run.ftp, snap.offsetW);
  const goes = step.kind === 'work' || step.kind === 'effort' ? 'Go' : 'Easy';
  return {
    id: step.id,
    soon,
    say: soon ? `Next, in ${Math.max(1, Math.ceil(snap.stepRemainingSec))} sec` : `${goes}, ${howLong(restOf(step))}`,
    big: watts != null ? `${watts} W` : step.kind === 'effort' ? 'Sprint' : stepTitle(step),
    /** the trainer lets go of the watts, so shifting is felt again */
    shifts: step.mode === 'free',
    spoken: `Next: ${watts != null ? `${watts} watts` : step.kind === 'effort' ? 'sprint, all out' : stepTitle(step)} for ${howLong(restOf(step))}`,
  };
}

/** Where you are in the whole of it. */
export function runWords({ run, runSnap: snap }: Pick<GameState, 'run' | 'runSnap'>): string {
  if (!run || !snap) return '';
  const { step, stepIndex: at, stepRemainingSec: left } = snap;
  // nobody knows beforehand how long a test takes
  if (!run.adjustable) return `${step.label}, ${clock(Math.ceil(left))} left`;
  return `step ${at + 1} of ${run.steps.length}, ${clock(Math.ceil(toTheEnd(run.steps, at, left)))} to go`;
}
