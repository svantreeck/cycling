import { isTest } from '../../game/challenges';
import { useGame } from '../../store/gameStore';

/** The workout (or ramp test) position: the step, time left in it, and progress through the whole thing. */
export function useRunPosition() {
  const run = useGame((s) => s.run);
  const snap = useGame((s) => s.runSnap);
  if (!run || !snap || snap.status === 'done') return null;
  const steps = run.challenge.steps;
  const total = steps.reduce((a, x) => a + x.durationSec, 0);
  const before = steps.slice(0, snap.stepIndex).reduce((a, x) => a + x.durationSec, 0);
  return {
    run,
    snap,
    steps,
    workout: !isTest(run.challenge),
    left: snap.stepRemainingSec,
    frac: snap.step.durationSec ? snap.stepElapsedSec / snap.step.durationSec : 0,
    cursorPct: ((before + snap.stepElapsedSec) / total) * 100,
  };
}
