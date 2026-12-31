/** What's said of a workout or a test that's over, and of what riding has brought. */
import { achievement } from '../../game/achievements';
import { isTest, roman } from '../../game/challenges';
import type { Feel } from '../../game/coach';
import { upgradesReached } from '../../game/equipment';
import { gearReached, partName, prizeName } from '../../game/look';
import type { RunOutcome } from '../../store/finishRun';
import type { Celebration } from '../../store/rideSession';

export type OutcomeWords = ReturnType<typeof outcomeWords>;

export function outcomeWords({ challenge, result, xp, lines, oldFtp, promotion }: RunOutcome) {
  const { passed, newFtp, reason } = result;
  const test = isTest(challenge);
  const gained = xp > 0 ? `+${xp.toLocaleString('en-US')} XP` : null;
  const ftp = test && passed && newFtp != null ? { watts: newFtp, was: newFtp === oldFtp ? 'the same as before' : `was ${oldFtp} W` } : null;
  return {
    passed,
    title: `${test ? 'Test' : 'Workout'} ${passed ? 'complete' : 'ended early'}`,
    name: challenge.name,
    /** a test's number is the FTP, and a workout's what it earned */
    ftp,
    xp: gained,
    /** a workout's title has said it all */
    reason: test ? reason : null,
    // the promotion has its own words
    lines: promotion ? lines.filter((l) => !l.includes('promoted')) : lines,
    promotion: promotion ? { title: `Rank ${roman(promotion.rank)}`, say: `Training block ${promotion.block} is done. The next one starts now, with watts from your new FTP.` } : null,
    /** only a workout that was ridden is worth asking about */
    asks: passed && !test,
  };
}

/** asking how a workout felt, and how the coach takes the answer */
export const ABOUT_WORKOUT = { ask: 'How did that feel?', why: 'The coach picks your next workouts by it.' };
export const HEARD: Record<Feel, string> = {
  easy: 'Noted: the coach will step up faster.',
  right: 'Noted: next time is one step up.',
  hard: "Noted: you'll repeat this level before moving on.",
};

/** A new level, a star or an achievement, in the corner during a ride. The rest of it comes after the ride. */
export function cheerWords(c: Celebration): { title: string; big: string; name?: true; aside?: string; say: string } | null {
  switch (c.kind) {
    case 'levelUp': {
      const [from, to] = [c.levels[0] - 1, c.levels.at(-1)!];
      const news = [...new Set([...gearReached(from, to).map(({ slot, option }) => partName(slot, option)), ...upgradesReached(from, to).map((u) => u.name)])];
      return { title: 'New level', big: String(to), aside: c.tiers.at(-1)?.title, say: news.length ? `New: ${news.join(', ')}` : 'Keep going' };
    }
    case 'star':
      return { title: 'New star', big: String(c.stars), say: 'For all you ride past level 100' };
    case 'earned': {
      const all = c.ids.map(achievement);
      return { title: all.length > 1 ? `${all.length} achievements` : 'Achievement', big: all.at(-1)!.name, name: true, say: `New: ${c.ids.map(prizeName).join(', ')}` };
    }
    default:
      return null;
  }
}
