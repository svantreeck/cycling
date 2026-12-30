import { CRASH_KEY, crashText, lastCrash, saveCrash, startAgainWith, type Crash } from './crashes';

const crash: Crash = { at: new Date(2026, 11, 26, 14, 10).getTime(), by: 'WebGPU', why: 'GPU process gone', quality: 'ultra', share: 0.67, mb: 650, shownSec: 15, away: false };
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
  expect(crashText(crash).replace(/\s/g, ' ')).toBe('Dec 26, 2:10 PM: High 67%, WebGPU, about 650 MB, after 15 s. “GPU process gone”');
});

it('starts again as it was when only the picture stopped, and with less if that comes again soon', () => {
  const min = 60_000;
  expect(startAgainWith('ultra', false, { now: 20 * min })).toBe('ultra');
  expect(startAgainWith('ultra', false, { now: 25 * min, before: 20 * min })).toBe('medium');
  expect(startAgainWith('low', false, { now: 25 * min, before: 20 * min })).toBeNull();
  expect(startAgainWith('ultra', false, { now: 60 * min, before: 20 * min })).toBe('ultra');
});
