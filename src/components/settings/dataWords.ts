import type { Profile } from '../../store/persistence';

/** What a rider's saved data comes to, to tell one backup from another: "19 rides and level 14". */
export function holds({ rides, levels }: Pick<Profile, 'rides' | 'levels'>): string {
  const n = rides.length;
  return `${n ? `${n} ${n === 1 ? 'ride' : 'rides'} and ` : ''}level ${levels.level}`;
}
