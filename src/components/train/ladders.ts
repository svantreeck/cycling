/** Train's workouts: the kinds there are, each a ladder from easy to hard, and how they're picked from. */
import { isTest, LIBRARY, RAMP_TEST, totalDurationSec, type Challenge, type WorkoutCategory } from '../../game/challenges';
import { nextOfKind, type CoachProfile } from '../../game/coach';
import { SYSTEM_INFO } from '../../game/stats';
import { ZONES } from '../../game/zones';

export interface Kind {
  id: WorkoutCategory;
  name: string;
  /** its power zone's, on the edge of its button */
  color: string;
  about: string;
  /** how hard, in percent of FTP: at least, and at most */
  pct?: [number, number?];
}

const [EASY, ENDURANCE, TEMPO, THRESHOLD, VO2MAX, ANAEROBIC, ALL_OUT] = ZONES.map((z) => z.color);

export const KINDS: Kind[] = [
  { id: 'endurance', name: 'Zone 2', color: ENDURANCE, pct: [56, 75], about: 'Easy, steady riding. It should be most of what you ride.' },
  { id: 'tempo', name: 'Tempo', color: TEMPO, pct: [76, 90], about: 'Steady and moderately hard, for long climbs and strong group rides.' },
  { id: 'sweetspot', name: 'Sweet Spot', color: TEMPO, pct: [88, 94], about: 'Hard but sustainable: a lot of fitness for the time spent.' },
  { id: 'threshold', name: 'Threshold', color: THRESHOLD, pct: [95, 105], about: 'Raises the power you can hold for about an hour.' },
  { id: 'vo2max', name: 'VO₂max', color: VO2MAX, pct: [106, 120], about: 'Hard 2 to 5 minute efforts. One a week is plenty.' },
  { id: 'anaerobic', name: 'Anaerobic', color: ANAEROBIC, pct: [121], about: 'Short and very hard, for attacks and short climbs.' },
  { id: 'sprint', name: 'Sprint', color: ALL_OUT, about: 'All out, shifting yourself, with full recovery in between.' },
  { id: 'ftp', name: 'FTP Test', color: EASY, about: 'Sets the number every workout is built on.' },
];
export const kindOf = (w: Challenge) => KINDS.find((k) => k.id === w.workout.category)!;

/** How hard a kind is, for this rider: "194 to 207 W". */
export function wattsOf({ pct }: Kind, ftp: number): string | null {
  if (!pct) return null;
  const [from, to] = pct.map((p) => Math.round((p! * ftp) / 100));
  return to ? `${from} to ${to} W` : `From ${from} W`;
}

export type Length = 'any' | 'short' | 'medium' | 'long';
export const LENGTHS: { value: Length; label: string; fits(min: number): boolean }[] = [
  { value: 'any', label: 'Any', fits: () => true },
  { value: 'short', label: 'Up to 35 min', fits: (m) => m <= 35 },
  { value: 'medium', label: '35 to 65 min', fits: (m) => m > 35 && m <= 65 },
  { value: 'long', label: 'Over 65 min', fits: (m) => m > 65 },
];

/** A kind's workouts of a length, the hardest first: it's the top of the ladder. */
export function rungsOf(kind: WorkoutCategory, length: Length = 'any'): Challenge[] {
  const { fits } = LENGTHS.find((l) => l.value === length)!;
  return LIBRARY.filter((w) => w.workout.category === kind && fits(totalDurationSec(w) / 60)).sort((a, b) => b.workout.rung - a.workout.rung);
}

/** What's picked: a workout, on its kind's ladder of so many. */
export interface Picked {
  workout: Challenge;
  length: Length;
}

/** The rung of a ladder that's nearest to one that isn't on it. */
const nearest = (rungs: Challenge[], rung: number) => rungs.reduce<Challenge | null>((best, w) => (best && Math.abs(best.workout.rung - rung) <= Math.abs(w.workout.rung - rung) ? best : w), null);

/** Go to a kind of workout: to today's, if it's that kind, or else to the one that's next for you, or near it. */
export function pickKind(p: CoachProfile, today: Challenge, kind: WorkoutCategory, length: Length): Picked {
  const next = kind === 'ftp' ? RAMP_TEST : kind === today.workout.category ? today : nextOfKind(p, kind);
  const rungs = rungsOf(kind, length);
  return { length, workout: rungs.find((w) => w.id === next.id) ?? nearest(rungs, next.workout.rung) ?? next };
}

/** Only those of a length, and of these the nearest. If there are none of this kind, what's picked stays. */
export function pickLength({ workout }: Picked, length: Length): Picked {
  const rungs = rungsOf(workout.workout.category, length);
  return { length, workout: rungs.find((w) => w.id === workout.id) ?? nearest(rungs, workout.workout.rung) ?? workout };
}

/** One rung harder (1) or easier (-1), if there is one of this length. */
export function step({ workout, length }: Picked, by: 1 | -1): Challenge | null {
  const rungs = rungsOf(workout.workout.category, length);
  const at = rungs.findIndex((w) => w.id === workout.id);
  return at < 0 ? null : (rungs[at - by] ?? null);
}

const small = (s: string) => (/^[A-Z]{2}/.test(s) ? s : s[0].toLowerCase() + s.slice(1));
/** What it's good for: "Builds tempo and threshold". */
export function buildsWords(w: Challenge): string {
  if (isTest(w)) return 'Your targets follow from it';
  const { trains } = w.workout;
  return trains.length ? `Builds ${trains.map((t) => small(SYSTEM_INFO[t].name)).join(' and ')}` : 'For the day after a hard one';
}

export const riddenWords = (count = 0) => (count ? `Ridden ${count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`}` : 'Not ridden yet');
