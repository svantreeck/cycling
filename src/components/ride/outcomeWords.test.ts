import { RAMP_TEST, WORKOUTS } from '../../game/challenges';
import type { RunOutcome } from '../../store/finishRun';
import { levelUp } from '../../store/rideSession';
import { cheerWords, outcomeWords } from './outcomeWords';

const workout = WORKOUTS.find((w) => w.id === 'wk-thr-3x10')!;
const over = (more: Partial<RunOutcome> = {}): RunOutcome => ({ challenge: workout, result: { passed: true, aborted: false, reason: 'Workout complete. Nice training!' }, xp: 1203, lines: ['Workout bonus: 1203 XP'], oldFtp: 220, ...more });

describe('a workout that is over', () => {
  it('has its XP for a number, and asks how it felt', () => {
    expect(outcomeWords(over())).toMatchObject({ title: 'Workout complete', name: 'Threshold 3×10', xp: '+1,203 XP', ftp: null, reason: null, asks: true });
  });

  it("has neither when it ended early", () => {
    expect(outcomeWords(over({ xp: 0, result: { passed: false, aborted: true, reason: '' } }))).toMatchObject({ title: 'Workout ended early', xp: null, asks: false });
  });
});

describe('a test that is over', () => {
  const test = (newFtp: number, more: Partial<RunOutcome> = {}) => outcomeWords(over({ challenge: RAMP_TEST, result: { passed: true, aborted: false, reason: 'You cracked.', newFtp }, ...more }));

  it('has the FTP for a number, beside the one before, and why', () => {
    expect(test(226)).toMatchObject({ title: 'Test complete', ftp: { watts: 226, was: 'was 220 W' }, reason: 'You cracked.', asks: false, promotion: null });
    expect(test(220).ftp?.was).toBe('the same as before');
  });

  it("keeps quiet about an FTP when it was too early for one", () => {
    expect(outcomeWords(over({ challenge: RAMP_TEST, xp: 0, result: { passed: false, aborted: false, reason: 'Too early.', newFtp: 120 } }))).toMatchObject({ title: 'Test ended early', ftp: null, reason: 'Too early.' });
  });

  it('tells of the promotion at the end of a training block', () => {
    expect(test(226, { promotion: { rank: 2, block: 2 } }).promotion).toEqual({ title: 'Rank II', say: expect.stringContaining('Training block 2 is done') });
  });
});

describe('something to celebrate during a ride', () => {
  it('is the level, its title and what it brings', () => {
    expect(cheerWords(levelUp(14, 15))).toEqual({ title: 'New level', big: '15', aside: 'Climber', say: 'New: Shades, Polka dot kit, Race tires & latex tubes' });
    expect(cheerWords(levelUp(1, 5))).toMatchObject({ big: '5', aside: 'Domestique' });
    expect(cheerWords(levelUp(30, 31))).toEqual({ title: 'New level', big: '31', aside: undefined, say: 'New: Striped socks' });
    // some bring nothing
    expect(cheerWords(levelUp(38, 39))?.say).toBe('Keep going');
  });

  it('is an achievement by name, with its prize', () => {
    expect(cheerWords({ kind: 'earned', ids: ['thousand'] })).toEqual({ title: 'Achievement', big: 'Thousand miler', name: true, say: 'New: Gold chain' });
    expect(cheerWords({ kind: 'earned', ids: ['century', 'summits'] })).toMatchObject({ title: '2 achievements', big: 'King of the mountain' });
  });
});
