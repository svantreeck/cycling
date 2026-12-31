import { useMemo } from 'react';
import { Bars, type StepState } from '../../look/Bars';
import { Disc } from '../../look/Disc';
import { useGame } from '../../store/gameStore';

/** the line through the step you're in moves on in so many steps */
const FINE = 50;

/** The corner in a workout: its steps as bars. A tap opens them, to go to another. */
export function Steps() {
  const run = useGame((s) => s.run);
  const at = useGame((s) => s.runSnap?.stepIndex ?? 0);
  const frac = useGame((s) => (s.runSnap ? Math.floor((s.runSnap.stepElapsedSec / s.runSnap.step.durationSec) * FINE) / FINE : 0));
  const rule = useGame((s) => s.runSnap?.ruleLabel);
  const open = useGame((s) => s.openWorkoutMap);
  const steps = run?.challenge.steps;
  const states = useMemo(() => steps?.map((_, i): StepState => (i < at ? 'done' : i === at ? 'now' : 'todo')), [steps, at]);
  if (!run || !steps) return null;
  const bars = <Bars steps={steps} states={states} frac={frac} />;
  if (!run.adjustable)
    return (
      <div className="steps black">
        {bars}
        <span>{rule}</span>
      </div>
    );
  return (
    <button className="steps black" onClick={() => open(Math.min(steps.length - 1, at + 1))}>
      {bars}
      <span>
        <Disc action="select" />
        Steps, {at + 1} of {steps.length}
      </span>
    </button>
  );
}

/** After a skip or a jump: the way back, for a while. */
export function Undo() {
  const act = useGame((s) => s.controllerAction);
  const to = useGame((s) => s.runSnap?.undo?.label);
  return (
    <button className="undo yellow" onClick={() => act('undo')}>
      <b>Undo</b>
      <span>
        <Disc action="select" />
        back to {to}
      </span>
    </button>
  );
}
