/** Today's ride pays ×1.5 XP, once a day. */
import { localDate } from '../dates';
import { suggestToday, type CoachProfile } from './coach';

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

/** The workout that earns the bonus. None once claimed, and none on rest days: it shouldn't tempt anyone into riding then. */
export function todayBonusId(profile: BonusProfile, pick: TodayPick | null, now = Date.now()): string | undefined {
  if (todayBonusClaimed(profile, now)) return undefined;
  const s = suggestToday(profile, now);
  return s.kind === 'rest' ? undefined : todayWorkoutId(s.workout.id, pick);
}
