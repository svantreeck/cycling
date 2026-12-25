import { useMemo } from 'react';
import { challengeById, fmtDur, isTest, riddenName, timeText, type Challenge } from '../game/challenges';
import { coachNotes, suggestToday, swapsFor, trainingLoad } from '../game/coach';
import { BONUS_FACTOR } from '../game/rewards';
import { localDate } from '../dates';
import { routeName, type LandId } from '../game/routes';
import { startIn, STARTS } from '../game/world/trip';
import { freeRideRoute, leadingFreeRide, todayBonusClaimed, todayBonusId, todayWorkoutId } from '../game/todayBonus';
import { useGame, type WaitingRide } from '../store/gameStore';
import { ClickHint, useClickSides } from './ClickHint';
import { dayLabel, KIND_LABEL, suggestionLine, useForecast } from './ComingUp';
import { ReadyStrip } from './ReadyStrip';
import { RoutePicker } from './RoutePicker';
import { FtpNudge } from './CoachNotes';
import { WorkoutProfile } from './WorkoutProfile';


const FORM_HINT: Record<string, string> = {
  Fresh: 'Well rested. A good time for a hard session or a test.',
  Neutral: 'Balanced: training and recovery are in step.',
  Building: "Productive fatigue: you're building fitness.",
  Overreaching: 'Very tired. Back off for a few days.',
};

export function TodayCard() {
  const { profile } = useGame();
  const { rides, ftpHistory, completed, ftp, plan, coach } = profile;
  const suggestion = useMemo(() => suggestToday({ ftp, ftpHistory, completed, rides, plan, coach }), [ftp, ftpHistory, completed, rides, plan, coach]);
  const load = useMemo(() => trainingLoad(rides), [rides]);
  // A trend the suggestion didn't already act on, shown as a one-line note.
  // A measured rise in FTP always shows: it's waiting for an answer.
  const note = useMemo(() => {
    const notes = coachNotes({ ftp, ftpHistory, completed, rides, coach });
    return notes.find((n) => n.id === 'ftp-power') ?? (suggestion.insight ? undefined : notes[0]);
  }, [suggestion, ftp, ftpHistory, completed, rides, coach]);
  // Re-mount (resetting any swaps) when the suggestion itself changes, e.g. after a ride.
  return <TodayInner key={suggestion.workout.id + suggestion.kind} suggestion={suggestion} load={load} note={note} />;
}

