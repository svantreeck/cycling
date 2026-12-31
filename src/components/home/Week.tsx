import { useMemo } from 'react';
import { weekProgress, type ForecastDay } from '../../game/coach';
import { Tick } from '../../look/Icon';
import { useGame } from '../../store/gameStore';
import { weekOf } from './weekDays';

/** The week in one row: how far you are toward its target, what you rode, and what the coach has in mind. */
export function Week({ ahead, offer }: { ahead: ForecastDay[]; offer: Parameters<typeof weekOf>[0]['offer'] }) {
  const rides = useGame((s) => s.profile.rides);
  const plan = useGame((s) => s.profile.plan);
  const openTab = useGame((s) => s.openTab);
  const week = useMemo(() => (plan ? weekProgress(rides, plan) : null), [plan, rides]);
  const days = weekOf({ rides, plan, ahead, offer });
  return (
    <section className="week black" aria-label="Your week">
      <button className="week-goal" onClick={() => openTab('challenges', 'plan')}>
        {week ? (
          <>
            <b>{`${week.tss} of ${week.target}`}</b>
            <span className="gauge">
              <i style={{ transform: `scaleX(${week.target ? Math.min(1, week.tss / week.target) : 0})` }} />
            </span>
            <small>TSS this week</small>
          </>
        ) : (
          <>
            <b>Set a goal</b>
            <small>and the coach plans your week</small>
          </>
        )}
      </button>
      <ol>
        {days.map((d) => (
          <li key={d.key} className={d.today ? 'white' : undefined} data-rest={d.rest || undefined} aria-current={d.today ? 'date' : undefined}>
            <b>
              {d.name}
              {d.done && <Tick />}
              {d.done && <span className="sr-only">ridden</span>}
            </b>
            <span className="week-what">{d.what}</span>
            {d.much && <small>{d.much}</small>}
          </li>
        ))}
      </ol>
    </section>
  );
}
