import { challengeById, LIBRARY, RAMP_TEST } from '../../game/challenges';
import { newProfile, type RideSummary } from '../../store/persistence';
import { buildsWords, KINDS, kindOf, LENGTHS, pickKind, pickLength, riddenWords, rungsOf, step, wattsOf } from './ladders';

const w = (id: string) => challengeById(id)!;
const today = w('wk-ss-2x10');
const rode = (id: string, feel: 'easy' | 'right' = 'right'): RideSummary => ({ id, startedAt: Date.now() - 864e5 * 5, durationSec: 2700, kj: 400, avgPower: 150, maxPower: 300, zoneSec: Array(7).fill(0), xpEarned: 0, challenges: [{ id, passed: true, xp: 0, feel }] });

describe('the ladders', () => {
  it('have every workout there is on them, the hardest on top', () => {
    expect(KINDS.flatMap((k) => rungsOf(k.id)).map((x) => x.id).sort()).toEqual(LIBRARY.map((x) => x.id).sort());
    for (const k of KINDS) {
      const rungs = rungsOf(k.id).map((x) => x.workout.rung);
      expect(rungs).toEqual([...rungs].sort((a, b) => b - a));
    }
    expect(kindOf(RAMP_TEST).name).toBe('FTP Test');
  });

  it('can be cut down to what you have time for, and every workout has one length', () => {
    expect(rungsOf('sweetspot', 'short').map((x) => x.id)).toEqual(['wk-ss-2x8']);
    const lengths = LENGTHS.filter((l) => l.value !== 'any');
    for (const k of KINDS) expect(lengths.flatMap((l) => rungsOf(k.id, l.value))).toHaveLength(rungsOf(k.id).length);
  });
});

describe('picking one', () => {
  const p = newProfile();

  it("a kind leads to today's workout, or to what's next for you", () => {
    expect(pickKind(p, today, 'sweetspot', 'any').workout).toBe(today);
    // the first one that isn't a short version, for someone who hasn't ridden any
    expect(pickKind(p, today, 'threshold', 'any').workout.id).toBe('wk-thr-2x10');
    const up = { ...p, rides: [rode('wk-thr-2x10')] };
    expect(pickKind(up, today, 'threshold', 'any').workout.workout.rung).toBe(w('wk-thr-2x10').workout.rung + 1);
    expect(pickKind(p, today, 'ftp', 'any').workout).toBe(RAMP_TEST);
  });

  it("stays close when there's only time for others", () => {
    const short = pickKind(p, today, 'sweetspot', 'short');
    expect(short).toMatchObject({ length: 'short', workout: { id: 'wk-ss-2x8' } });
    const long = pickLength({ workout: today, length: 'any' }, 'long');
    expect(long.workout.id).toBe(rungsOf('sweetspot', 'long').at(-1)!.id);
    // there's no long sprint workout, and what's picked stays that
    expect(rungsOf('sprint', 'long')).toEqual([]);
    expect(pickLength({ workout: w('wk-sprint-6x10'), length: 'any' }, 'long').workout.id).toBe('wk-sprint-6x10');
  });

  it('goes up and down among those that are shown', () => {
    const at = { workout: today, length: 'any' as const };
    expect(step(at, 1)!.workout.rung).toBe(3);
    expect(step(at, -1)!.workout.rung).toBe(1);
    expect(step({ workout: rungsOf('sweetspot')[0], length: 'any' }, 1)).toBeNull();
    expect(step({ workout: w('wk-ss-2x8'), length: 'short' }, 1)).toBeNull();
    // not on the ladder at all
    expect(step({ workout: today, length: 'short' }, 1)).toBeNull();
  });
});

describe('its words', () => {
  it('say how hard it is, what for, and how often it was ridden', () => {
    const kind = (id: string) => KINDS.find((k) => k.id === id)!;
    expect(wattsOf(kind('sweetspot'), 220)).toBe('194 to 207 W');
    expect(wattsOf(kind('anaerobic'), 220)).toBe('From 266 W');
    expect(wattsOf(kind('sprint'), 220)).toBeNull();
    expect(buildsWords(today)).toBe('Builds tempo and threshold');
    expect(buildsWords(w('wk-vo2-5x2'))).toBe('Builds VO₂max');
    expect(buildsWords(w('wk-recovery-30'))).toBe('For the day after a hard one');
    expect([undefined, 1, 2, 5].map((n) => riddenWords(n))).toEqual(['Not ridden yet', 'Ridden once', 'Ridden twice', 'Ridden 5 times']);
  });
});
