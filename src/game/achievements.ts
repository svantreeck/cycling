/** Feats that earn something to wear (the options in look.ts with an `earn`). Rides on the simulator don't count. */
import type { Profile } from '../store/persistence';
import { M_PER_FT, M_PER_MILE } from '../units';
import { weekProgress } from './coach';
import { ROUTE_IDS } from './routes';

export type AchievementId = 'century' | 'sprinter' | 'summits' | 'explorer' | 'block' | 'streak' | 'stronger' | 'everest' | 'thousand';

export interface Achievement {
  id: AchievementId;
  icon: string;
  name: string;
  /** what to do */
  how: string;
  need: number;
  /** how far along the rider is, in the units of `need` */
  have: (p: Profile, now: number) => number;
  /** what's being counted, after the numbers; a distance or a height is in meters, and shown in the rider's own units */
  unit: string;
}

const STREAK_WEEKS = 8;
const FTP_GAIN = 10;

/** Roughly in the order they're earned. */
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'century', icon: '💯', name: 'Century', how: 'Ride 100 miles in total', need: 100 * M_PER_MILE, unit: 'distance', have: (p) => p.totals.distanceM },
  { id: 'explorer', icon: '🧭', name: 'Explorer', how: 'Ride a full lap of all four routes', need: ROUTE_IDS.length, unit: 'routes', have: (p) => p.totals.lapped.length },
  { id: 'sprinter', icon: '⚡', name: 'Fast finisher', how: 'Finish 50 sprints', need: 50, unit: 'sprints', have: (p) => p.totals.sprints },
  { id: 'block', icon: '🎖️', name: 'Promoted', how: 'Finish a training block and pass its FTP retest', need: 1, unit: 'blocks', have: (p) => p.promotions.length },
  { id: 'streak', icon: '🔥', name: 'On a streak', how: `Reach your weekly goal ${STREAK_WEEKS} weeks in a row`, need: STREAK_WEEKS, unit: 'weeks', have: (p, now) => (p.plan ? weekProgress(p.rides.filter((r) => !r.simulated), p.plan, now).streak : 0) },
  { id: 'summits', icon: '🏔️', name: 'King of the mountain', how: 'Ride to the top of Emberwood Peaks 10 times', need: 10, unit: 'summits', have: (p) => p.totals.summits },
  { id: 'stronger', icon: '💪', name: 'Stronger', how: `Raise your FTP ${FTP_GAIN}% above your first one`, need: FTP_GAIN, unit: '%', have: (p) => ftpGain(p) },
  { id: 'everest', icon: '❄️', name: 'Everest', how: 'Climb 29,032 ft in total, the height of Everest', need: 29_032 * M_PER_FT, unit: 'height', have: (p) => p.totals.climbM },
  { id: 'thousand', icon: '🌎', name: 'Thousand miler', how: 'Ride 1,000 miles in total', need: 1000 * M_PER_MILE, unit: 'distance', have: (p) => p.totals.distanceM },
];
export const achievement = (id: AchievementId) => ACHIEVEMENTS.find((a) => a.id === id)!;

/** How much the rider's FTP has grown since the first one on record (%). */
function ftpGain({ ftpHistory }: Profile): number {
  if (!ftpHistory.length) return 0;
  return Math.max(0, (Math.max(...ftpHistory.map((f) => f.ftp)) / ftpHistory[0].ftp - 1) * 100);
}

/** Note what the rider has newly achieved. Once achieved, it stays. */
export function award(p: Profile, now = Date.now()): { profile: Profile; earned: AchievementId[] } {
  // a hair short from rounding is there
  const earned = ACHIEVEMENTS.filter((a) => !p.achievements[a.id] && a.have(p, now) >= a.need - 1e-6).map((a) => a.id);
  if (!earned.length) return { profile: p, earned };
  return { profile: { ...p, achievements: { ...p.achievements, ...Object.fromEntries(earned.map((id) => [id, now])) } }, earned };
}
