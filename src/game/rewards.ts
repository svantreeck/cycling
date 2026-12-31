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

/** The XP that finishing it brings, but for what a higher FTP adds. Training is meant to be repeated, so a workout pays full every time; a test doesn't. */
export function worth(c: Challenge, { previousCompletions = 0, isBonus = false }: Partial<Pick<RewardInput, 'previousCompletions' | 'isBonus'>>): number {
  const base = isTest(c) && previousCompletions > 0 ? Math.round(c.xpReward * REPEAT_FACTOR) : c.xpReward;
  return isBonus ? Math.round(base * BONUS_FACTOR) : base;
}

/** The extra XP when this was today's ride, noted in `lines`. */
function todayExtra(base: number, isBonus: boolean, lines: string[]): number {
  if (!isBonus) return 0;
  const extra = Math.round(base * (BONUS_FACTOR - 1));
  lines.push(`Today's ride bonus ×${BONUS_FACTOR}: +${extra} XP`);
  return extra;
}

/** XP for a finished workout (the same every time) or ramp test (less for repeats, more for a higher FTP). Both pay more on today's ride. */
export function challengeReward({ challenge, result, previousCompletions, isBonus, oldFtp }: RewardInput): Reward {
  if (!result.passed) {
    const what = isTest(challenge) ? 'test XP' : 'workout bonus';
    return { xp: 0, lines: [`No ${what} this time, but your ride XP still counts.`] };
  }
  if (!isTest(challenge)) {
    // Training is meant to be repeated, so workouts pay full every time.
    const lines = [`Workout bonus: ${challenge.xpReward} XP (training load ${challenge.workout.tss} TSS)`];
    return { xp: challenge.xpReward + todayExtra(challenge.xpReward, isBonus, lines), lines };
  }
  const lines: string[] = [];
  let base = challenge.xpReward;
  if (previousCompletions > 0) {
    base = Math.round(base * REPEAT_FACTOR);
    lines.push(`Repeat completion: ${base} XP (${REPEAT_FACTOR * 100}% of ${challenge.xpReward})`);
  } else {
    lines.push(`First completion: ${base} XP`);
  }
  let xp = base + todayExtra(base, isBonus, lines);
  if (result.newFtp != null && result.newFtp > oldFtp) {
    const gain = Math.min(FTP_GAIN_XP_CAP, (result.newFtp - oldFtp) * FTP_GAIN_XP_PER_WATT);
    xp += gain;
    lines.push(`FTP up ${result.newFtp - oldFtp} W: +${gain} XP`);
  }
  return { xp, lines };
}

