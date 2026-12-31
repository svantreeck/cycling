import { aheadFailed, AHEAD_KEY, CRASH_KEY, crashText, lastCrash, mayBuildAhead, noteAhead, saveCrash, startAgainWith, type Crash } from './crashes';

const crash: Crash = { at: new Date(2026, 11, 26, 14, 10).getTime(), why: 'GPU process gone', quality: 'ultra', share: 0.67, mb: 650, shownSec: 15, away: false };
function fakeStorage(full = false) {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { if (full) throw new Error('full'); kept.set(k, v); } } as unknown as Storage;
}

it('starts again a level lower each time, then does without', () => {
  expect(startAgainWith('ultra', false)).toBe('medium');
  expect(startAgainWith('medium', false)).toBe('low');
  expect(startAgainWith('low', false)).toBeNull();
});

it('gives up nothing for a page that was in the background', () => {
  for (const q of ['ultra', 'medium', 'low'] as const) expect(startAgainWith(q, true)).toBe(q);
});

it('keeps the last one', () => {
  const s = fakeStorage();
  expect(lastCrash(s)).toBeNull();
  saveCrash({ ...crash, mb: 1 }, s);
  saveCrash(crash, s);
  expect(lastCrash(s)).toEqual(crash);
});

it('does without when storage is full, or holds something else', () => {
  const full = fakeStorage(true);
  saveCrash(crash, full);
  expect(lastCrash(full)).toBeNull();
  const odd = fakeStorage();
  for (const x of ['{', '3', '{"at":"soon"}']) {
    odd.setItem(CRASH_KEY, x);
    expect(lastCrash(odd)).toBeNull();
  }
});

it('says it in a line', () => {
  expect(crashText(crash).replace(/\s/g, ' ')).toBe('Dec 26, 2:10 PM: High 67%, about 650 MB, after 15 s. “GPU process gone”');
});

it('starts again as it was when only the picture stopped, and with less if that comes again soon', () => {
  const min = 60_000;
  expect(startAgainWith('ultra', false, { now: 20 * min })).toBe('ultra');
  expect(startAgainWith('ultra', false, { now: 25 * min, before: 20 * min })).toBe('medium');
  expect(startAgainWith('low', false, { now: 25 * min, before: 20 * min })).toBeNull();
  expect(startAgainWith('ultra', false, { now: 60 * min, before: 20 * min })).toBe('ultra');
});

describe('building the world before there is a ride', () => {
  const HOUR = 60 * 60_000;
  const now = 1000 * HOUR;

  it('may go on as long as nothing goes wrong', () => {
    const s = fakeStorage();
    for (let i = 0; i < 3; i++) {
      expect(mayBuildAhead(now, s)).toBe(true);
      noteAhead(true, s);
      noteAhead(false, s);
    }
  });

  it('is left alone for a day if the page never came through it, and for longer each time', () => {
    const s = fakeStorage();
    noteAhead(true, s);
    expect(mayBuildAhead(now, s)).toBe(false);
    // it isn't held against it again each time the app is opened
    expect(mayBuildAhead(now + 23 * HOUR, s)).toBe(false);
    expect(mayBuildAhead(now + 25 * HOUR, s)).toBe(true);
    noteAhead(true, s);
    expect(mayBuildAhead(now + 26 * HOUR, s)).toBe(false);
    expect(mayBuildAhead(now + 73 * HOUR, s)).toBe(false);
    expect(mayBuildAhead(now + 75 * HOUR, s)).toBe(true);
  });

  it('is left alone too if the graphics card was lost over it', () => {
    const s = fakeStorage();
    noteAhead(true, s);
    aheadFailed(now, s);
    expect(mayBuildAhead(now + HOUR, s)).toBe(false);
    expect(mayBuildAhead(now + 25 * HOUR, s)).toBe(true);
  });

  it('goes on where nothing can be kept, or something else was', () => {
    const full = fakeStorage(true);
    noteAhead(true, full);
    expect(mayBuildAhead(now, full)).toBe(true);
    const odd = fakeStorage();
    odd.setItem(AHEAD_KEY, '{"failed":"often"}');
    expect(mayBuildAhead(now, odd)).toBe(true);
  });
});
