import { CRACK_SEC } from '../../game/challengeEngine';
import { Disc, useLetter } from '../../look/Disc';
import { Icon } from '../../look/Icon';
import { useGame } from '../../store/gameStore';
import { clock } from '../../units';

/** Lower right in a workout: the time that's left of this step, and what to do in it. A tap pauses. */
export function StepClock() {
  const act = useGame((s) => s.controllerAction);
  const left = useGame((s) => clock(Math.ceil(s.runSnap?.stepRemainingSec ?? 0)));
  const watts = useGame((s) => s.runSnap?.targetWatts ?? null);
  const kind = useGame((s) => s.runSnap?.step.kind);
  const adjustable = useGame((s) => !!s.run?.adjustable);
  const what = watts != null ? `hold ${watts} W` : kind === 'effort' ? 'all out' : 'as you like';
  const inside = (
    <>
      <b data-kind={kind}>{left}</b>
      <span>
        {adjustable && <Icon name="pause" />}
        {what}
      </span>
    </>
  );
  return adjustable ? (
    <button className="step-clock" onClick={() => act('pause')} aria-label={`${left} left of this step, ${what}. Pause`}>
      {inside}
    </button>
  ) : (
    <div className="step-clock">{inside}</div>
  );
}

/** The workout waits: paused by hand, or because the pedals stopped. */
export function StepPaused() {
  const act = useGame((s) => s.controllerAction);
  const left = useGame((s) => clock(Math.ceil(s.runSnap?.stepRemainingSec ?? 0)));
  const byHand = useGame((s) => !!s.runSnap?.manualPause);
  const letter = useLetter('select');
  if (!byHand)
    return (
      <div className="paused yellow" role="status">
        <b>Paused</b>
        <p>{left} left of this step</p>
        <p className="paused-how">Start pedaling to carry on</p>
      </div>
    );
  return (
    <button className="paused yellow" onClick={() => act('resume')}>
      <b>Paused</b>
      <p>{left} left of this step, spin easy</p>
      <p className="paused-how">
        <Disc action="select" />
        {letter ? 'Hold to carry on' : 'Tap to carry on'}
      </p>
    </button>
  );
}

/** In the ramp test the pedals mustn't stop. */
export function Cracking() {
  const left = useGame((s) => (s.runSnap?.status === 'running' && s.runSnap.crackSec > 0 ? Math.max(0, Math.ceil(CRACK_SEC - s.runSnap.crackSec)) : null));
  if (left == null) return null;
  return (
    <div className="next-step yellow" role="alert">
      <p>Keep pedaling</p>
      <b>
        {left} <small>sec</small>
      </b>
      <p>or the test is over</p>
    </div>
  );
}
