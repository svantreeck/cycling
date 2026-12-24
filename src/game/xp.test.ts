import { titleFor } from './avatarTiers';
import { addXp, initialLevelState, levelProgress, MAX_LEVEL, rideXp, STAR_XP, xpToNext } from './xp';

describe('xp curve', () => {
  it('grows with level', () => {
    expect(xpToNext(1)).toBe(100);
    expect(xpToNext(2)).toBeGreaterThan(xpToNext(1));
    expect(xpToNext(10)).toBeGreaterThan(xpToNext(9));
  });

  it('costs the same from level 20 on, so level 100 is about 2.4 years at 3,500 XP a week', () => {
    expect(xpToNext(19)).toBeLessThan(xpToNext(20));
    expect(xpToNext(99)).toBe(xpToNext(20));
    const total = Array.from({ length: MAX_LEVEL - 1 }, (_, i) => xpToNext(i + 1)).reduce((a, b) => a + b);
    expect(total / 3500 / 52).toBeCloseTo(2.4, 1);
  });
});

describe('rideXp', () => {
  it('pays ~10 XP/min in Z1 and more in higher zones', () => {
    expect(rideXp(100, 250, 60)).toBeCloseTo(10);
    expect(rideXp(250, 250, 60)).toBeCloseTo(20); // 100% = Z4 (2.0x)
    expect(rideXp(0, 250, 60)).toBe(0);
  });
});

describe('addXp', () => {
  it('levels up across multiple levels', () => {
    const { state, levelsGained } = addXp(initialLevelState(), xpToNext(1) + xpToNext(2) + 10);
    expect(state.level).toBe(3);
    expect(state.xp).toBe(10);
    expect(levelsGained).toEqual([2, 3]);
  });

  it('levels up past every 5th level freely', () => {
    const s = { ...initialLevelState(), level: 5, xp: 0 };
    expect(addXp(s, xpToNext(5) + 10).state).toMatchObject({ level: 6, xp: 10 });
  });

  it('stops at the top level, where XP earns stars by the title', () => {
    const top = addXp({ level: 99, xp: 0, totalXp: 0 }, xpToNext(99) + 10);
    expect(top).toMatchObject({ state: { level: 100, xp: 10 }, levelsGained: [100] });
    expect(titleFor(top.state)).toBe('👑 Immortal');
    const more = addXp(top.state, 2 * STAR_XP);
    expect(more).toMatchObject({ state: { level: 100, xp: 2 * STAR_XP + 10 }, levelsGained: [] });
    expect(levelProgress(more.state)).toEqual({ xp: 10, need: STAR_XP, stars: 2, next: 'star 3' });
    expect(titleFor(more.state)).toBe('👑 Immortal ★2');
    expect(titleFor({ ...top.state, xp: STAR_XP })).toBe('👑 Immortal ★');
  });
});
