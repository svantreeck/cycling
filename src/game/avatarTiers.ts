import { levelProgress, type LevelState } from './xp';

export type CosmeticLayer =
  | 'helmet'
  | 'teamKit'
  | 'aeroHelmet'
  | 'deepWheels'
  | 'polkaDot'
  | 'sunglasses'
  | 'ttBike'
  | 'speedLines'
  | 'goldTrim'
  | 'aura'
  | 'flames'
  | 'wings'
  | 'sparkle';

export interface AvatarTier {
  minLevel: number;
  title: string;
  unlocks: CosmeticLayer[];
  /** kit colors unlocked at this tier */
  kitColors: string[];
  blurb: string;
}

export const AVATAR_TIERS: AvatarTier[] = [
  { minLevel: 1, title: 'Rookie', unlocks: [], kitColors: ['#95a5a6'], blurb: 'A basic bike and a plain kit. You have to start somewhere.' },
  { minLevel: 5, title: 'Domestique', unlocks: ['helmet', 'teamKit'], kitColors: ['#2980b9', '#27ae60'], blurb: 'Team colors and a proper helmet.' },
  { minLevel: 10, title: 'Rouleur', unlocks: ['aeroHelmet', 'deepWheels'], kitColors: ['#c0392b', '#16a085'], blurb: 'Aero helmet and deep-section carbon wheels.' },
  { minLevel: 15, title: 'Climber', unlocks: ['polkaDot', 'sunglasses'], kitColors: ['#ffffff'], blurb: 'Polka-dot kit and shades.' },
  { minLevel: 20, title: 'Sprinter', unlocks: ['ttBike', 'speedLines'], kitColors: ['#2ecc71', '#8e44ad'], blurb: 'Carbon TT bike with a disc wheel.' },
  { minLevel: 30, title: 'Champion', unlocks: ['goldTrim', 'aura'], kitColors: ['#f1c40f'], blurb: 'Gold trim and a glowing aura.' },
  { minLevel: 40, title: 'Legend', unlocks: ['flames', 'wings', 'sparkle'], kitColors: ['#e74c3c', '#111111'], blurb: 'Flame trail, wings and sparkles.' },
  { minLevel: 50, title: 'Grand Tourer', unlocks: [], kitColors: [], blurb: 'Three weeks on the road? You could ride it twice.' },
  { minLevel: 60, title: 'Classics Hero', unlocks: [], kitColors: [], blurb: 'Rain, mud and cobbles only make you smile.' },
  { minLevel: 70, title: 'Hour Record Holder', unlocks: [], kitColors: [], blurb: 'One hour, flat out, and nobody has gone farther.' },
  { minLevel: 80, title: 'Northern Light', unlocks: [], kitColors: [], blurb: 'They look up when you ride by.' },
  { minLevel: 90, title: 'Stargazer', unlocks: [], kitColors: [], blurb: 'The road ran out. You kept going.' },
  { minLevel: 100, title: 'Immortal', unlocks: [], kitColors: [], blurb: 'The top. Every ride from here earns toward a star.' },
];

export function tierFor(level: number): AvatarTier {
  let t = AVATAR_TIERS[0];
  for (const tier of AVATAR_TIERS) if (level >= tier.minLevel) t = tier;
  return t;
}

/** The rider's title, with the stars earned past the top level: "Immortal ★3". */
export function titleFor(levels: LevelState): string {
  const { stars } = levelProgress(levels);
  return tierFor(levels.level).title + (stars ? ` ★${stars > 1 ? stars : ''}` : '');
}

export function unlockedLayers(level: number): Set<CosmeticLayer> {
  const out = new Set<CosmeticLayer>();
  for (const t of AVATAR_TIERS) if (level >= t.minLevel) t.unlocks.forEach((u) => out.add(u));
  return out;
}

export function unlockedKitColors(level: number): string[] {
  return AVATAR_TIERS.filter((t) => level >= t.minLevel).flatMap((t) => t.kitColors);
}

/** Tiers newly reached when going from `from` to `to`. */
export function tiersReached(from: number, to: number): AvatarTier[] {
  return AVATAR_TIERS.filter((t) => t.minLevel > from && t.minLevel <= to);
}
