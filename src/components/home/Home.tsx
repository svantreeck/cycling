/**
 * Home is the start line: where you've picked to start, with you on it, and what the coach has for today. A starts it.
 *
 * It stays up while the world is loading, if it isn't there yet (worldAhead.ts), and then goes, as the ride begins with the
 * very view that's in the picture (usePhase.ts).
 */
import { useEffect, useMemo, useState } from 'react';
import type { Challenge } from '../../game/challenges';
import { forecastDays, trainingLoad, type TrainingLoad } from '../../game/coach';
import { START_IDS, STARTS } from '../../game/world/trip';
import { has3D } from '../../has3d';
import { Column } from '../../look/Column';
import { usePresses } from '../../store/pagePresses';
import { useGame } from '../../store/gameStore';
import { useLook } from '../../store/useLook';
import type { Mood } from '../FlatAvatar';
import { LoadingBar, LoadingNote } from '../ride/LoadingBar';
import { useLoading } from '../ride/loading';
import type { Phase } from '../shell/usePhase';
import { CoachNote, No3D } from './CoachNote';
import './home.css';
import { GoButton, OfferBlock } from './Offer';
import { workoutOffer } from './offers';
import { StartPicker } from './StartMap';
import { StartPicture } from './StartPicture';
import { Riding } from './Riding';
import { betterStart, dayFor, freeOffer, kindsOf, ladderOf, offerFor } from './today';
import { useGo } from './useGo';
import { Week } from './Week';

/** how the rider holds their head */
const MOOD: Record<TrainingLoad['formLabel'], Mood> = { Fresh: 'fresh', Neutral: 'neutral', Building: 'tired', Overreaching: 'exhausted' };

export function Home({ phase = null }: { phase?: Phase }) {
  const profile = useGame((s) => s.profile);
  const pick = useGame((s) => s.todayPick);
  const start = useGame((s) => s.tripStart);
  const run = useGame((s) => s.run);
  const riding = useGame((s) => !!s.ride) && !phase;
  const look = useLook();
  const loads = useLoads(phase);
  const { setTodayPick, setTripStart, setScreen, cancelRide } = useGame.getState();

  const day = useMemo(() => dayFor(profile, pick), [profile, pick]);
  const ahead = useMemo(() => forecastDays(profile), [profile]);
  const mood = useMemo(() => MOOD[trainingLoad(profile.rides).formLabel], [profile.rides]);
  const { suggestion, workout, free } = day;

  // the ride that's being loaded may have been picked in Train
  const other = phase && run && (free || run.challenge.id !== workout.id) ? run.challenge : null;
  const offer = other ? workoutOffer(other, other.description, profile) : phase && !run ? freeOffer(day, start, profile.settings.speedUnit) : offerFor(day, profile, { start, ahead });
  const { go, press, byClick } = useGo({ workout: free ? null : day.off ? suggestion.workout : workout, start, anyway: !!day.off }, !!phase);
  const kinds = kindsOf(day);
  const ladder = ladderOf(workout);

  const choose = (w: Challenge | null, asFree = false) => setTodayPick({ suggestionId: suggestion.workout.id, workoutId: (w ?? workout).id, free: asFree });
  const by = (n: 1 | -1) => setTripStart(START_IDS[(START_IDS.indexOf(start) + n + START_IDS.length) % START_IDS.length]);
  const steps = !free && !day.off && !(riding && run);
  usePresses(
    phase || riding
      ? {}
      : {
          select: () => byClick && press(),
          shiftUp: () => steps && ladder.harder && choose(ladder.harder),
          shiftDown: () => steps && ladder.easier && choose(ladder.easier),
          harder: () => by(-1),
          easier: () => by(1),
        },
  );

  const better = free && !riding ? betterStart(day, start) : null;
  const more = better ? (
    <button className="link" onClick={() => setTripStart(better)}>
      Start at {STARTS[better].name}
    </button>
  ) : (
    day.swapped &&
    steps && (
      <button className="link" onClick={() => setTodayPick(null)}>
        Back to {suggestion.workout.name}
      </button>
    )
  );

  return (
    <main className="home" data-phase={phase ?? undefined}>
      <StartPicture start={start} sky={profile.settings.sky} look={look} mood={mood} phase={phase} onRider={() => setScreen('garage')} />
      <div className="home-side" inert={!!phase}>
        {riding ? <Riding /> : <StartPicker start={start} unit={profile.settings.speedUnit} onPick={setTripStart} by={by} />}
      </div>
      <div className="home-kinds" inert={!!phase}>
        <div className="kinds choices" role="group" aria-label="Kind of ride">
          <button aria-pressed={!free} onClick={() => choose(null)}>
            {kinds.work}
          </button>
          <button aria-pressed={free} onClick={() => choose(null, true)}>
            {kinds.free}
          </button>
        </div>
        {!has3D() && day.note?.raiseFtpTo == null ? <No3D /> : day.note && <CoachNote key={day.note.id} note={day.note} />}
      </div>
      {steps && (
        <div className="home-ladder" inert={!!phase}>
          <Column
            label="How hard"
            value={ladder.at}
            unit={ladder.of}
            letters={!riding}
            up={{ say: 'Harder', label: ladder.harder ? `Harder: ${ladder.harder.name}` : 'Harder', mark: '+', onPress: () => choose(ladder.harder), off: !ladder.harder }}
            down={{ say: 'Easier', label: ladder.easier ? `Easier: ${ladder.easier.name}` : 'Easier', mark: '−', onPress: () => choose(ladder.easier), off: !ladder.easier }}
          />
        </div>
      )}
      <OfferBlock offer={offer} more={!phase && more} />
      <div className="home-go">
        {loads ? (
          <>
            <LoadingBar what={STARTS[start].name} />
            {phase === 'held' && (
              <button className="press cancel" onClick={cancelRide}>
                Cancel
              </button>
            )}
            <LoadingNote />
          </>
        ) : (
          <GoButton go={go} letter={byClick && !riding} onPress={phase ? () => {} : press} />
        )}
      </div>
      <Week ahead={ahead} offer={day.off ? null : free ? { what: STARTS[start].name, much: '' } : { what: workout.name, much: offer.facts[0] }} />
    </main>
  );
}

/** a world that only takes this long yet isn't worth a word (ms) */
const HARDLY_MS = 250;
/** Is there anything to wait for, once Start is pressed? If the world is there, Home goes right away. */
function useLoads(phase: Phase) {
  const { done } = useLoading();
  const [loads, setLoads] = useState(false);
  const held = phase === 'held';
  if (held && !done && !loads) setLoads(true);
  if (!phase && loads) setLoads(false);
  useEffect(() => {
    if (!held) return;
    const t = setTimeout(() => setLoads(true), HARDLY_MS);
    return () => clearTimeout(t);
  }, [held]);
  return loads;
}
