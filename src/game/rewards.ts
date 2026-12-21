import type { RunResult } from './challengeEngine';
import { isTest, type Challenge } from './challenges';

export const REPEAT_FACTOR = 0.25;
export const BONUS_FACTOR = 1.5;
export const FTP_GAIN_XP_PER_WATT = 10;
export const FTP_GAIN_XP_CAP = 300;

/** Bonus for a block promotion (completing a 4-week block and passing the FTP retest). Grows with rank. */
export const promotionXp = (rank: number) => 300 + 100 * (rank - 1);

export interface RewardInput {
  challenge: Challenge;
  result: RunResult;
  previousCompletions: number;
  isBonus: boolean;
  oldFtp: number;
}

export interface Reward {
  xp: number;
  lines: string[];
}

/** XP for a finished workout (the same every time) or ramp test (less for repeats, more on Today's ride and for a higher FTP). */
export function challengeReward({ challenge, result, previousCompletions, isBonus, oldFtp }: RewardInput): Reward {
  if (!result.passed) {
    const what = isTest(challenge) ? 'test XP' : 'workout bonus';
    return { xp: 0, lines: [`No ${what} this time, but your ride XP still counts.`] };
  }
  if (!isTest(challenge)) {
    // Training is meant to be repeated, so workouts pay full every time.
    return { xp: challenge.xpReward, lines: [`Workout bonus: ${challenge.xpReward} XP (training load ${challenge.workout.tss} TSS)`] };
  }
  const lines: string[] = [];
  let base = challenge.xpReward;
  if (previousCompletions > 0) {
    base = Math.round(base * REPEAT_FACTOR);
    lines.push(`Repeat completion: ${base} XP (${REPEAT_FACTOR * 100}% of ${challenge.xpReward})`);
  } else {
    lines.push(`First completion: ${base} XP`);
  }
  if (isBonus) {
    const bonus = Math.round(base * (BONUS_FACTOR - 1));
    base += bonus;
    lines.push(`Today's ride bonus ×${BONUS_FACTOR}: +${bonus} XP`);
  }
  let xp = base;
  if (result.newFtp != null && result.newFtp > oldFtp) {
    const gain = Math.min(FTP_GAIN_XP_CAP, (result.newFtp - oldFtp) * FTP_GAIN_XP_PER_WATT);
    xp += gain;
    lines.push(`FTP up ${result.newFtp - oldFtp} W: +${gain} XP`);
  }
  return { xp, lines };
}

