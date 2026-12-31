import { BIKE_M, DRAFT_END_M } from '../../game/pacer';
import type { SpeedUnit } from '../../units';
import { height } from './words';

/** you're ahead once there's this much road between you (m), and side by side till then */
const CLEAR_M = 1.5;
/** being this few watts short (W) isn't worth a word: they give you about that much */
const SHORT_W = 8;
/** nor is a draft that saves less than this (W) */
const DRAFT_W = 2.5;
/** further off their wheel than this you aren't quite with them (m) */
const OFF_M = 5;

export interface WithPacer {
  /** from your front wheel to their back one (m) */
  gap: number;
  /** what the draft saves you now (W) */
  saved: number;
  /** what you're missing to hold them: their watts, less yours and what you save */
  short: number;
  /** is the gap opening? */
  slipping: boolean;
  waiting: boolean;
}

export interface PacerWords {
  big: string;
  small: string;
  /** they're getting away from you */
  short: boolean;
}

const near5 = (w: number) => Math.round(w / 5) * 5;

/** How you and the pacer are doing, in a few words over their head. While you slip back, your watts, what's saved and what's short add up to theirs. */
export function pacerWords({ gap, saved, short, slipping, waiting }: WithPacer, unit: SpeedUnit): PacerWords {
  const say = (big: string, small: string, lost = false): PacerWords => ({ big, small, short: lost });
  if (gap < -2 * BIKE_M - CLEAR_M) return say(`${height(-gap - 2 * BIKE_M, unit)} ahead`, "you're in the wind");
  if (gap < -0.8) return say('Side by side', "you're in the wind");
  const back = height(gap, unit);
  if (waiting && gap > DRAFT_END_M / 2) return say('Waiting for you', `${back} ahead`);
  const draft = saved >= DRAFT_W ? `saving ${near5(saved)} W` : null;
  if (!waiting && slipping && short >= SHORT_W) return say(`${near5(short)} W short`, draft ?? `${back} back, no draft`, true);
  if (gap > OFF_M) return say(!slipping && short <= -SHORT_W ? 'Closing in' : `${back} back`, draft ?? 'no draft there');
  return draft ? say('In the draft', draft) : say('On the wheel', 'too slow for a draft');
}
