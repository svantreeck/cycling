import { zoneFor } from './zones';

/** The top level. XP earned after it counts toward stars. */
export const MAX_LEVEL = 100;
/** Each level costs more than the one before up to here, and the same from here on. */
const FLAT_FROM = 20;
/** XP for each star past the top level: about ten levels' worth */
export const STAR_XP = 50_000;

/**
 * XP needed to go from `level` to `level + 1`. At about 4 hours of riding a week, level 20 takes some two to three
 * months, level 40 ten months, and level 100 about 2.4 years.
 */
export function xpToNext(level: number): number {
  return Math.round(100 * Math.pow(Math.min(level, FLAT_FROM), 1.3));
}

/** Ride XP earned for `dtSec` seconds at `power` watts. ~10 XP/min in Z1, up to 30 XP/min in Z6+. */
export function rideXp(power: number, ftp: number, dtSec: number): number {
  if (power <= 0 || dtSec <= 0) return 0;
  return (zoneFor(power, ftp).xpMultiplier / 6) * dtSec;
}

export interface LevelState {
  level: number;
  /** progress into the current level; at the top level, everything earned since reaching it */
  xp: number;
  /** lifetime XP earned */
  totalXp: number;
}

export const initialLevelState = (): LevelState => ({
  level: 1,
  xp: 0,
  totalXp: 0,
});

/** How far along the rider is to the next level or, at the top level, to the next star. */
export function levelProgress({ level, xp }: LevelState): { xp: number; need: number; stars: number; next: string } {
  if (level < MAX_LEVEL) return { xp, need: xpToNext(level), stars: 0, next: `level ${level + 1}` };
  const stars = Math.floor(xp / STAR_XP);
  return { xp: xp - stars * STAR_XP, need: STAR_XP, stars, next: `star ${stars + 1}` };
}

export interface AddXpResult {
  state: LevelState;
  levelsGained: number[];
}

/** Add XP, advancing as many levels as it covers. */
export function addXp(s: LevelState, amount: number): AddXpResult {
  let { level, xp } = s;
  const levelsGained: number[] = [];
  xp += Math.max(0, amount);
  while (level < MAX_LEVEL && xp >= xpToNext(level)) {
    xp -= xpToNext(level);
    level += 1;
    levelsGained.push(level);
  }
  return { state: { ...s, level, xp, totalXp: s.totalXp + Math.max(0, amount) }, levelsGained };
}
