import { pacerWords, type WithPacer } from './pacerWords';

const say = (x: Partial<WithPacer>) => pacerWords({ gap: 1.5, saved: 82, short: 0, slipping: false, waiting: false, ...x }, 'mph');

describe('what the readout says about the pacer', () => {
  it('says what the draft saves', () => {
    expect(say({})).toBe('In the draft: saving 80 W');
    expect(say({ saved: 1 })).toBe('On the wheel');
  });

  it("says how many watts you're short while the gap opens, so it adds up to the pacer's", () => {
    expect(say({ gap: 5, saved: 55, short: 24, slipping: true })).toBe('In the draft: saving 55 W · 25 W short');
    expect(say({ gap: 5, saved: 55, short: 24 })).toBe('In the draft: saving 55 W');
    expect(say({ gap: 15, saved: 0, short: 80, slipping: true })).toBe('49 ft back, no draft · 80 W short');
  });

  it("says they're waiting only once you've been dropped, not as you first join them", () => {
    expect(say({ gap: 18, saved: 0, waiting: true })).toBe('Dropped: the pacer is waiting, 59 ft ahead');
    expect(say({ gap: 3, waiting: true, slipping: true, short: 80 })).toBe('In the draft: saving 80 W');
  });

  it("says when you're beside or ahead of them", () => {
    expect(say({ gap: -2 })).toBe('Side by side, in the wind');
    expect(say({ gap: -14.2 })).toBe("You're 33 ft ahead, in the wind");
  });
});