function TodayInner({ suggestion, load, note }: { suggestion: ReturnType<typeof suggestToday>; load: ReturnType<typeof trainingLoad>; note?: ReturnType<typeof coachNotes>[number] }) {
  const { conn, run, ride, startChallenge, startRide, setScreen, todayPick, setTodayPick, profile, routeId, tripStart, goTo } = useGame();
  const inWorld = routeId === 'world';
  const chosenId = todayWorkoutId(suggestion.workout.id, todayPick);
  const setChosenId = (id: string | null) => setTodayPick(id ? { suggestionId: suggestion.workout.id, workoutId: id } : null);
  const workout: Challenge = challengeById(chosenId) ?? suggestion.workout;
  const swapped = workout.id !== suggestion.workout.id;
  // the coach would rather have you ride free today: that button comes first, and the workout after it
  const free = ride ? undefined : leadingFreeRide(suggestion, todayPick);
  const swaps = swapsFor(workout);
  /** a way to the part of the country the coach means, when somewhere else is picked */
  const goThere = (to: LandId) =>
    (inWorld ? STARTS[tripStart].land : routeId) !== to && (
      <button className="link" onClick={() => goTo(to)}>
        {inWorld ? `Start at ${STARTS[startIn(to)].name}` : 'Go there'}
      </button>
    );
  const connected = conn === 'connected';
  const tss = workout.workout.tss;
  const bonus = todayBonusId(profile, todayPick) === workout.id;
  const claimed = todayBonusClaimed(profile);
  const xp = bonus ? Math.round(workout.xpReward * BONUS_FACTOR) : workout.xpReward;

  const sides = useClickSides();
  const swapBtn = (label: string, target: Challenge | null) => (
    <button className="chip small" disabled={!target} title={target ? `${target.name} · ${timeText(target)}` : undefined} onClick={() => target && setChosenId(target.id)}>
      {label}
    </button>
  );

  // Trained enough today (or rode today's suggestion): say so, rather than pushing another ride.
  const doneToday = claimed || load.todayTss >= 30;

  return (
    <section className={`card today kind-${suggestion.kind} ${doneToday ? 'done' : ''}`}>
      <div className="today-head">
        <h2>Today's ride</h2>
        <span className="pill gold">{doneToday ? 'Done' : free ? 'Mountain day' : KIND_LABEL[suggestion.kind]}</span>
        {/* it's for the workout */}
        {bonus && !free && (
          <span className="pill bonus" title="Ride today's suggestion (or a swap of it) for bonus XP, once a day">
            ★ ×{BONUS_FACTOR} XP today
          </span>
        )}
        {claimed && <span className="pill done">✓ Bonus earned</span>}
      </div>

      {/* done for the day: no need to nag about devices (riding anyway opens them if needed) */}
      {(!doneToday || connected) && <ReadyStrip />}

      {doneToday ? (
        <DoneToday recovery={suggestion.workout} connected={connected} />
      ) : (
        <>
          <p className="today-reason">
            {free ? free.text : suggestion.reason} {free && inWorld && goThere(free.routeId)}
          </p>
          {suggestion.insight && <FtpNudge insight={suggestion.insight} />}
          {note && (
            <p className={note.raiseFtpTo ? 'muted small' : 'coach-note muted small'} title={note.text}>
              🧭 {note.text}
            </p>
          )}
          {note && <FtpNudge insight={note} />}
          {swapped && (
            <p className="muted small">
              Swapped from {suggestion.workout.name}.{' '}
              <button className="link" onClick={() => setChosenId(null)}>
                Back to the suggestion
              </button>
            </p>
          )}

          {free && <p className="today-or muted small">Or ride today's workout instead. {suggestion.reason}</p>}
          <div className="today-workout">
            <div className="today-title">
              <span className="pill tier">{workout.workout.focus}</span>
              <h3>{workout.name}</h3>
            </div>
            <WorkoutProfile steps={workout.steps} small />
            <div className="ch-meta">
              <span>⏱ {timeText(workout)}</span>
              {/* a test ends when you do, so it has no set training load */}
              {!isTest(workout) && <span>{tss} TSS</span>}
              <span className="xp">+{xp} XP</span>
            </div>
          </div>

          {!ride && suggestion.free && !suggestion.free.leads && (
            <p className="today-or muted small">
              {suggestion.free.text} {goThere(suggestion.free.routeId)}
            </p>
          )}
          <RoutePicker />

          <div className="today-actions">
            <div className="today-start">
              {free && (
                <button className="btn primary big" disabled={!connected} onClick={() => startRide(freeRideRoute(free, routeId))}>
                  <ClickHint action="select" sides={sides} />
                  Ride {inWorld ? STARTS[tripStart].name : routeName(free.routeId)}
                </button>
              )}
              <button className={`btn big ${free ? '' : 'primary'}`} disabled={!connected || !!run} onClick={() => startChallenge(workout.id)}>
                {!free && <ClickHint action="select" sides={sides} />}
                {run ? 'Ride in progress' : `Start ${workout.name}`}
              </button>
              {!free && (
                <button
                  className="btn big"
                  disabled={!connected}
                  title="Ride without a workout, shifting virtual gears"
                  onClick={() => {
                    if (!ride) startRide();
                    setScreen('ride');
                  }}
                >
                  🚴 {ride ? 'Back to ride' : 'Free ride'}
                </button>
              )}
            </div>
            <div className="swap-row">
              {swapBtn('Shorter', swaps.shorter)}
              {swapBtn('Easier', swaps.easier)}
              {swapBtn('Harder', swaps.harder)}
              {/* in the world the big button already goes where you picked */}
              {free && !inWorld && (
                <button className="chip small" disabled={!connected} title="Ride free on the route picked above" onClick={() => startRide()}>
                  Free ride
                </button>
              )}
              <button className="link small" onClick={() => setScreen('challenges')}>
                Choose another workout →
              </button>
            </div>
          </div>
        </>
      )}

      <div className="load-strip" title="Training load from your recent rides">
        <span title="Fitness: your 6-week average daily training load">
          Fitness <strong>{load.fitness}</strong>
        </span>
        <span title="Fatigue: your 1-week average daily training load">
          Fatigue <strong>{load.fatigue}</strong>
        </span>
        <span title={FORM_HINT[load.formLabel]}>
          Form <strong className={`form-${load.formLabel.toLowerCase()}`}>{load.form > 0 ? `+${load.form}` : load.form} · {load.formLabel}</strong>
        </span>
        <span title="Training stress over the last 7 days">
          Last 7 days <strong>{load.weekTss} TSS</strong>
        </span>
      </div>
    </section>
  );
}

/** Today's training is done: what you rode, when the next ride is, and a quiet way to ride anyway. */
function DoneToday({ recovery, connected }: { recovery: Challenge; connected: boolean }) {
  const { profile, startChallenge, startRide, setScreen, setDevicesOpen, run, ride } = useGame();
  // without a trainer, riding anyway starts by connecting one: the Devices window then starts the ride
  const go = (fn: () => void, waiting: WaitingRide) => () => (connected ? fn() : setDevicesOpen(true, waiting));
  const today = localDate();
  const rides = profile.rides.filter((r) => localDate(new Date(r.startedAt)) === today);
  // the coach's next likely ride, from the week-ahead preview
  const ahead = useForecast().find((d) => d.suggestion.kind !== 'rest');
  const next = ahead ? `${dayLabel(ahead.at, true)}, ${suggestionLine(ahead.suggestion)}` : null;
  return (
    <div className="today-done">
      <div className="today-done-title">✓ Done for today. Nice work.</div>
      <ul className="today-done-rides">
        {rides.map((r) => {
          const names = r.challenges.map((c) => riddenName(c.id)).filter(Boolean);
          return (
            <li key={r.id}>
              <strong>{names.length ? names.join(', ') : 'Free ride'}</strong> · {fmtDur(r.durationSec)} · {r.tss} TSS · +{r.xpEarned} XP
            </li>
          );
        })}
      </ul>
      <p className="muted">
        {next ? `Next ride: ${next}. ` : 'The coach picks your next ride tomorrow. '}
        Rest is when the training sinks in.
      </p>
      <RoutePicker />
      <div className="row">
        <button className="btn small" disabled={!!run} onClick={go(() => startChallenge(recovery.id), { workoutId: recovery.id })}>
          Ride anyway: {recovery.name}
        </button>
        <button
          className="btn small ghost"
          onClick={go(() => {
            if (!ride) startRide();
            setScreen('ride');
          }, {})}
        >
          {ride ? 'Back to ride' : 'Free ride'}
        </button>
      </div>
    </div>
  );
}
