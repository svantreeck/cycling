/**
 * What a ride came to, right after it: what it earned, how it went and what's next. A is Done.
 *
 * It stands over the scene where the ride ended, with the rider in the middle. It's on a `plain` page for one that was cut
 * short when the browser closed, or that you come back to.
 */
import { useMemo, useRef, useState } from 'react';
import { coachNotes, forecastDays } from '../../game/coach';
import { rideFeel } from '../../game/insights';
import { Fit } from '../../look/Fit';
import { Tick } from '../../look/Icon';
import type { Room } from '../../ride3d/screen';
import { useGame } from '../../store/gameStore';
import type { RideSummary } from '../../store/persistence';
import { hasTrack } from '../../strava/track';
import { FeelChoice } from '../coach/FeelChoice';
import { RaiseFtp } from '../coach/RaiseFtp';
import { GoButton } from '../home/Offer';
import type { Go } from '../home/offers';
import { nextRideOf } from '../home/today';
import { ABOUT_WORKOUT, HEARD, outcomeWords, type OutcomeWords } from '../ride/outcomeWords';
import { useRoom } from '../ride/useRoom';
import { rideName, whereOf } from '../train/rideWords';
import { Facts, FileHelp, saveRide, Times, Zones } from './parts';
import './summary.css';
import { earnedOn } from './summaryWords';

/** a shorter ride doesn't say much about how training is going (s) */
const ASKS_FROM_SEC = 20 * 60;
/** and this short it's not worth a word from the coach */
const COACH_FROM_SEC = 60;
/** so many of the coach's notes at once */
const NOTES = 3;

const ABOUT_RIDE = {
  ask: 'How did that ride feel?',
  why: 'The coach looks for patterns across your rides.',
  heard: 'Noted. The coach looks for patterns across your rides, not just this one.',
};
const DONE: Go = { big: 'Done', small: 'back to Home', does: 'back' };

/** What the blocks leave for the rider, who's still there in the scene. */
function roomIn(blocks: HTMLElement): Room {
  const [came, band] = ['.came', '.sum-band'].map((c) => blocks.querySelector<HTMLElement>(c)!);
  // upright the blocks are bands, one under the other, with the scene above them
  const bands = came.offsetWidth > blocks.offsetWidth * 0.6;
  const numbers = (bands ? came : band).offsetTop / document.documentElement.clientHeight;
  return { numbers, between: numbers };
}

export function Summary({ plain }: { plain: boolean }) {
  const ride = useGame((s) => s.lastRide)!;
  const kept = useGame((s) => s.profile.rides.some((r) => r.id === ride.id));
  const stats = useGame((s) => s.profile.stats);
  const { dismissSummary } = useGame.getState();
  const [file] = useState(() => kept && hasTrack(ride.id));
  const root = useRef<HTMLElement>(null);
  useRoom(root, roomIn);
  return (
    <main ref={root} className="summary" data-plain={plain || undefined}>
      <div className="sum-left">
        <Came ride={ride} kept={kept} />
        {ride.durationSec >= COACH_FROM_SEC && <CoachSays />}
      </div>
      <div className="sum-right">
        <Times ride={ride} />
        <Zones ride={ride} after={kept ? stats : undefined} />
        {file && <FileHelp>Export it as a file, then pick that on</FileHelp>}
      </div>
      <div className="sum-band black">
        <Facts ride={ride}>
          {file && (
            <button className="press" onClick={() => void saveRide(ride)}>
              Export
            </button>
          )}
        </Facts>
      </div>
      <div className="sum-go">
        <GoButton go={DONE} letter onPress={dismissSummary} />
      </div>
    </main>
  );
}

/** for a ride that didn't end with a workout */
const rideWords = (ride: RideSummary): Partial<OutcomeWords> & { name: string } =>
  ride.challenges.length || !ride.route ? { passed: true, title: 'Ride complete', name: rideName(ride) } : { passed: true, title: 'Free ride complete', name: whereOf(ride.route) };

/** What it earned, or for a test your FTP, and how it felt. */
function Came({ ride, kept }: { ride: RideSummary; kept: boolean }) {
  const outcome = useGame((s) => s.outcome);
  const { rateWorkout, rateRide } = useGame.getState();
  const { title, name, ftp, reason, promotion, asks, passed } = outcome ? outcomeWords(outcome) : rideWords(ride);
  const xp = ride.xpEarned.toLocaleString('en-US');
  return (
    <section className={`came ${passed ? 'white' : 'black'}`}>
      <div>
        <p className="came-of">
          {passed && <Tick />}
          {title}
        </p>
        <Fit as="h1">{name}</Fit>
        <p className="came-big">
          <b>{ftp ? ftp.watts : `+${xp}`}</b>
          {ftp ? (
            <span>
              W FTP<small>{ftp.was}</small>
            </span>
          ) : (
            <span>XP</span>
          )}
        </p>
        {reason && <p>{reason}</p>}
      </div>
      <div>
        {promotion && (
          <>
            <h2>{promotion.title}</h2>
            <p>{promotion.say}</p>
          </>
        )}
        {ftp && <h2>+{xp} XP</h2>}
        <ul>
          {earnedOn(ride, outcome).map((l) => (
            <li key={l}>{l}</li>
          ))}
          {!kept && <li>It was shorter than a minute, so it isn't in your rides.</li>}
        </ul>
        {asks ? (
          <FeelChoice {...ABOUT_WORKOUT} felt={outcome!.feel} heard={HEARD[outcome!.feel ?? 'right']} onPick={rateWorkout} />
        ) : (
          // someone who has answered for their workout has said it
          ride.durationSec >= ASKS_FROM_SEC &&
          (!rideFeel(ride) || ride.feel) && (
            <FeelChoice {...ABOUT_RIDE} felt={ride.feel} onPick={rateRide} />
          )
        )}
      </div>
    </section>
  );
}

/** What the coach sees in your last rides, and what's next. */
function CoachSays() {
  const profile = useGame((s) => s.profile);
  const { notes, next } = useMemo(() => ({ notes: coachNotes(profile).slice(0, NOTES), next: nextRideOf(forecastDays(profile)) }), [profile]);
  return (
    <section className="sum-coach black" aria-label="From your coach">
      {next && (
        <div>
          <p>Next ride, {next.when}</p>
          <Fit as="h2">{next.name}</Fit>
          {next.long && <p>{next.long}</p>}
        </div>
      )}
      {notes.map((n) => (
        <div key={n.id}>
          <p>{n.text}</p>
          {n.raiseFtpTo != null && <RaiseFtp to={n.raiseFtpTo} />}
        </div>
      ))}
      {!notes.length && <p>No patterns yet. The coach compares several rides before forming an opinion.</p>}
    </section>
  );
}
