import { clampGear, DEFAULT_GEAR, GEAR_COUNT, gearRatio, gradeForGear, MAX_GRADE, MIN_GRADE, simGrade } from './gears';

describe('virtual gears', () => {
  it('gear 12 is the 1:1, flat-road gear', () => {
    expect(DEFAULT_GEAR).toBe(12);
    expect(gearRatio(DEFAULT_GEAR)).toBe(1);
    expect(gradeForGear(DEFAULT_GEAR, 30)).toBe(0);
  });

  it('each shift up covers ~7.5% more road per pedal stroke', () => {
    expect(gearRatio(DEFAULT_GEAR + 1)).toBeCloseTo(1.075, 3);
    expect(gearRatio(DEFAULT_GEAR - 1)).toBeCloseTo(0.9302, 3);
  });

  it('a shift is a clear step: higher gears need a steeper grade, more so at speed', () => {
    const at30 = gradeForGear(DEFAULT_GEAR + 1, 30);
    expect(at30).toBeGreaterThan(0.8); // vs the old flat 0.5% per gear
    expect(gradeForGear(DEFAULT_GEAR + 2, 30)).toBeGreaterThan(at30);
    expect(gradeForGear(DEFAULT_GEAR + 1, 40)).toBeGreaterThan(at30); // spinning out a gear gets harder
    expect(gradeForGear(DEFAULT_GEAR - 1, 30)).toBeLessThan(0);
  });

  it('stays within what the trainer accepts', () => {
    expect(gradeForGear(GEAR_COUNT, 45)).toBe(MAX_GRADE);
    expect(gradeForGear(1, 60)).toBe(MIN_GRADE);
    expect(gradeForGear(DEFAULT_GEAR + 3, 0)).toBeGreaterThan(0); // standing start still feels the gear
  });

  it('clamps to the cassette', () => {
    expect(clampGear(0)).toBe(1);
    expect(clampGear(99)).toBe(GEAR_COUNT);
  });

  it('on a hill in the 1:1 gear, the trainer gets the road gradient times Climb feel', () => {
    expect(simGrade(DEFAULT_GEAR, 20, 8, 0.5)).toBeCloseTo(4, 1);
    expect(simGrade(DEFAULT_GEAR, 20, 8, 1)).toBeCloseTo(8, 1);
    expect(simGrade(DEFAULT_GEAR, 20, -6, 0.5)).toBeCloseTo(-3, 1);
    // flat road: just the gear
    expect(simGrade(16, 25, 0, 0.5)).toBe(gradeForGear(16, 25));
  });

  it('a bigger gear makes the same hill feel steeper, a smaller one easier', () => {
    const hill = (gear: number) => simGrade(gear, 15, 6, 0.5) - simGrade(gear, 15, 0, 0.5);
    expect(hill(16)).toBeGreaterThan(hill(DEFAULT_GEAR));
    expect(hill(8)).toBeLessThan(hill(DEFAULT_GEAR));
  });

  it('stays within what the trainer can do', () => {
    expect(simGrade(GEAR_COUNT, 30, 20, 1)).toBe(MAX_GRADE);
    expect(simGrade(1, 30, -20, 1)).toBe(MIN_GRADE);
  });
});
