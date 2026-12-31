/** The plan: what you train for, when you can ride, and the weeks that come of it. And beside it, what it has made of you so far. */
import { useMemo, useState } from 'react';
import { daysToEvent, GOALS, trainingLoad, weekProgress } from '../../game/coach';
import { statLevel, SYSTEM_INFO, SYSTEMS } from '../../game/stats';
import { Fit } from '../../look/Fit';
import { Sure } from '../../look/Sure';
import { PHONE, useMedia } from '../../look/useMedia';
import { useGame } from '../../store/gameStore';
import type { Profile } from '../../store/persistence';
import { EventDay, Goals } from '../plan/Goals';
import { Hours } from '../plan/Hours';
import { blockOf, ftpBefore, MOODS, sayWeek, streakWords } from '../plan/planWords';
import { usePlan } from '../plan/usePlan';

/** without a plan */
const NO_PLAN = 'No plan yet: the coach suggests a ride a day all the same. Pick a goal and say when you can ride, and it plans your weeks around that.';

export function PlanPart() {
  const profile = useGame((s) => s.profile);
  const onPhone = useMedia(PHONE);
  const plan = usePlan();
  return (
    <>
      <Goals goal={plan.goal} onPick={plan.pick} />
      <About {...plan} />
      <Hours profile={profile} byDay={onPhone} onPick={plan.onHours} />
      <Block profile={profile} />
      <Fitness profile={profile} />
    </>
  );
}

/** What the goal comes down to, and for an event when it is. */
function About({ goal, plan, undated, onDate, remove }: ReturnType<typeof usePlan>) {
  const [removing, setRemoving] = useState(false);
  if (removing && plan) {
    return (
      <div className="plan-about">
        <Sure yes="Remove it" onYes={() => (setRemoving(false), remove())} onNo={() => setRemoving(false)}>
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
