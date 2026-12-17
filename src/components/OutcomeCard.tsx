import { roman } from '../game/challenges';
import { endsRideOnA, useGame } from '../store/gameStore';
import { ClickHint, useClickSides } from './ClickHint';

/**
 * What a finished workout or challenge earned, with the check-in. Mid-ride: End ride or Keep riding; A does the gold one
 * (End ride after a completed workout or ramp test). After the ride
 * it is `embedded` in the summary, whose Done (A) closes both.
 */
export function OutcomeCard({ embedded = false }: { embedded?: boolean }) {
  const o = useGame((s) => s.outcome)!;
  const onClose = useGame((s) => s.dismissOutcome);
  const sides = useClickSides();
  const ftp = useGame((s) => s.profile.ftp);
  const rateWorkout = useGame((s) => s.rateWorkout);
  const riding = useGame((s) => !!s.ride);
  const endRide = useGame((s) => s.endRide);
  // the A button (and the gold button) goes to what's most likely next
  const aEnds = endsRideOnA(o);
  const noun = o.challenge.workout ? 'Workout' : 'Challenge';
  return (
    <div className={`card outcome ${o.result.passed ? 'pass' : 'fail'}`}>
      <div className="outcome-icon">{o.result.passed ? '🏆' : '💥'}</div>
      <h2>{o.result.passed ? `${noun} complete!` : o.result.aborted ? (o.challenge.workout ? 'Workout ended early' : 'Challenge abandoned') : o.result.rampStepsCompleted != null ? 'Test ended early' : `${noun} failed`}</h2>
      <div className="outcome-name">{o.challenge.name}</div>
      <p>{o.result.reason}</p>
      {o.result.newFtp != null && o.result.passed && (
        <p className="ftp-change">
          FTP: {o.oldFtp} W → <strong>{ftp} W</strong> {ftp > o.oldFtp ? '📈' : ftp < o.oldFtp ? '📉' : ''}
        </p>
      )}
      <ul className="reward-lines">
        {o.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {o.xp > 0 && <div className="xp-burst">+{o.xp} XP</div>}
      {o.challenge.workout && o.result.passed && (
        <div className="checkin">
          <div className="checkin-q">How did that feel?</div>
          <div className="checkin-opts">
            {(
              [
                ['easy', '😌 Easy'],
                ['right', '👌 Just right'],
                ['hard', '🥵 Really hard'],
              ] as const
            ).map(([f, label]) => (
              <button key={f} className={`chip ${o.feel === f ? 'active' : ''}`} onClick={() => rateWorkout(f)}>
                {label}
              </button>
            ))}
          </div>
          {o.feel && (
            <div className="muted small">
              {o.feel === 'easy' ? 'Noted: the coach will step up faster.' : o.feel === 'hard' ? "Noted: you'll repeat this level before moving on." : 'Noted: next time is one step up.'}
            </div>
          )}
        </div>
      )}
      {o.promotion && <div className="promoted">🎖️ Block {o.promotion.block} complete: you're promoted to Rank {roman(o.promotion.rank)}!</div>}
      {riding ? (
        <div className="outcome-actions">
          {/* done training: end here and go to the summary (an unrated workout can still be rated there) */}
          <button
            className={`btn keep-riding ${aEnds ? 'primary' : ''}`}
            onClick={() => {
              onClose();
              endRide();
            }}
          >
            {aEnds && <ClickHint action="select" sides={sides} />}
            End ride
          </button>
          <button className={`btn keep-riding ${aEnds ? '' : 'primary'}`} onClick={onClose}>
            {!aEnds && <ClickHint action="select" sides={sides} />}
            Keep riding
          </button>
        </div>
      ) : (
        // inside the ride summary, the summary's Done closes both
        !embedded && (
          <button className="btn primary keep-riding" onClick={onClose}>
            <ClickHint action="select" sides={sides} />
            Close
          </button>
        )
      )}
    </div>
  );
}
