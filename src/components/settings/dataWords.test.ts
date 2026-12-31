import { defaultProfile, type Profile } from '../../store/persistence';
import { holds } from './dataWords';

describe('what a backup holds', () => {
  const rider = (rides: number, level: number): Profile => ({ ...defaultProfile(), rides: Array(rides).fill({}), levels: { ...defaultProfile().levels, level } });

  it('is told by its rides and the level', () => {
    expect(holds(rider(19, 14))).toBe('19 rides and level 14');
    expect(holds(rider(1, 2))).toBe('1 ride and level 2');
    expect(holds(rider(0, 1))).toBe('level 1');
  });
});
