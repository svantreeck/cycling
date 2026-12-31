/** What Home offers today, worked out from the rider, the day, and what they've picked on it. */
import type { ConnStatus } from '../../store/deviceSlice';
import type { Profile } from '../../store/persistence';
import { FIRST_SPIN, challengeById, fmtDur, isTest, timeText, type Challenge, type Step } from '../../game/challenges';
import { coachNotes, suggestionName, suggestToday, swapsFor, trainingLoad, type ForecastDay, type Suggestion } from '../../game/coach';
import type { Insight } from '../../game/insights';
import { BONUS_FACTOR } from '../../game/rewards';
import { ridesFree, todayBonusClaimed, todayBonusId, todayWorkoutId, type TodayPick } from '../../game/todayBonus';
import { roundFacts, STARTS, type StartId } from '../../game/world/trip';
import { localDate } from '../../dates';
import type { SpeedUnit } from '../../units';
import { convertDistance, distanceLabel } from '../../units';
import { height } from '../ride/words';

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

/** What the big block says about a ride. */
export interface Offer {
  title: string;
  facts: string[];
  why: string;
  /** a workout, as bars */
  steps?: readonly Step[];
  /** or the hills there are to a loop */
  round?: StartId;
  /** good news, in white */
  news?: boolean;
}

const plus = (xp: number) => `+${xp.toLocaleString('en-US')} XP`;

/** A workout in the big block. Whether it's today's shows in the XP. */
export const workoutOffer = (w: Challenge, why: string, bonus = false): Offer => ({
  title: w.name,
  // a test ends when you do, so it has no set training load
  facts: [timeText(w), ...(isTest(w) ? [] : [`${w.workout.tss} TSS`]), bonus ? `${plus(Math.round(w.xpReward * BONUS_FACTOR))} today` : plus(w.xpReward)],
  why,
  steps: w.steps,
});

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

/** "Next ride: tomorrow, Endurance 60, 60 min." */
export function nextRide(ahead: ForecastDay[], now = Date.now()): string {
  const next = ahead.find((d) => d.suggestion.kind !== 'rest');
  if (!next) return 'The coach picks your next ride tomorrow.';
  const { suggestion: s } = next;
  return `Next ride: ${inWords(next.at, now)}, ${suggestionName(s)}${s.free?.leads ? '' : `, ${timeText(s.workout)}`}.`;
}
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function inWords(at: number, now: number) {
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return localDate(new Date(at)) === localDate(tomorrow) ? 'tomorrow' : DAYS[new Date(at).getDay()];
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
  return workoutOffer(workout, swapped ? workout.description : (s.brief ?? s.reason), bonus);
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

/** What the big button says, and what it does. */
export interface Go {
  big: string;
  small: string;
  /** `start`: today's ride. `anyway`: one there's no need for. `connect`: the trainer from last time. `devices`: any trainer. `back`: to the ride that's on */
  does: 'start' | 'anyway' | 'connect' | 'devices' | 'back';
  /** not the thing to do */
  quiet?: boolean;
  /** it's being done */
  busy?: boolean;
}

export interface Bike {
  conn: ConnStatus;
  /** the trainer that's connected, or was last time */
  name?: string;
  /** there's Bluetooth to connect it with */
  bluetooth: boolean;
  /** what an automatic reconnect is waiting for */
  looking?: string;
}

export function goFor({ day, start, bike, ride }: { day: Day; start: StartId; bike: Bike; ride: 'free' | 'workout' | null }): Go {
  if (ride) return ride === 'free' && !day.free ? { big: 'Start', small: 'in this ride', does: 'start' } : { big: 'Back', small: 'to your ride', does: 'back' };
  const anyway = !!day.off && !day.free;
  if (anyway) return { big: 'Ride', small: anywaySmall(day.suggestion.workout), does: 'anyway', quiet: true };
  const { conn, name, bluetooth, looking } = bike;
  if (conn === 'connected') return { big: 'Start', small: `from ${STARTS[start].name}`, does: 'start' };
  if (conn === 'connecting') return { big: 'Connecting', small: name ?? 'your trainer', does: 'connect', busy: true };
  if (looking) return { big: 'Connect', small: looking, does: 'connect' };
  if (conn === 'lost') return { big: 'Reconnect', small: name ?? 'your trainer', does: 'connect' };
  return name && bluetooth ? { big: 'Connect', small: `${name}, to start`, does: 'connect' } : { big: 'Connect', small: 'a trainer, to start', does: 'devices' };
}
const anywaySmall = (w: Challenge) => (w.id === 'wk-recovery-30' ? 'anyway, 30 easy minutes' : `anyway: ${w.name}`);

/** What the two kinds of ride are called today. */
export const kindsOf = ({ off, suggestion }: Day) => ({ work: off === 'done' ? 'Done' : off === 'rest' ? 'Day off' : 'Workout', free: suggestion.free?.leads && !off ? 'Mountain day' : 'Free ride' });
