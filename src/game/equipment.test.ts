import { describe, expect, it } from 'vitest';
import { AVATAR_TIERS } from './avatarTiers';
import { bikeSetupFor, ROOKIE_SETUP, upgradesAt, upgradesReached, UPGRADES } from './equipment';
import { steadySpeed, type Rider } from './physics';

const rider: Rider = { heightCm: 177.8, weightKg: 81.65 };
const mph = (ms: number) => (ms * 3.6) / 1.609344;

describe('bike and kit upgrades', () => {
  it('come with the avatar tiers', () => {
    const tierLevels = new Set(AVATAR_TIERS.map((t) => t.minLevel));
    for (const u of UPGRADES) expect(tierLevels.has(u.level)).toBe(true);
    for (const t of AVATAR_TIERS.slice(1)) expect(upgradesAt(t.minLevel).length).toBeGreaterThan(0);
  });

  it('a rookie rides the rookie setup; nothing changes between tiers', () => {
    expect(bikeSetupFor(1)).toEqual(ROOKIE_SETUP);
    expect(bikeSetupFor(4)).toEqual(ROOKIE_SETUP);
    expect(bikeSetupFor(7)).toEqual(bikeSetupFor(5));
  });

  it('every tier is faster at the same power than the one before', () => {
    let last = 0;
    for (const t of AVATAR_TIERS) {
      const v = steadySpeed(200, rider, bikeSetupFor(t.minLevel));
      expect(v).toBeGreaterThan(last);
      last = v;
    }
  });

  it('rookie to legend is a few mph at 200 W', () => {
    const rookie = mph(steadySpeed(200, rider, bikeSetupFor(1)));
    const legend = mph(steadySpeed(200, rider, bikeSetupFor(40)));
    expect(rookie).toBeCloseTo(18.8, 1);
    expect(legend).toBeCloseTo(22.0, 1);
  });

  it('lists the upgrades a level-up brings', () => {
    expect(upgradesReached(4, 5).map((u) => u.level)).toEqual([5, 5, 5]);
    expect(upgradesReached(5, 9)).toEqual([]);
    expect(upgradesReached(9, 21).map((u) => u.level)).toEqual([10, 10, 15, 15, 20]);
  });
});
