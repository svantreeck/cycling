import type { Feel } from '../../game/coach';
import { Disc } from '../../look/Disc';
import { Fit } from '../../look/Fit';
import { Tick } from '../../look/Icon';
import type { RunOutcome } from '../../store/finishRun';
import { useGame } from '../../store/gameStore';
import { endsRideOnA } from '../../store/rideSlice';
import { HEARD, outcomeWords } from './outcomeWords';

const FEELS: [Feel, string][] = [
  ['easy', 'Easy'],
  ['right', 'Just right'],
  ['hard', 'Really hard'],
];

/** Asks how something felt, for the coach, who says what they make of it. */
export function FeelChoice({ ask, felt, heard, onPick }: { ask: string; felt?: Feel; heard?: string; onPick(f: Feel): void }) {
  return (
    <div className="feel" role="group" aria-label={ask}>
      <p>{ask}</p>
      <div>
        {FEELS.map(([f, say]) => (
          <button key={f} aria-pressed={felt === f} onClick={() => onPick(f)}>
            {say}
          </button>
        ))}
      </div>
      <p role="status">{felt && heard}</p>
    </div>
  );
}

/** What a workout or a test came to: what it earned or, for a test, your FTP, and why. */
export function OutcomeFacts({ of }: { of: RunOutcome }) {
  const rate = useGame((s) => s.rateWorkout);
  const { passed, title, name, ftp, xp, reason, lines, promotion, asks } = outcomeWords(of);
  const earned = (
    <ul>
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
  return (
    <div className="outcome-facts">
      <div>
        <p className="outcome-of">
          {passed && <Tick />}
          {title}
        </p>
        <Fit as="h2">{name}</Fit>
        {ftp ? (
          <p className="outcome-big">
            <b>{ftp.watts}</b>
            <span>
              W FTP<small>{ftp.was}</small>
            </span>
          </p>
        ) : (
          xp && (
            <p className="outcome-big">
              <b>{xp}</b>
            </p>
          )
        )}
        {reason && <p>{reason}</p>}
        {!ftp && earned}
      </div>
      {asks && <FeelChoice ask="How did that feel?" felt={of.feel} heard={of.feel && HEARD[of.feel]} onPick={rate} />}
      {ftp && (
        <div className="outcome-more">
          {promotion && (
            <>
              <h3>{promotion.title}</h3>
              <p>{promotion.say}</p>
            </>
          )}
          <h3>{xp}</h3>
          {earned}
        </div>
      )}
    </div>
  );
}

/** A workout or a test is over, and the ride goes on: what it came to, and whether that's all for today. A does what's likelier. */
export function Outcome() {
  const of = useGame((s) => s.outcome);
  const act = useGame((s) => s.controllerAction);
  const { dismissOutcome, endRide } = useGame.getState();
  if (!of) return null;
  const ends = endsRideOnA(of);
  const end = () => {
    dismissOutcome();
    endRide();
  };
  return (
    <div className={`outcome ${of.result.passed ? 'white' : 'black'}`} role="dialog" aria-label={outcomeWords(of).title}>
      <OutcomeFacts of={of} />
      <div className="picker-do">
        <button className="picker-go yellow" onClick={() => act('select')}>
          <Disc action="select" />
          <span>
            <b>{ends ? 'End ride' : 'Keep riding'}</b>
            <Fit>{ends ? 'and see how it went' : 'free, or pick another workout'}</Fit>
          </span>
        </button>
        <button className="outcome-other" onClick={ends ? dismissOutcome : end}>
          {ends && <Disc action="easier" />}
          {ends ? 'Keep riding' : 'End ride'}
        </button>
      </div>
    </div>
  );
}
