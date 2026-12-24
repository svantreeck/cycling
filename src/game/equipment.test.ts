import { describe, expect, it } from 'vitest';
import { bikeSetupFor, FULLY_UPGRADED, nextUpgrade, ROOKIE_SETUP, upgradesReached, UPGRADES } from './equipment';
import { steadySpeed, type Rider } from './physics';

const rider: Rider = { heightCm: 177.8, weightKg: 81.65 };
const mph = (ms: number) => (ms * 3.6) / 1.609344;

describe('bike and kit upgrades', () => {
  it('come one at a time, most of them before level 20', () => {
    const levels = UPGRADES.map((u) => u.level);
    expect(levels).toEqual([...new Set(levels)].sort((a, b) => a - b));
    expect(levels.filter((l) => l < 20).length).toBeGreaterThan(levels.length / 2);
    expect(FULLY_UPGRADED).toBe(40);
    expect(bikeSetupFor(100)).toEqual(bikeSetupFor(40));
  });

  it('come no later than they did when each tier brought several, so nobody got slower', () => {
    const were: Record<string, number> = {
      'Clean, lubed chain': 5, 'Road tires': 5, 'Team kit & helmet': 5, 'Bike fit': 10, 'Aero helmet & deep wheels': 10, 'Waxed chain': 15,
      'Race tires & latex tubes': 15, 'TT bike & disc wheel': 20, 'Skinsuit & shoe covers': 30, 'Tubeless race tires': 30,
      'Ceramic bearings & big pulleys': 40, 'Wind-tunnel position': 40,
    };
    for (const u of UPGRADES) expect(u.level).toBeLessThanOrEqual(were[u.name]);
  });

  it('a rookie rides the rookie setup; nothing changes between upgrades', () => {
    expect(bikeSetupFor(1)).toEqual(ROOKIE_SETUP);
    expect(bikeSetupFor(6)).toEqual(bikeSetupFor(5));
  });

  it('every upgrade is faster at the same power than the one before', () => {
    let last = 0;
    for (const level of [1, ...UPGRADES.map((u) => u.level)]) {
      const v = steadySpeed(200, rider, bikeSetupFor(level));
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
    expect(upgradesReached(4, 5).map((u) => u.name)).toEqual(['Team kit & helmet']);
    expect(upgradesReached(5, 6)).toEqual([]);
    expect(upgradesReached(9, 16).map((u) => u.level)).toEqual([10, 12, 15]);
  });

  it('knows which one is next', () => {
    expect(nextUpgrade(5)?.level).toBe(7);
    expect(nextUpgrade(40)).toBeUndefined();
  });
});
