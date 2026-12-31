/** What the first visit asks for, one after the other, and what its button says. */
import { forecastDays } from '../../game/coach';
import { guessedFtp } from '../../game/zones';
import type { ConnStatus } from '../../store/deviceSlice';
import type { Profile } from '../../store/persistence';
import type { StartId } from '../../game/world/trip';
import type { Go, Offer } from '../home/offers';
import { dayFor, offerFor, type Day } from '../home/today';

export const STEPS = ['About you', 'Your plan', 'Your trainer', 'First ride'] as const;

type Said = Pick<Go, 'big' | 'small' | 'quiet' | 'busy'>;
const LAST = STEPS.length - 1;

/** The button that goes on from a step. What's left out can be done later, so it says that. */
export function goFrom(step: number, { planned, conn, day }: { planned: boolean; conn: ConnStatus; day: Day }): Said {
  if (step === LAST) return rideNow(conn, day) ? { big: 'Start', small: day.workout.name } : { big: 'Done', small: 'to the start line' };
  const next = `${STEPS[step + 1][0].toLowerCase()}${STEPS[step + 1].slice(1)}`;
  if (step === 1 && !planned) return { big: 'Skip', small: 'no plan for now', quiet: true };
  if (step === 2 && conn === 'connecting') return { big: 'Next', small: next, busy: true };
  if (step === 2 && conn !== 'connected') return { big: 'Later', small: 'connect it before you ride', quiet: true };
  return { big: 'Next', small: step === 2 ? `your ${next}` : next };
}

/** The ride can begin right there: there's a trainer, and it isn't a day off. */
export const rideNow = (conn: ConnStatus, day: Day) => conn === 'connected' && !day.off;

/** The first ride as the coach would have it, with the FTP they say they have; null: they don't know it. */
export function firstRide(profile: Profile, ftp: number | null, start: StartId, now = Date.now()): { day: Day; offer: Offer } {
  const known: Profile = { ...profile, ftp: ftp ?? guessedFtp(profile.weightKg), ftpHistory: ftp === null ? [] : [{ at: now, ftp }] };
  const day = dayFor(known, null, now);
  return { day, offer: offerFor(day, known, { start, ahead: forecastDays(known, undefined, now), now }) };
}
