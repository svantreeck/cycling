/** A workout or ramp test is over: what the rider earned, and the rider with it. */
import { localDate } from '../dates';
import type { RunResult } from '../game/challengeEngine';
import { isTest, roman, type Challenge } from '../game/challenges';
import { blockInfo, isPromoted, type Feel } from '../game/coach';
import { challengeReward, promotionXp } from '../game/rewards';
import type { Profile } from './persistence';
import { gainXp, type Celebration } from './rideSession';

export interface RunOutcome {
  challenge: Challenge;
  result: RunResult;
  xp: number;
  lines: string[];
  oldFtp: number;
  /** post-workout check-in, once answered */
  feel?: Feel;
  /** set when this ramp test completed a training block */
  promotion?: { rank: number; block: number };
}

/** The promotion this passed ramp test earns: it's the retest at the end of a training block, not yet counted. */
function promotionFor(profile: Profile, now: number): RunOutcome['promotion'] {
  const block = profile.plan && blockInfo(profile.plan, now).retestFor;
  if (!profile.plan || !block || isPromoted(profile.promotions, profile.plan, block)) return undefined;
  return { rank: profile.promotions.length + 1, block };
}

/** `isBonus`: this was today's ride, going by the coach's suggestion when it started. */
export function finishRun(profile: Profile, challenge: Challenge, result: RunResult, isBonus: boolean, now = Date.now()) {
  const record = profile.completed[challenge.id] ?? { count: 0, attempts: 0 };
  const oldFtp = profile.ftp;
  const reward = challengeReward({ challenge, result, previousCompletions: record.count, isBonus, oldFtp });
  const next: Profile = {
    ...profile,
    completed: {
      ...profile.completed,
      [challenge.id]: {
        ...record,
        attempts: record.attempts + 1,
        count: record.count + (result.passed ? 1 : 0),
        lastCompletedAt: result.passed ? now : record.lastCompletedAt,
      },
    },
  };
  if (result.passed && isBonus) next.bonusClaimedOn = localDate(new Date(now));

  const celebrations: Celebration[] = [];
  let promotion: RunOutcome['promotion'];
  if (result.passed && isTest(challenge)) {
    if (result.newFtp) {
      next.ftp = result.newFtp;
      next.ftpHistory = [...next.ftpHistory, { at: now, ftp: result.newFtp }];
    }
    promotion = promotionFor(next, now);
    if (promotion) {
      const { rank, block } = promotion;
      const xp = promotionXp(rank);
      next.promotions = [...next.promotions, { planCreatedAt: next.plan!.createdAt, block, at: now, oldFtp, newFtp: next.ftp }];
      reward.xp += xp;
      reward.lines.push(`Block ${block} complete: promoted to Rank ${roman(rank)}! +${xp} XP`);
      celebrations.push({ kind: 'promotion', rank, block, oldFtp, newFtp: next.ftp, xp });
    }
  }
  const gained = gainXp(next, reward.xp);
  const outcome: RunOutcome = { challenge, result, xp: reward.xp, lines: reward.lines, oldFtp, promotion };
  return { profile: gained.profile, outcome, celebrations: [...celebrations, ...gained.celebrations] };
}
