/** How long you have on each day of the week. */
import { useMemo, useState } from 'react';
import { shortDay, WEEKDAYS } from '../../dates';
import { DEFAULT_MINUTES_BY_DAY, hardPerWeek, weekProgress } from '../../game/coach';
import type { Profile } from '../../store/persistence';
import { timeOf, withTime } from './planWords';
import './plan.css';

/** Monday first */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

/** `byDay`: too narrow for a finger to find the buttons of one day, so there's one pair for whichever day is picked. */
export function Hours({ profile: { plan, rides }, byDay, onPick }: { profile: Profile; byDay: boolean; onPick(minutes: number[]): void }) {
  const minutes = plan?.minutesByDay ?? DEFAULT_MINUTES_BY_DAY;
  const week = useMemo(() => (plan ? weekProgress(rides, plan) : null), [plan, rides]);
  const today = new Date().getDay();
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
    <section className="plan-hours black" data-by={byDay ? 'day' : undefined} aria-label="When you can ride">
      <header>
        <h2>{timeOf(minutes.reduce((a, m) => a + m, 0))} a week</h2>
        <p>
          <b>{!week ? 'when can you ride?' : rides.length ? `${week.tss} of ${week.target} TSS this week` : `${week.target} TSS a week`}</b>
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
              {byDay ? (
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
      {byDay && (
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
