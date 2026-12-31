/** What Train says about the plan, and about the fitness that comes of it. */
import { roman } from '../../game/challenges';
import { BLOCK_WEEKS, blockInfo, blockWeeks, isPromoted, STREAK_FRACTION, type BlockWeek, type RideLog, type TrainingLoad, type TrainingPlan, type WeekProgress } from '../../game/coach';
import type { Profile } from '../../store/persistence';
import { shortDate } from '../../dates';

/** how long you may have on a day */
const MINUTES = [0, 30, 45, 60, 75, 90, 105, 120];

/** A week with more (1) or less (-1) time on a day, 0 being Sunday. None if that's as far as it goes: there has to be a day to ride. */
export function withTime(minutes: number[], day: number, by: 1 | -1): number[] | null {
  const is = minutes[day];
  const to = by > 0 ? MINUTES.find((m) => m > is) : MINUTES.filter((m) => m < is).at(-1);
  const next = minutes.map((m, d) => (d === day ? (to ?? m) : m));
  return to != null && next.some((m) => m > 0) ? next : null;
}

/** "5 h 45 min" */
export function timeOf(min: number): string {
  const [h, m] = [Math.floor(min / 60), min % 60];
  return [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ') || '0 min';
}

export const sayWeek = ({ is, kept, recovery, tss, target }: BlockWeek) =>
  is === 'now' ? 'this week' : is === 'past' ? (kept ? 'done' : `${tss} of ${target} TSS`) : recovery ? 'then an FTP test' : `${target} TSS`;

export function blockOf({ rides, promotions }: Pick<Profile, 'promotions'> & { rides: RideLog[] }, plan: TrainingPlan, now = Date.now()) {
  const { number, week, retestFor } = blockInfo(plan, now);
  return {
    title: `Block ${number}, week ${week} of ${BLOCK_WEEKS}`,
    weeks: blockWeeks(rides, plan, now),
    /** the test at the end of a block is still to do, and this is the rank it's for */
    test: retestFor && !isPromoted(promotions, plan, retestFor) ? roman(promotions.length + 1) : null,
  };
}

/** How many weeks in a row reached enough of their target, and what this one takes. */
export function streakWords({ streak, thisWeekDone, target }: WeekProgress): [string, string] {
  const enough = `${Math.ceil(target * STREAK_FRACTION)} TSS this week`;
  if (!streak) return ['No streak yet', `${enough} to start one`];
  return [`${streak}-week streak`, thisWeekDone ? 'and this week is in' : `${enough} to keep it`];
}

/** The FTP before this one, and when that was. */
export function ftpBefore({ ftp, ftpHistory }: Pick<Profile, 'ftp' | 'ftpHistory'>, now = Date.now()): string | null {
  const before = ftpHistory.filter((f) => f.ftp !== ftp).at(-1);
  return before ? `was ${before.ftp} on ${shortDate(before.at, now)}` : null;
}

/** How training has left you, by the coach's reckoning. */
export const MOODS: Record<TrainingLoad['formLabel'], [string, string]> = {
  Fresh: ['Fresh and ready', 'A good time for a hard session or a test.'],
  Neutral: ['Feeling good', 'Training and rest are in step.'],
  Building: ['Tired, building fitness', 'The good kind of tired.'],
  Overreaching: ['Exhausted: time to rest', 'Back off for a few days.'],
};

/** How long until the event: "24 days to go". */
export const daysWords = (days: number) => (days === 0 ? 'Today!' : days === 1 ? 'Tomorrow' : `${days} days to go`);
