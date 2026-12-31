/** What Home offers today, worked out from the rider, the day, and what they've picked on it. */
import type { Profile } from '../../store/persistence';
import { FIRST_SPIN, challengeById, fmtDur, isTest, timeText, type Challenge } from '../../game/challenges';
import { coachNotes, suggestionName, suggestToday, swapsFor, trainingLoad, type ForecastDay, type Suggestion } from '../../game/coach';
import type { Insight } from '../../game/insights';
import { ridesFree, todayBonusClaimed, todayBonusId, todayWorkoutId, type TodayPick } from '../../game/todayBonus';
import { roundFacts, STARTS, type StartId } from '../../game/world/trip';
import { localDate, WEEKDAYS } from '../../dates';
import type { SpeedUnit } from '../../units';
import { convertDistance, distanceLabel } from '../../units';
import { height } from '../ride/words';
import { plus, workoutOffer, type Offer } from './offers';

/** training stress that makes it enough for a day */
const ENOUGH_TSS = 30;

export interface Day {
  suggestion: Suggestion;
  /** the workout on offer: the coach's, or what the rider picked for it */
  workout: Challenge;
  swapped: boolean;
  /** they've trained enough, or it's a day off: riding is up to them */
  off: 'done' | 'rest' | null;
  /** a ride without a workout is what's picked */
  free: boolean;
  /** the workout pays more today */
  bonus: boolean;
  /** what the coach has noticed, if it's worth a word */
  note: Insight | null;
}

export function dayFor(profile: Profile, pick: TodayPick | null, now = Date.now()): Day {
  const suggestion = suggestToday(profile, now);
  const workout = challengeById(todayWorkoutId(suggestion.workout.id, pick)) ?? suggestion.workout;
  const done = todayBonusClaimed(profile, now) || trainingLoad(profile.rides, now).todayTss >= ENOUGH_TSS;
  return {
    suggestion,
    workout,
    swapped: workout.id !== suggestion.workout.id,
    off: done ? 'done' : suggestion.kind === 'rest' ? 'rest' : null,
    free: ridesFree(suggestion, pick),
    bonus: todayBonusId(profile, pick, now) === workout.id,
    note: noteFor(profile, suggestion, now),
  };
}

/** A rise in FTP that has been measured always comes first, as it waits for an answer. Then the trend behind the coach's pick, unless its reason says it all. */
function noteFor(profile: Profile, { insight, brief }: Suggestion, now: number): Insight | null {
  const notes = coachNotes(profile, now);
  return notes.find((n) => n.id === 'ftp-power') ?? (insight ? (brief ? insight : null) : (notes[0] ?? null));
}

/** How far it is round from a start, and how much of that is up. */
export function roundWords(start: StartId, unit: SpeedUnit) {
  const { lengthM, climbM } = roundFacts(STARTS[start].round);
  return { long: `${convertDistance(lengthM, unit).toFixed(1)} ${distanceLabel(unit)}`, up: `${height(climbM, unit)} up` };
}

const ANY = 'Shift as you like, and choose your way at each junction.';

/** What the coach has to say about riding free, from this start. */
function freeWhy({ free }: Suggestion, start: StartId) {
  if (!free) return ANY;
  return free.leads && free.start !== start ? 'The coach would send you up the mountain today.' : free.brief;
}
/** where else the coach would have you start, for a ride without a workout */
export const betterStart = ({ suggestion: { free } }: Day, start: StartId) => (free && free.start !== start ? free.start : null);

export function freeOffer(day: Day, start: StartId, unit: SpeedUnit): Offer {
  const { long, up } = roundWords(start, unit);
  return { title: `${STARTS[start].name}, riding free`, facts: [long, up], why: freeWhy(day.suggestion, start), round: start };
}

/** The next day that isn't one off: when that is, and what the coach has in mind for it. */
export function nextRideOf(ahead: ForecastDay[], now = Date.now()): { when: string; name: string; long: string } | null {
  const next = ahead.find((d) => d.suggestion.kind !== 'rest');
  if (!next) return null;
  const { suggestion: s } = next;
  return { when: inWords(next.at, now), name: suggestionName(s), long: s.free?.leads ? '' : timeText(s.workout) };
}
/** "Next ride: tomorrow, Endurance 60, 60 min." */
export function nextRide(ahead: ForecastDay[], now = Date.now()): string {
  const next = nextRideOf(ahead, now);
  return next ? `Next ride: ${[next.when, next.name, next.long].filter(Boolean).join(', ')}.` : 'The coach picks your next ride tomorrow.';
}
function inWords(at: number, now: number) {
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return localDate(new Date(at)) === localDate(tomorrow) ? 'tomorrow' : WEEKDAYS[new Date(at).getDay()];
}

const isToday = (at: number, now: number) => localDate(new Date(at)) === localDate(new Date(now));
const sum = (a: (number | undefined)[]) => a.reduce<number>((all, v) => all + (v ?? 0), 0);

/** The day is done, or a day off: how it went, and what's next. */
function offOffer({ off, suggestion }: Day, { rides, plan }: Profile, ahead: ForecastDay[], now: number): Offer {
  const next = nextRide(ahead, now);
  if (off === 'rest') {
    const event = plan?.goal === 'event' && plan.eventDate === localDate(new Date(now));
    return { title: event ? 'Event day' : 'Rest day', facts: [], why: event ? suggestion.reason : `${suggestion.brief} ${next}`, news: true };
  }
  const today = rides.filter((r) => isToday(r.startedAt, now));
  const ridden = today.flatMap((r) => r.challenges).flatMap((c) => challengeById(c.id) ?? []).at(-1);
  return {
    title: 'Done for today',
    facts: [fmtDur(Math.round(sum(today.map((r) => r.durationSec)) / 60) * 60), `${Math.round(sum(today.map((r) => r.tss)))} TSS`, plus(Math.round(sum(today.map((r) => r.xpEarned))))],
    why: `Rest is when the training sinks in. ${next}`,
    steps: ridden?.steps,
    news: true,
  };
}

/** What the big block on Home is about. */
export function offerFor(day: Day, profile: Profile, { start, ahead, now = Date.now() }: { start: StartId; ahead: ForecastDay[]; now?: number }): Offer {
  if (day.free) return freeOffer(day, start, profile.settings.speedUnit);
  if (day.off) return offOffer(day, profile, ahead, now);
  const { suggestion: s, workout, swapped, bonus } = day;
  return workoutOffer(workout, swapped ? workout.description : (s.brief ?? s.reason), profile, bonus);
}

/** What the column on the right goes up and down: the workouts of a kind, from easy to hard. */
export interface Ladder {
  at: string;
  of: string;
  harder: Challenge | null;
  easier: Challenge | null;
}
export function ladderOf(w: Challenge): Ladder {
  const { harder, easier } = swapsFor(w);
  const [at, of] = w.id === FIRST_SPIN.id ? ['1st', 'ride'] : isTest(w) ? ['FTP', 'test'] : [String(w.workout.rung), `of ${w.workout.rungs}`];
  return { at, of, harder, easier };
}

/** What the two kinds of ride are called today. */
export const kindsOf = ({ off, suggestion }: Day) => ({ work: off === 'done' ? 'Done' : off === 'rest' ? 'Day off' : 'Workout', free: suggestion.free?.leads && !off ? 'Mountain day' : 'Free ride' });
