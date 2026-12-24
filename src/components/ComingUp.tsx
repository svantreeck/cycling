import { useMemo } from 'react';
import { fmtDur, totalDurationSec } from '../game/challenges';
import { forecastDays, suggestionName, type ForecastDay, type Suggestion, type SuggestionKind } from '../game/coach';
import { useGame } from '../store/gameStore';

/** How each kind of suggestion is labelled on Today's ride and in the week ahead. */
export const KIND_LABEL: Record<SuggestionKind, string> = {
  intro: 'First ride',
  test: 'FTP test',
  rest: 'Rest day',
  recovery: 'Recovery',
  endurance: 'Easy day',
  hard: 'Key workout',
};

/** The day's ride in a few words, with how long it takes: a free ride takes as long as you like. */
export const suggestionLine = (s: Suggestion) => (s.free?.leads ? suggestionName(s) : `${s.workout.name} (${fmtDur(totalDurationSec(s.workout))})`);

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Tomorrow", or the weekday's name (short, or `long` for use in a sentence) for later days. */
export function dayLabel(at: number, long = false, now = Date.now()): string {
  const d = new Date(at);
  const t = new Date(now);
  t.setDate(t.getDate() + 1);
  if (d.toDateString() === t.toDateString()) return long ? 'tomorrow' : 'Tomorrow';
  return (long ? DAY_NAMES : DOW)[d.getDay()];
}

/** The coach's likely rides for the next days. */
export function useForecast(days = 6): ForecastDay[] {
  const profile = useGame((s) => s.profile);
  return useMemo(() => forecastDays(profile, days), [profile, days]);
}

/** The week ahead: the coach's likely suggestion for each of the next six days. */
export function ComingUp() {
  const days = useForecast();
  return (
    <section className="card ahead">
      <div className="ahead-head">
        <h3>Coming up</h3>
        <span className="muted small">The coach's likely plan. It adapts to how each ride goes.</span>
      </div>
      <ol className="ahead-days">
        {days.map(({ at, suggestion: s }) => {
          const rest = s.kind === 'rest';
          return (
            <li key={at} className={`ahead-day kind-${s.kind}`}>
              <span className="ahead-dow">{dayLabel(at)}</span>
              <span className="ahead-kind">{KIND_LABEL[s.kind]}</span>
              <span className="ahead-name">{rest ? '' : suggestionName(s)}</span>
              <span className="ahead-min muted">{rest || s.free?.leads ? '' : fmtDur(totalDurationSec(s.workout))}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
