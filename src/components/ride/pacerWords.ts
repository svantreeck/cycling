import { BIKE_M, DRAFT_END_M } from '../../game/pacer';
import { fmtClimb, type SpeedUnit } from '../../units';

/** you're ahead once there's this much road between you (m), and side by side till then */
const CLEAR_M = 1.5;
/** being this few watts short (W) isn't worth a word: they give you about that much */
const SHORT_W = 8;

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

const near5 = (w: number) => Math.round(w / 5) * 5;

/** How you and the pacer are doing. While you slip back, your watts, what's saved and what's short add up to theirs. */
export function pacerWords({ gap, saved, short, slipping, waiting }: WithPacer, unit: SpeedUnit): string {
  if (gap < -2 * BIKE_M - CLEAR_M) return `You're ${fmtClimb(-gap - 2 * BIKE_M, unit)} ahead, in the wind`;
  if (gap < -0.8) return 'Side by side, in the wind';
  if (waiting && gap > DRAFT_END_M / 2) return `Dropped: the pacer is waiting, ${fmtClimb(gap, unit)} ahead`;
  const where = gap >= DRAFT_END_M - 1 ? `${fmtClimb(gap, unit)} back, no draft` : saved >= 2.5 ? `In the draft: saving ${near5(saved)} W` : 'On the wheel';
  return !waiting && slipping && short >= SHORT_W ? `${where} · ${near5(short)} W short` : where;
}
