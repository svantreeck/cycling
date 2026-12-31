import { aheadFailed, AHEAD_KEY, browserName, CRASH_KEY, crashText, lastCrashes, mayBuildAhead, noteAhead, saveCrash, startAgainWith, whatWent, type Crash } from './crashes';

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

it('keeps the last few, the latest first', () => {
  const s = fakeStorage();
  expect(lastCrashes(s)).toEqual([]);
  for (let mb = 1; mb <= 7; mb++) saveCrash({ ...crash, mb }, s);
  expect(lastCrashes(s).map((c) => c.mb)).toEqual([7, 6, 5, 4, 3]);
  expect(lastCrashes(s)[0]).toEqual({ ...crash, mb: 7 });
});

it('still knows the one that was kept before there was a list', () => {
  const s = fakeStorage();
  s.setItem(CRASH_KEY, JSON.stringify({ ...crash, quality: 'high' }));
  // that's what Medium was called then
  const old = { ...crash, quality: 'medium' };
  expect(lastCrashes(s)).toEqual([old]);
  saveCrash(crash, s);
  expect(lastCrashes(s)).toEqual([crash, old]);
});

it('keeps no more than the start of a long reason', () => {
  const s = fakeStorage();
  saveCrash({ ...crash, why: 'x'.repeat(5000) }, s);
  expect(lastCrashes(s)[0].why).toHaveLength(200);
});

it('does without when storage is full, or holds something else', () => {
  const full = fakeStorage(true);
  saveCrash(crash, full);
  expect(lastCrashes(full)).toEqual([]);
  const odd = fakeStorage();
  for (const x of ['{', '3', 'null', '[null, 3]', '{"at":"soon"}']) {
    odd.setItem(CRASH_KEY, x);
    expect(lastCrashes(odd)).toEqual([]);
  }
});

it('says it in a line', () => {
  const text = (c: Crash) => crashText(c).replace(/\s/g, ' ');
  expect(text(crash)).toBe('Dec 26, 2:10 PM: High 67%, about 650 MB, after 15 s. “GPU process gone”');
  expect(text({ ...crash, quality: 'low', share: 1, shownSec: 0, away: true, flat: true })).toBe('Dec 26, 2:10 PM: Low, about 650 MB, after 0 s, in the background, then without 3D. “GPU process gone”');
  expect(text({ ...crash, share: 1, px: [2360, 1640], browser: 'Safari 26.1', shapesMb: 91, beforeMb: 540, rodeM: 9312, from: 'Emberpeak' })).toBe('Dec 26, 2:10 PM: Ultra, 2360 × 1640 px, about 650 MB (91 of it scenery, 540 a minute before), after 15 s, 9.3 km from Emberpeak, Safari 26.1. “GPU process gone”');
  // there's nothing more to say about one that wasn't there yet
  expect(text({ at: crash.at, why: whatWent(new RangeError('no memory')), quality: 'ultra', share: 1, away: false })).toBe('Dec 26, 2:10 PM: Ultra. “no memory”');
});

it('says which browser it was, as far as it lets on', () => {
  const safari = 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';
  expect(browserName(`Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${safari}`)).toBe('Safari 26.1');
  expect(browserName('Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Bluefy/3.7.8')).toBe('Bluefy, Safari 18.6');
  expect(browserName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36')).toBe('Chrome 143');
  expect(browserName('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0')).toBe('Edge 143');
  expect(browserName('Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0')).toBe('Firefox 146');
  expect(browserName('something else')).toBe('something else');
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
