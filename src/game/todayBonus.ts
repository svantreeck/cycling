/** Today's ride pays ×1.5 XP, once a day. */
import { localDate } from '../dates';
import { suggestToday, type CoachProfile, type FreeRide, type Suggestion } from './coach';
import type { RouteId } from './routes';

/** A swap chosen on the Today card. It counts only while the suggestion it replaced is still the current one. */
export interface TodayPick {
  suggestionId: string;
  workoutId: string;
}

type BonusProfile = CoachProfile & { bonusClaimedOn?: string };

export const todayBonusClaimed = (profile: Pick<BonusProfile, 'bonusClaimedOn'>, now = Date.now()) => profile.bonusClaimedOn === localDate(new Date(now));

/** The workout to ride today: the coach's suggestion, or the rider's swap for it. */
export function todayWorkoutId(suggestedId: string, pick: TodayPick | null): string {
  return pick?.suggestionId === suggestedId ? pick.workoutId : suggestedId;
}

/** The free ride that comes before today's workout, unless the rider has picked another workout: they want one, then. */
export function leadingFreeRide(s: Suggestion, pick: TodayPick | null): FreeRide | undefined {
  return s.free?.leads && pick?.suggestionId !== s.workout.id ? s.free : undefined;
}

/**
 * Where that free ride goes, on the Today card's button and the Click's A alike. A single route gives way to the coach's.
 * In the world it's the start the rider picked, whichever that is: it says so on the map right above the button.
 */
export const freeRideRoute = (free: FreeRide, picked: RouteId): RouteId => (picked === 'world' ? picked : free.routeId);

/** The workout that earns the bonus. None once claimed, and none on rest days: it shouldn't tempt anyone into riding then. */
export function todayBonusId(profile: BonusProfile, pick: TodayPick | null, now = Date.now()): string | undefined {
  if (todayBonusClaimed(profile, now)) return undefined;
  const s = suggestToday(profile, now);
  return s.kind === 'rest' ? undefined : todayWorkoutId(s.workout.id, pick);
}
