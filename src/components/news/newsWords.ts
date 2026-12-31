/** What's said of new levels, stars and achievements. */
import { achievement } from '../../game/achievements';
import { MAX_LEVEL, type LevelState } from '../../game/xp';
import type { Celebration } from '../../store/rideSession';
import { toNext } from '../garage/levelStops';

export interface NewsBlock {
  title: string;
  big?: number;
  name?: string;
  about?: string;
  /** several at once, each with a few words of its own */
  list?: { name: string; about: string }[];
}

/** One block for each kind of news, the biggest first. */
export function newsBlocks(news: Celebration[], levels: LevelState): NewsBlock[] {
  return [...news].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).map((n): NewsBlock => {
    switch (n.kind) {
      case 'levelUp': {
        const [from, to] = [n.levels[0] - 1, n.levels.at(-1)!];
        const title = n.tiers.at(-1);
        return {
          title: n.levels.length > 1 ? `Up ${n.levels.length} levels` : 'New level',
          big: to,
          name: title?.title,
          about: n.cheaper ? `Levels cost less XP now, so what you've earned so far takes you from level ${from} to ${to}.` : (title?.blurb ?? `${toNext(levels)}.`),
        };
      }
      case 'star':
        return { title: 'New star', big: n.stars, about: `${n.stars === 1 ? 'Your first' : 'One more'} for all you ride past level ${MAX_LEVEL}. ${n.stars === 1 ? 'It shows' : 'They show'} beside your level.` };
      case 'earned': {
        const all = n.ids.map(achievement).map(({ name, how }) => ({ name, about: how }));
        return all.length > 1 ? { title: `${all.length} achievements`, list: all } : { title: 'Achievement', ...all[0] };
      }
    }
  });
}
const ORDER: Celebration['kind'][] = ['levelUp', 'star', 'earned'];
