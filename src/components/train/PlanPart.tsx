/** The plan: what you train for, when you can ride, and the weeks that come of it. And beside it, what it has made of you so far. */
import { useMemo, useState } from 'react';
import { localDate, shortDate, shortDay, WEEKDAYS } from '../../dates';
import { DEFAULT_MINUTES_BY_DAY, daysToEvent, GOALS, hardPerWeek, trainingLoad, weekProgress, type GoalId, type TrainingPlan } from '../../game/coach';
import { statLevel, SYSTEM_INFO, SYSTEMS } from '../../game/stats';
import { Choices } from '../../look/Choices';
import { Fit } from '../../look/Fit';
import { Sure } from '../../look/Sure';
import { PHONE, useMedia } from '../../look/useMedia';
import { useGame } from '../../store/gameStore';
import type { Profile } from '../../store/persistence';
import { blockOf, daysWords, ftpBefore, MOODS, sayWeek, streakWords, timeOf, withTime } from './planWords';

/** Monday first */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const GOAL_IDS = Object.keys(GOALS) as GoalId[];
/** without a plan */
const NO_PLAN = 'No plan yet: the coach suggests a ride a day all the same. Pick a goal and say when you can ride, and it plans your weeks around that.';

export function PlanPart() {
  const profile = useGame((s) => s.profile);
  const updateProfile = useGame((s) => s.updateProfile);
  const { plan } = profile;
  /** preparing for an event is picked, but not yet which day that is */
  const [undated, setUndated] = useState(false);
  const change = (more: Partial<TrainingPlan>) => {
    // the first thing they pick makes the plan. From then on it keeps its age, which its blocks are counted from
    updateProfile({ plan: { goal: 'fitness', minutesByDay: DEFAULT_MINUTES_BY_DAY, createdAt: Date.now(), ...plan, ...more } });
    setUndated(false);
  };
  const pick = (goal: GoalId) => (goal !== 'event' ? change({ goal, eventDate: undefined }) : setUndated(plan?.goal !== 'event'));
  const goal = undated ? 'event' : (plan?.goal ?? null);
  return (
    <>
      <Choices className="plan-goals" label="What you train for" value={goal} options={GOAL_IDS.map((g) => ({ value: g, label: <Fit>{GOALS[g].name}</Fit> }))} onPick={pick} />
      <About goal={goal} plan={plan} undated={undated} onDate={(eventDate) => change({ goal: 'event', eventDate })} onRemove={() => updateProfile({ plan: undefined })} />
      <Hours profile={profile} onPick={(minutesByDay) => change({ minutesByDay })} />
      <Block profile={profile} />
      <Fitness profile={profile} />
    </>
  );
}

/** What the goal comes down to, and for an event when it is. */
function About({ goal, plan, undated, onDate, onRemove }: { goal: GoalId | null; plan?: TrainingPlan; undated: boolean; onDate(date: string): void; onRemove(): void }) {
  const [removing, setRemoving] = useState(false);
  if (removing && plan) {
    return (
      <div className="plan-about">
        <Sure yes="Remove it" onYes={() => (setRemoving(false), onRemove())} onNo={() => setRemoving(false)}>
          Remove the plan? Its blocks and your streak go with it. Your rides and levels stay.
        </Sure>
      </div>
    );
  }
  return (
    <div className="plan-about">
      <p>
        {goal ? GOALS[goal].blurb : NO_PLAN}{' '}
        {plan && !undated && (
          <button className="link" onClick={() => setRemoving(true)}>
            Remove the plan
          </button>
        )}
      </p>
      {goal === 'event' && <EventDay date={undated ? undefined : plan?.eventDate} days={undated ? null : daysToEvent(plan, Date.now())} onPick={onDate} />}
    </div>
  );
}

/** The day of the event. The date's own field lies unseen over its words: every device has its own way to pick one. */
function EventDay({ date, days, onPick }: { date?: string; days: number | null; onPick(date: string): void }) {
  const [early, setEarly] = useState(false);
  const [y, m, d] = (date ?? '').split('-').map(Number);
  const say = early ? 'Pick a day after today' : days == null ? 'and the plan leads up to it' : days < 0 ? "It's over: pick the next" : daysWords(days);
  return (
    <label className="plan-event black">
      <b>{date ? shortDate(new Date(y, m - 1, d, 12).getTime()) : 'Pick the day'}</b>
      <span role="status">{say}</span>
      <input
        type="date"
        aria-label="The day of your event"
        value={date ?? ''}
        min={localDate()}
        onClick={(e) => e.currentTarget.showPicker?.()}
        onChange={(e) => {
          const picked = e.target.value;
          setEarly(!!picked && picked <= localDate());
          if (picked > localDate()) onPick(picked);
        }}
      />
    </label>
  );
}

