/** The way from Rookie to Immortal: the levels that bring a title or a bike upgrade, and what's said about each. */
import { AVATAR_TIERS, tierFor, type AvatarTier } from '../../game/avatarTiers';
import { UPGRADES, type Upgrade } from '../../game/equipment';
import { gearReached, partName } from '../../game/look';
import { levelProgress, MAX_LEVEL, type LevelState } from '../../game/xp';

export interface Stop {
  level: number;
  title?: AvatarTier;
  upgrade?: Upgrade;
  /** the rider's own level, which is among them whatever it brings */
  you?: boolean;
}

export function levelStops(own: number): Stop[] {
  const levels = new Set([...AVATAR_TIERS.map((t) => t.minLevel), ...UPGRADES.map((u) => u.level), own]);
  return [...levels]
    .sort((a, b) => a - b)
    .map((level) => ({ level, title: AVATAR_TIERS.find((t) => t.minLevel === level), upgrade: UPGRADES.find((u) => u.level === level), ...(level === own && { you: true }) }));
}

/** How far along them the rider is: 2.4 is on the way from the third to the fourth. */
export function wayAlong(stops: Stop[], levels: LevelState): number {
  const at = stops.findIndex((s) => s.you);
  const next = stops[at + 1];
  if (!next) return at;
  const { xp, need } = levelProgress(levels);
  return at + Math.min(1, xp / need) / (next.level - levels.level);
}

/** what's on the line under it */
export const stopName = ({ you, title, upgrade }: Stop) => (you ? 'You' : (title?.title ?? upgrade!.name));

/** The big words for a stop: when it is, the rider's title or what's new, and what that means. */
export function stopWords({ level, title, upgrade, you }: Stop, own: number, stars = 0): { when: string; name: string; about: string } {
  const toGo = level - own;
  const when = you ? "You're here" : toGo > 0 ? `${toGo} ${toGo === 1 ? 'level' : 'levels'} to go` : 'Yours, from level';
  const rank = title ?? tierFor(level);
  if (!title && !you) return { when, name: upgrade!.name, about: `${upgrade!.blurb} ${toGo > 0 ? "You'd still be" : 'You were'} a ${rank.title}.` };
  const about = [stars ? `The top, and ${stars === 1 ? 'a star' : `${stars} stars`} past it.` : rank.blurb];
  if (upgrade) about.push(`Upgrade: ${upgrade.name}.`);
  // what a title brings is what it's about
  const gear = you && !title ? gearReached(level - 1, level) : [];
  if (gear.length) about.push(`New at this level: ${gear.map(({ slot, option }) => partName(slot, option)).join(', ')}.`);
  return { when, name: rank.title, about: about.join(' ') };
}

/** "590 XP to level 15", or past the last one "12,300 XP to star 3". */
export function toNext(levels: LevelState): string {
  const { xp, need, next } = levelProgress(levels);
  return `${Math.max(0, Math.ceil(need - xp)).toLocaleString('en-US')} XP to ${next}`;
}

/** The next thing to wear, and the level that brings it. */
export function nextGear(own: number): { level: number; name: string } | null {
  for (let level = own + 1; level <= MAX_LEVEL; level++) {
    const [first] = gearReached(level - 1, level);
    if (first) return { level, name: partName(first.slot, first.option) };
  }
  return null;
}
