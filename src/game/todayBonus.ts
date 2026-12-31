/** Today's ride: the coach's, or what the rider picked instead. It pays ×1.5 XP, once a day. */
import { localDate } from '../dates';
import { suggestToday, type CoachProfile, type Suggestion } from './coach';

/** What the rider picked on Home. It counts only while the suggestion it replaced is still the current one. */
export interface TodayPick {
  suggestionId: string;
  workoutId: string;
  /** they'd rather ride free, whatever the workout is */
  free?: boolean;
}

type BonusProfile = CoachProfile & { bonusClaimedOn?: string };

export const todayBonusClaimed = (profile: Pick<BonusProfile, 'bonusClaimedOn'>, now = Date.now()) => profile.bonusClaimedOn === localDate(new Date(now));

/** The workout to ride today: the coach's suggestion, or the rider's swap for it. */
export function todayWorkoutId(suggestedId: string, pick: TodayPick | null): string {
  return pick?.suggestionId === suggestedId ? pick.workoutId : suggestedId;
}

/** Is it a ride without a workout? If the coach says so, or the rider: one who has picked another workout wants a workout. */
export function ridesFree(s: Suggestion, pick: TodayPick | null): boolean {
  return pick?.suggestionId === s.workout.id ? !!pick.free : !!s.free?.leads;
}

/** The workout that earns the bonus. None once claimed, and none on rest days: it shouldn't tempt anyone into riding then. */
export function todayBonusId(profile: BonusProfile, pick: TodayPick | null, now = Date.now()): string | undefined {
  if (todayBonusClaimed(profile, now)) return undefined;
  const s = suggestToday(profile, now);
  return s.kind === 'rest' ? undefined : todayWorkoutId(s.workout.id, pick);
}
