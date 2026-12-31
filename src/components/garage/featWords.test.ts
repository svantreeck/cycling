import { achievement, ACHIEVEMENTS } from '../../game/achievements';
import { M_PER_MILE } from '../../units';
import { howFar } from './featWords';

describe('how far along an achievement is', () => {
  it('is in your units', () => {
    expect(howFar(achievement('century'), 42.7 * M_PER_MILE, 'mph')).toEqual(['42', 'of 100 mi']);
    expect(howFar(achievement('century'), 42.7 * M_PER_MILE, 'kmh')).toEqual(['68', 'of 161 km']);
    expect(howFar(achievement('everest'), 4100, 'mph')).toEqual(['13,451', 'of 29,032 ft']);
    expect(howFar(achievement('explorer'), 2, 'mph')).toEqual(['2', 'of 5 lands']);
    expect(howFar(achievement('stronger'), 7.3, 'mph')).toEqual(['7', 'of 10%']);
  });

  it('is never there before it is, nor beyond', () => {
    expect(howFar(achievement('sprinter'), 49.99, 'mph')).toEqual(['49', 'of 50 sprints']);
    for (const a of ACHIEVEMENTS.filter((x) => x.need > 1)) expect(`of ${howFar(a, a.need * 3, 'mph')[0]}`).toBe(howFar(a, 0, 'mph')[1].replace(/%| [a-z]+$/, ''));
  });

  it('has no parts of a single thing', () => {
    expect(howFar(achievement('block'), 0, 'mph')).toEqual(['Not yet', '']);
  });
});
