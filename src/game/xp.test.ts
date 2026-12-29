import { titleFor } from './avatarTiers';
import { addXp, initialLevelState, levelProgress, MAX_LEVEL, ontoThisCurve, rideXp, STAR_XP, xpToNext } from './xp';

describe('xp curve', () => {
  const totalTo = (level: number) => Array.from({ length: level - 1 }, (_, i) => xpToNext(i + 1)).reduce((a, b) => a + b);

  it('grows gently to level 20, steeply to 30, and not after that', () => {
    expect([1, 2, 19, 20, 29, 30, 99].map(xpToNext)).toEqual([250, 350, 2050, 2350, 5050, 5050, 5050]);
  });

  it('at 3,500 XP a week, takes six weeks to level 20, seven months to 40 and 2.3 years to the top', () => {
    expect([20, 40, MAX_LEVEL].map(totalTo)).toEqual([21_850, 109_350, 412_350]);
    expect(totalTo(20) / 3500).toBeCloseTo(6.2, 1);
    expect(totalTo(40) / 3500 / (52 / 12)).toBeCloseTo(7.2, 1);
    expect(totalTo(MAX_LEVEL) / 3500 / 52).toBeCloseTo(2.3, 1);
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

describe('coming from the curve before', () => {
  /** what a level cost until then */
  const before = (level: number) => Math.round(100 * Math.min(level, 20) ** 1.3);

  it('never takes a level away, nor leaves more progress than the next one needs, wherever the rider was', () => {
    let reached = 0;
    for (let level = 1; level < MAX_LEVEL; reached += before(level++))
      for (const xp of [0, before(level) / 2, before(level) - 0.5]) {
        const now = ontoThisCurve({ level, xp, totalXp: reached + xp });
        expect(now.level).toBeGreaterThanOrEqual(level);
        expect(now.totalXp).toBe(reached + xp);
        if (now.level < MAX_LEVEL) expect(now.xp).toBeLessThan(xpToNext(now.level));
      }
  });

  it('moves up to what the lifetime XP is worth, with the progress that gives', () => {
    expect(ontoThisCurve({ level: 13, xp: 1000, totalXp: 21_850 + 300 })).toEqual({ level: 20, xp: 300, totalXp: 22_150 });
  });

  it('keeps level and progress when the lifetime XP is worth no more, or was never counted', () => {
    for (const s of [{ level: 3, xp: 40, totalXp: 386 }, { level: 30, xp: 4000, totalXp: 0 }]) expect(ontoThisCurve(s)).toEqual(s);
    // but progress that covers the next level now counts for it
    expect(ontoThisCurve({ level: 4, xp: 560, totalXp: 0 })).toEqual({ level: 5, xp: 10, totalXp: 0 });
  });

  it('keeps the stars past the top level', () => {
    const top = { level: MAX_LEVEL, xp: 2 * STAR_XP + 5, totalXp: 433_336 + 2 * STAR_XP + 5 };
    expect(ontoThisCurve(top)).toEqual(top);
  });
});
