import { CRACK_SEC } from '../../game/challengeEngine';
import { Disc, useClickSides, useLetter } from '../../look/Disc';
import { Fit } from '../../look/Fit';
import { Icon } from '../../look/Icon';
import { useGame } from '../../store/gameStore';
import { clock } from '../../units';
import { cornerOf } from './cornerWords';
import { nextWords } from './stepWords';
import { useNow } from './useNow';

/** Lower right in a workout: the time that's left of this step, and what to do in it. A tap pauses. */
export function StepClock() {
  const act = useGame((s) => s.controllerAction);
  const left = useGame((s) => clock(Math.ceil(s.runSnap?.stepRemainingSec ?? 0)));
  const watts = useGame((s) => s.runSnap?.targetWatts ?? null);
  const kind = useGame((s) => s.runSnap?.step.kind);
  const adjustable = useGame((s) => !!s.run?.adjustable);
  const aim = useGame((s) => (s.run && s.runSnap?.step.targetPctFtp ? Math.round((s.runSnap.step.targetPctFtp / 100) * s.run.ftp) : null));
  const what = watts != null ? `hold ${watts} W` : kind === 'effort' ? `all out${aim ? `, over ${aim} W` : ''}` : 'as you like';
  const inside = (
    <>
      {/* from an hour on */}
      <b data-kind={kind} data-long={left.length > 5 || undefined}>
        {left}
      </b>
      <span>
        {adjustable && <Icon name="pause" />}
        <Fit>{what}</Fit>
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

/** Upper right around a step's end: what comes next, in black, and in yellow that it has begun. Not while a junction asks something, or the rider is busy with a button. */
export function NextStep() {
  const next = useNow((s, now) => (s.menu || s.popup || s.outcome || ['turn', 'pick'].includes(cornerOf(s, now)) || (s.runSnap?.crackSec ?? 0) > 0 ? null : nextWords(s)));
  const { left, right } = useClickSides();
  if (!next) return null;
  return (
    <div className={`next-step ${next.soon ? 'black' : 'yellow'}`}>
      <Fit as="p">{next.say}</Fit>
      <Fit as="b">{next.big}</Fit>
      {next.shifts && <Fit as="p">{left || right ? '+ and B shift again' : 'you shift again'}</Fit>}
    </div>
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
