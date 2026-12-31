import { blockOf, daysWords, ftpBefore, sayWeek, streakWords, timeOf, withTime } from './planWords';
import type { TrainingPlan } from '../../game/coach';

const DAY = 86_400_000;
/** a Monday, at noon */
const MON = new Date(2026, 7, 31, 12).getTime();
const plan: TrainingPlan = { goal: 'fitness', minutesByDay: [90, 0, 60, 45, 60, 0, 60], createdAt: MON - 21 * DAY };

describe('the time you have on a day', () => {
  it('goes up and down in quarters of an hour, from none to half an hour at once', () => {
    const week = [0, 30, 60, 120, 0, 0, 0];
    expect(withTime(week, 0, 1)).toEqual([30, 30, 60, 120, 0, 0, 0]);
    expect(withTime(week, 1, -1)).toEqual([0, 0, 60, 120, 0, 0, 0]);
    expect(withTime(week, 2, 1)![2]).toBe(75);
  });
  it('and no further', () => {
    expect(withTime([0, 0, 0, 120, 0, 0, 0], 3, 1)).toBeNull();
    expect(withTime([0, 0, 0, 120, 0, 0, 0], 0, -1)).toBeNull();
  });
  it('but there is always a day left to ride', () => {
    expect(withTime([0, 0, 0, 30, 0, 0, 0], 3, -1)).toBeNull();
    expect(withTime([0, 0, 0, 30, 30, 0, 0], 3, -1)).toEqual([0, 0, 0, 0, 30, 0, 0]);
  });
  it('fits in with times that came from elsewhere', () => {
    expect(withTime([0, 0, 50, 0, 0, 0, 0], 2, 1)![2]).toBe(60);
    expect(withTime([0, 0, 50, 0, 0, 0, 0], 2, -1)![2]).toBe(45);
  });
  it('adds up in hours', () => {
    expect([30, 60, 345].map(timeOf)).toEqual(['30 min', '1 h', '5 h 45 min']);
  });
});

describe('the block', () => {
  it('says which week it is, and what is left', () => {
    const { title, weeks, test } = blockOf({ rides: [], promotions: [] }, plan, MON - 7 * DAY);
    expect(title).toBe('Block 1, week 3 of 4');
    expect(weeks.map(sayWeek)).toEqual(['0 of 290 TSS', '0 of 310 TSS', 'this week', 'then an FTP test']);
    expect(test).toBeNull();
  });
  it('asks for its test at the end, until that is passed', () => {
    const friday = MON + 4 * DAY;
    expect(blockOf({ rides: [], promotions: [] }, plan, friday).test).toBe('I');
    const passed = { planCreatedAt: plan.createdAt, block: 1, at: friday, oldFtp: 200, newFtp: 210 };
    expect(blockOf({ rides: [], promotions: [passed] }, plan, friday).test).toBeNull();
  });
});

describe('the streak', () => {
  const week = { tss: 100, target: 380, days: [], streak: 0, thisWeekDone: false };
  it('says what this week takes', () => {
    expect(streakWords(week)).toEqual(['No streak yet', '304 TSS this week to start one']);
    expect(streakWords({ ...week, streak: 3 })).toEqual(['3-week streak', '304 TSS this week to keep it']);
    expect(streakWords({ ...week, streak: 4, thisWeekDone: true })).toEqual(['4-week streak', 'and this week is in']);
  });
});

describe('the FTP before this one', () => {
  const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 18).getTime();
  const now = at(2026, 12, 31);
  it('is the last one that was different', () => {
    const ftpHistory = [{ at: at(2026, 9, 2), ftp: 190 }, { at: at(2026, 10, 31), ftp: 205 }, { at: at(2026, 12, 1), ftp: 220 }, { at: at(2026, 12, 20), ftp: 220 }];
    expect(ftpBefore({ ftp: 220, ftpHistory }, now)).toBe('was 205 on Oct 31');
    expect(ftpBefore({ ftp: 220, ftpHistory: ftpHistory.slice(2) }, now)).toBeNull();
  });
  it('with its year, if that is another one', () => {
    expect(ftpBefore({ ftp: 220, ftpHistory: [{ at: at(2025, 10, 31), ftp: 205 }, { at: now, ftp: 220 }] }, now)).toBe('was 205 on Oct 31, 2025');
  });
});

it('counts the days to an event', () => {
  expect([0, 1, 24].map(daysWords)).toEqual(['Today!', 'Tomorrow', '24 days to go']);
});
