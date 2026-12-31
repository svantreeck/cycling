import { STAR_XP } from '../../game/xp';
import { levelStops, nextGear, stopName, stopWords, toNext, wayAlong } from './levelStops';

const at = (level: number, xp = 0) => ({ level, xp, totalXp: 0 });
const stop = (level: number, own: number) => levelStops(own).find((s) => s.level === level)!;

describe('the way through the levels', () => {
  it('stops at every title and every upgrade, and at your own level', () => {
    const levels = levelStops(14).map((s) => s.level);
    expect(levels).toEqual([1, 2, 3, 5, 7, 10, 12, 14, 15, 17, 20, 25, 30, 32, 40, 50, 60, 70, 80, 90, 100]);
    expect(levelStops(15).map((s) => s.level)).toEqual(levels.filter((l) => l !== 14));
  });

  it('has you on it as far as you have come toward the next', () => {
    // level 14 takes 1,550 XP, and 15 is a stop
    expect(wayAlong(levelStops(14), at(14, 775))).toBeCloseTo(7.5);
    // from 17 it's three levels to the next one
    expect(wayAlong(levelStops(17), at(17))).toBe(8);
    expect(wayAlong(levelStops(18), at(18))).toBe(9);
    expect(wayAlong(levelStops(100), at(100, 3 * STAR_XP))).toBe(levelStops(100).length - 1);
  });

  it('is named after what each brings', () => {
    expect(stopName(stop(12, 14))).toBe('Waxed chain');
    expect(stopName(stop(14, 14))).toBe('You');
    // a title goes before the upgrade that comes with it
    expect(stopName(stop(15, 14))).toBe('Climber');
  });
});

describe('what is said about a level', () => {
  it('is how far off it is, and what it brings', () => {
    expect(stopWords(stop(15, 14), 14)).toEqual({ when: '1 level to go', name: 'Climber', about: 'Shades, and the polka-dot jersey. Upgrade: Race tires & latex tubes.' });
    expect(stopWords(stop(17, 14), 14)).toEqual({ when: '3 levels to go', name: 'Skinsuit & shoe covers', about: "Every seam smoothed. You'd still be a Climber." });
    expect(stopWords(stop(12, 14), 14)).toEqual({ when: 'Yours, from level', name: 'Waxed chain', about: 'Lower friction than oil, and it stays clean. You were a Rouleur.' });
  });

  it('is your title at your own', () => {
    expect(stopWords(stop(14, 14), 14)).toEqual({ when: "You're here", name: 'Rouleur', about: 'Aero helmet and deep-section carbon wheels. New at this level: Aero road bike.' });
    expect(stopWords(stop(12, 12), 12).about).toBe('Aero helmet and deep-section carbon wheels. Upgrade: Waxed chain. New at this level: Silver chain.');
    // what a new title brings is what its words are about
    expect(stopWords(stop(15, 15), 15).about).toBe('Shades, and the polka-dot jersey. Upgrade: Race tires & latex tubes.');
  });

  it('counts the stars past the last one', () => {
    expect(stopWords(stop(100, 100), 100, 1).about).toBe('The top, and a star past it.');
    expect(stopWords(stop(100, 100), 100, 3).about).toBe('The top, and 3 stars past it.');
    expect(toNext(at(100, 2 * STAR_XP + 37_700))).toBe('12,300 XP to star 3');
    expect(toNext(at(14, 960))).toBe('590 XP to level 15');
  });
});

describe('the next thing to wear', () => {
  it('may be a few levels off', () => {
    expect(nextGear(14)).toEqual({ level: 15, name: 'Shades' });
    expect(nextGear(24)).toEqual({ level: 26, name: 'Visor helmet' });
  });

  it('runs out at the top', () => {
    expect(nextGear(100)).toBeNull();
  });
});
