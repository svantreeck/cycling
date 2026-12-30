import { Beat } from './beat';

/** the frame rate, minute by minute, on a screen that refreshes `hz` times a second, where a frame takes `took` ms to draw */
function rates(hz: number, took: (n: number) => number, { fast = true, minutes = 1 } = {}) {
  const beat = new Beat(fast);
  const every = 1000 / hz;
  const seen = new Array<number>(minutes).fill(0);
  let last = 0;
  let free = 0;
  for (let i = 1, n = 0; i * every < minutes * 60_000; i++) {
    const now = i * every;
    if (now < free || now - last < beat.ms) continue;
    beat.add(now, now - last);
    last = now;
    free = now + took(n++);
    seen[Math.floor(now / 60_000)]++;
  }
  return seen.map((n) => Math.round(n / 60));
}

it.each([
  [60, 60],
  [120, 120],
  [144, 72],
  [165, 82],
  [240, 120],
])('on a computer with a %s Hz screen, draws %s a second', (hz, fps) => {
  expect(rates(hz, () => 3)).toEqual([fps]);
});

it.each([
  [60, 60],
  [120, 60],
])('on an iPad or iPhone with a %s Hz screen, draws %s', (hz, fps) => {
  expect(rates(hz, () => 3, { fast: false })).toEqual([fps]);
});

it('settles for an even 60 where 120 comes unevenly, and tries again less and less', () => {
  const uneven = rates(120, (n) => (n % 3 ? 6 : 10), { minutes: 8 });
  expect(uneven.every((fps) => fps >= 60 && fps < 65)).toBe(true);
  // tried at the start, after 1 minute, 2 more and 4 more
  expect(uneven.filter((fps) => fps > 60).length).toBe(4);
});

it('stays fast through a hitch now and then', () => {
  expect(rates(240, (n) => (n % 50 ? 5 : 30))[0]).toBeGreaterThan(110);
});

it('is fast again once it can be', () => {
  let n = 0;
  expect(rates(120, () => (n++ < 1000 ? 12 : 4), { minutes: 3 })[2]).toBe(120);
});