/** How long you have on each day of the week. */
function Hours({ profile: { plan, rides }, onPick }: { profile: Profile; onPick(minutes: number[]): void }) {
  const minutes = plan?.minutesByDay ?? DEFAULT_MINUTES_BY_DAY;
  const week = useMemo(() => (plan ? weekProgress(rides, plan) : null), [plan, rides]);
  const today = new Date().getDay();
  const onPhone = useMedia(PHONE);
  const [day, setDay] = useState(today);
  const say = (d: number) => (minutes[d] ? `${minutes[d]} minutes` : 'rest');
  const change = (d: number, by: 1 | -1) => {
    const next = withTime(minutes, d, by);
    return (
      <button aria-label={`${WEEKDAYS[d]}: ${by > 0 ? 'more' : 'less'} time`} disabled={!next} onClick={() => next && onPick(next)}>
        {by > 0 ? '+' : '−'}
      </button>
    );
  };
  const hard = plan && hardPerWeek(plan);
  return (
    <section className="plan-hours black" aria-label="When you can ride">
      <header>
        <h2>{timeOf(minutes.reduce((a, m) => a + m, 0))} a week</h2>
        <p>
          <b>{week ? `${week.tss} of ${week.target} TSS this week` : 'when can you ride?'}</b>
          {hard && ` ${hard} key workout${hard > 1 ? 's' : ''} a week`}
        </p>
      </header>
      <ul>
        {WEEK.map((d) => {
          const time = (
            <>
              <b>{minutes[d] || 'Rest'}</b>
              <i style={{ '--min': minutes[d] }} />
            </>
          );
          return (
            <li key={d} data-today={d === today || undefined}>
              {onPhone ? (
                // too narrow for a finger to find the buttons of one day
                <button className="plan-pick" aria-pressed={d === day} aria-label={`${WEEKDAYS[d]}, ${say(d)}`} onClick={() => setDay(d)}>
                  {time}
                  <span>{shortDay(d)}</span>
                </button>
              ) : (
                <>
                  <span className="plan-pick" aria-hidden="true">
                    {time}
                  </span>
                  <span className="sr-only">{`${WEEKDAYS[d]}: ${say(d)}`}</span>
                  <span className="plan-change">
                    {change(d, -1)}
                    {change(d, 1)}
                  </span>
                  <span aria-hidden="true">{shortDay(d)}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {onPhone && (
        <div className="plan-day">
          {change(day, -1)}
          <p role="status">
            <b>{WEEKDAYS[day]}</b> {minutes[day] ? `${minutes[day]} min` : 'Rest'}
          </p>
          {change(day, 1)}
        </div>
      )}
    </section>
  );
}

/** as tall as the hardest week of a block */
const MOST = 1.15;

/** Four weeks that belong together: three that build, and one to recover. */
function Block({ profile }: { profile: Profile }) {
  const { plan, rides } = profile;
  const block = useMemo(() => (plan ? blockOf(profile, plan) : null), [profile, plan]);
  const streak = useMemo(() => (plan ? streakWords(weekProgress(rides, plan)) : null), [plan, rides]);
  if (!plan || !block || !streak) {
    return (
      <section className="plan-block black">
        <header>
          <h2>Blocks of four weeks</h2>
        </header>
        <p className="plan-later">With a plan, three weeks build you up and one lets you recover. It ends with an FTP test, and passing it earns you a rank.</p>
      </section>
    );
  }
  return (
    <section className="plan-block black" aria-label="Your training block">
      <header>
        <h2>{block.title}</h2>
        {block.test ? (
          <p className="plan-test">
            <b>FTP test due</b> Pass it for Rank {block.test}
          </p>
        ) : (
          <p title="Rest days never break a streak.">
            <b>{streak[0]}</b> {streak[1]}
          </p>
        )}
      </header>
      <ol>
        {block.weeks.map((w, i) => (
          <li key={i} data-is={w.is} aria-current={w.is === 'now' ? 'date' : undefined}>
            <i style={{ '--load': w.load / MOST, '--share': w.is === 'past' && !w.kept ? Math.min(1, w.tss / w.target) : 1 }} />
            <b>{w.recovery ? 'Recover' : 'Build'}</b>
            <Fit>{sayWeek(w)}</Fit>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The number everything hangs on, the systems that rides have built, and how tired you are. */
function Fitness({ profile }: { profile: Profile }) {
  const { ftp, ftpHistory, weightKg, stats, rides } = profile;
  const load = useMemo(() => trainingLoad(rides), [rides]);
  const [mood, hint] = MOODS[load.formLabel];
  const was = ftpHistory.length ? ftpBefore(profile) : 'a guess, to be tested';
  return (
    <section className="plan-fit" aria-label="Your fitness">
      <div className="fit-ftp">
        <b>{ftp}</b>
        <p>
          <strong>W FTP</strong>
          <span>{(ftp / weightKg).toFixed(1)} W/kg</span>
          {was && <Fit>{was}</Fit>}
        </p>
      </div>
      <ul className="fit-systems">
        {SYSTEMS.map((s) => {
          const { level, into, need } = statLevel(stats[s]);
          return (
            <li key={s}>
              <b>
                <span className="sr-only">{`${SYSTEM_INFO[s].name}, level `}</span>
                {level}
              </b>
              <span aria-hidden="true">{SYSTEM_INFO[s].name}</span>
              <span className="gauge">
                <i style={{ '--fill': SYSTEM_INFO[s].color, transform: `scaleX(${into / need})` }} />
              </span>
            </li>
          );
        })}
      </ul>
      <p className="fit-how">Time in each zone builds them for good.</p>
      <div className="fit-mood">
        <h2>{rides.length ? mood : 'Nothing to go on yet'}</h2>
        <p>{rides.length ? hint : 'After a few rides the coach can tell how fit you are, and how tired.'}</p>
        {rides.length > 0 && (
          <dl>
            {(
              [
                ['Fitness', load.fitness, 'TSS a day, 6 weeks'],
                ['Fatigue', load.fatigue, `${load.weekTss} TSS in 7 days`],
                ['Form', load.form, 'the difference'],
              ] as const
            ).map(([name, n, what]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{n < 0 ? `−${-n}` : n}</dd>
                <dd className="fit-what">{what}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </section>
  );
}
