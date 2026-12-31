import { pacerWords, type WithPacer } from './pacerWords';

const say = (x: Partial<WithPacer>) => {
  const { big, small, short } = pacerWords({ gap: 1.5, saved: 82, short: 0, slipping: false, waiting: false, ...x }, 'mph');
  return `${big} / ${small}${short ? ' !' : ''}`;
};

describe("the pacer's tag", () => {
  it('says what the draft saves', () => {
    expect(say({})).toBe('In the draft / saving 80 W');
    expect(say({ saved: 1 })).toBe('On the wheel / too slow for a draft');
  });

  it("says how many watts you're short while the gap opens, so it adds up to the pacer's", () => {
    expect(say({ gap: 5, saved: 55, short: 24, slipping: true })).toBe('25 W short / saving 55 W !');
    expect(say({ gap: 15, saved: 0, short: 80, slipping: true })).toBe('80 W short / 49 ft back, no draft !');
    // a few are neither here nor there, and nor are any while they're coming back to you
    expect(say({ short: 6, slipping: true })).toBe('In the draft / saving 80 W');
    expect(say({ gap: 5, saved: 55, short: 24 })).toBe('In the draft / saving 55 W');
  });

  it("says how far back you are, and when you're getting there", () => {
    expect(say({ gap: 8, saved: 30 })).toBe('26 ft back / saving 30 W');
    expect(say({ gap: 8, saved: 30, short: -20 })).toBe('Closing in / saving 30 W');
    expect(say({ gap: 13, saved: 0, short: -20 })).toBe('Closing in / no draft there');
  });

  it("says they're waiting only once you've been dropped, not as you first join them", () => {
    expect(say({ gap: 18, saved: 0, waiting: true })).toBe('Waiting for you / 59 ft ahead');
    expect(say({ gap: 3, waiting: true, slipping: true, short: 80 })).toBe('In the draft / saving 80 W');
  });

  it("says when you're beside or ahead of them", () => {
    expect(say({ gap: -2 })).toBe("Side by side / you're in the wind");
    expect(say({ gap: -14.2 })).toBe("33 ft ahead / you're in the wind");
  });
});
