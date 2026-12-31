import { useEffect, useMemo } from 'react';
import { ftpFrom } from '../../game/challengeEngine';
import { stateOf } from '../../game/stepList';
import { BarPicker, Bars } from '../../look/Bars';
import { Disc } from '../../look/Disc';
import { Fit } from '../../look/Fit';
import { useGame } from '../../store/gameStore';
import { offerFor, stepFacts } from './stepWords';

/** the line through the step you're in moves on in so many steps */
const FINE = 50;

/** The steps of what you're riding, what has become of each, and how far you are through the one you're in. */
function useSteps() {
  const steps = useGame((s) => s.run?.steps);
  const at = useGame((s) => s.runSnap?.stepIndex ?? 0);
  const frac = useGame((s) => (s.runSnap ? Math.floor((s.runSnap.stepElapsedSec / s.runSnap.step.durationSec) * FINE) / FINE : 0));
  const states = useMemo(() => steps?.map((_, i) => stateOf(steps, at, i)), [steps, at]);
  return steps && states ? { steps, states, frac, at } : null;
}

/** The corner in a workout: its steps as bars. A tap opens them up, to go to another. */
export function Steps() {
  const all = useSteps();
  const adjustable = useGame((s) => !!s.run?.adjustable);
  const best = useGame((s) => s.runSnap?.bestMinute ?? 0);
  const open = useGame((s) => s.openPicker);
  if (!all) return null;
  const { steps, states, frac, at } = all;
  const bars = <Bars steps={steps} states={states} frac={frac} />;
  if (!adjustable)
    return (
      <div className="steps black">
        {bars}
        <Fit>{best ? `Best minute ${best} W, so FTP ${ftpFrom(best)} W` : "Ride till you can't"}</Fit>
      </div>
    );
  return (
    <button className="steps black" onClick={() => open()}>
      {bars}
      <span>
        <Disc action="select" />
        Steps, {at + 1} of {steps.length}
      </span>
    </button>
  );
}

/** After you've gone to another step: the way back, for a while. */
export function Undo() {
  const act = useGame((s) => s.controllerAction);
  const to = useGame((s) => s.runSnap?.undo?.to);
  return (
    <button className="undo yellow" onClick={() => act('undo')}>
      <b>Undo</b>
      <span>
        <Disc action="select" />
        <Fit>{`back to ${to}`}</Fit>
      </span>
    </button>
  );
}

/** they close by themselves this long after the last press (ms), so that nobody gets stuck in them */
const IDLE_MS = 15_000;

/** The steps opened up. A tap picks one, or + and B do, and the yellow button says what A will do with it. You ride on meanwhile. */
export function Picker() {
  const all = useSteps();
  const run = useGame((s) => s.run);
  const picker = useGame((s) => s.picker);
  const offsetW = useGame((s) => s.runSnap?.offsetW ?? 0);
  const { pickStep, goToStep, closePicker } = useGame.getState();
  useEffect(() => {
    const t = setTimeout(closePicker, IDLE_MS);
    return () => clearTimeout(t);
  }, [picker, closePicker]);
  const offer = run && picker && offerFor(run, picker.step);
  if (!all || !offer) return null;
  const { steps, states, frac } = all;
  const picked = steps[picker.step];
  const facts = (i: number) => stepFacts(steps[i], run.ftp, offsetW);
  return (
    <div className="picker black" role="dialog" aria-label="Steps">
      <BarPicker steps={steps} states={states} frac={frac} picked={picker.step} nameOf={(i) => `${facts(i)}${states[i] === 'todo' ? '' : `, ${states[i]}`}`} onPick={pickStep} />
      <div className="picker-do">
        <button className="picker-go yellow" onClick={() => goToStep(picker.step)}>
          <Disc action="select" />
          <span>
            <b>{offer.say}</b>
            <Fit>{offer.why}</Fit>
          </span>
        </button>
        <Fit className="picker-what">{picked ? facts(picker.step) : ''}</Fit>
        <button className="picker-close" onClick={closePicker}>
          <Disc action="easier" />
          Close
        </button>
      </div>
    </div>
  );
}
