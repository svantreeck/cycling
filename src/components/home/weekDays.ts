/** The week on Home: what you rode, and what the coach has in mind. */
import { riddenName, timeText } from '../../game/challenges';
import { suggestionName, type ForecastDay, type TrainingPlan } from '../../game/coach';
import { localDate } from '../../dates';
import type { RideSummary } from '../../store/persistence';

export interface WeekDay {
  key: string;
  /** "Mon" */
  name: string;
  today: boolean;
  /** you rode */
  done: boolean;
  /** nothing to ride */
  rest: boolean;
  what: string;
  /** how hard it was, or how long it takes */
  much: string;
}

const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LONG = 7;
/** at least so many days ahead are in view: at the end of a week, that week has none left */
const AHEAD = 3;

const REST = { done: false, rest: true, what: 'Rest', much: '' };

/** What was ridden on a day: the hardest of its rides, and what they came to. */
function rode(rides: RideSummary[]) {
  const name = (r: RideSummary) => r.challenges.map((c) => riddenName(c.id)).find((n) => !!n) ?? 'Free ride';
  const hardest = rides.reduce((a, b) => ((b.tss ?? 0) > (a.tss ?? 0) ? b : a));
  return { done: true, rest: false, what: name(hardest), much: `${Math.round(rides.reduce((sum, r) => sum + (r.tss ?? 0), 0))} TSS` };
}

function planned({ suggestion: s }: ForecastDay) {
  return s.kind === 'rest' ? REST : { done: false, rest: false, what: suggestionName(s), much: s.free?.leads ? '' : timeText(s.workout) };
}

/** A day that went by without a ride. */
function passed(at: Date, key: string, rides: RideSummary[], plan?: TrainingPlan) {
  // before your first ride there's nothing to say about it
  if (!rides.length || key < localDate(new Date(rides[0].startedAt))) return { ...REST, what: '' };
  return plan?.minutesByDay[at.getDay()] ? { ...REST, what: 'No ride' } : REST;
}

/** Seven days from Monday on, or a little later, so that there's always something ahead. `offer`: what there is to ride today. */
export function weekOf({ rides, plan, ahead, offer, now = Date.now() }: { rides: RideSummary[]; plan?: TrainingPlan; ahead: ForecastDay[]; offer: { what: string; much: string } | null; now?: number }): WeekDay[] {
  const today = new Date(now);
  // Monday first
  const past = Math.min((today.getDay() + 6) % 7, LONG - 1 - AHEAD);
  return Array.from({ length: LONG }, (_, i) => {
    const at = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i - past, 12);
    const key = localDate(at);
    const there = rides.filter((r) => localDate(new Date(r.startedAt)) === key);
    const day = { key, name: NAMES[at.getDay()], today: i === past };
    if (there.length) return { ...day, ...rode(there) };
    if (plan?.goal === 'event' && plan.eventDate === key) return { ...day, ...REST, rest: false, what: 'Your event' };
    if (day.today) return { ...day, ...(offer ? { done: false, rest: false, ...offer } : REST) };
    if (i < past) return { ...day, ...passed(at, key, rides, plan) };
    const next = ahead.find((d) => localDate(new Date(d.at)) === key);
    return { ...day, ...(next ? planned(next) : REST) };
  });
}
