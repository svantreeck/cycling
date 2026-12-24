import { levelProgress, MAX_LEVEL, type LevelState } from './xp';

export interface AvatarTier {
  minLevel: number;
  title: string;
  blurb: string;
}

export const AVATAR_TIERS: AvatarTier[] = [
  { minLevel: 1, title: 'Rookie', blurb: 'A basic bike and a plain kit. You have to start somewhere.' },
  { minLevel: 5, title: 'Domestique', blurb: 'A white bike and a proper helmet.' },
  { minLevel: 10, title: 'Rouleur', blurb: 'Aero helmet and deep-section carbon wheels.' },
  { minLevel: 15, title: 'Climber', blurb: 'Shades, and the polka-dot jersey.' },
  { minLevel: 20, title: 'Sprinter', blurb: 'Carbon TT bike with a disc wheel.' },
  { minLevel: 30, title: 'Champion', blurb: 'Gold trim and a glowing aura.' },
  { minLevel: 40, title: 'Legend', blurb: 'An ember glow, wings, and sparks flying off your wheel.' },
  { minLevel: 50, title: 'Grand Tourer', blurb: 'Three weeks on the road? You could ride it twice.' },
  { minLevel: 60, title: 'Classics Hero', blurb: 'Rain, mud and cobbles only make you smile.' },
  { minLevel: 70, title: 'Hour Record Holder', blurb: 'One hour, flat out, and nobody has gone farther.' },
  { minLevel: 80, title: 'Northern Light', blurb: 'They look up when you ride by.' },
  { minLevel: 90, title: 'Stargazer', blurb: 'The road ran out. You kept going.' },
  { minLevel: 100, title: 'Immortal', blurb: 'The top. Every ride from here earns toward a star.' },
];

export function tierFor(level: number): AvatarTier {
  let t = AVATAR_TIERS[0];
  for (const tier of AVATAR_TIERS) if (level >= tier.minLevel) t = tier;
  return t;
}

/** The rider's title, with a crown at the top level and the stars earned past it: "👑 Immortal ★3". */
export function titleFor(levels: LevelState): string {
  const { stars } = levelProgress(levels);
  return (levels.level >= MAX_LEVEL ? '👑 ' : '') + tierFor(levels.level).title + (stars ? ` ★${stars > 1 ? stars : ''}` : '');
}

/** Tiers newly reached when going from `from` to `to`. */
export function tiersReached(from: number, to: number): AvatarTier[] {
  return AVATAR_TIERS.filter((t) => t.minLevel > from && t.minLevel <= to);
}
