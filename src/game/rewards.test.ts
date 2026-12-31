import { challengeById, LIBRARY } from './challenges';
import { challengeReward, promotionXp, worth } from './rewards';

const ramp = challengeById('ramp-test')!; // 150 XP
const pass = { passed: true, aborted: false, reason: '' };

describe('challengeReward: the ramp test', () => {
  it('pays full on first completion, 25% on repeats', () => {
    expect(challengeReward({ challenge: ramp, result: pass, previousCompletions: 0, isBonus: false, oldFtp: 200 }).xp).toBe(150);
    expect(challengeReward({ challenge: ramp, result: pass, previousCompletions: 2, isBonus: false, oldFtp: 200 }).xp).toBe(38);
  });

  it("applies the today's-ride bonus", () => {
    expect(challengeReward({ challenge: ramp, result: pass, previousCompletions: 0, isBonus: true, oldFtp: 200 }).xp).toBe(225);
  });

  it('pays nothing on failure', () => {
    expect(challengeReward({ challenge: ramp, result: { ...pass, passed: false }, previousCompletions: 0, isBonus: false, oldFtp: 200 }).xp).toBe(0);
  });

  it('adds capped FTP-gain bonus for ramp tests', () => {
    const r = challengeReward({ challenge: ramp, result: { ...pass, newFtp: 210 }, previousCompletions: 1, isBonus: false, oldFtp: 200 });
    expect(r.xp).toBe(Math.round(150 * 0.25) + 100);
    const big = challengeReward({ challenge: ramp, result: { ...pass, newFtp: 300 }, previousCompletions: 1, isBonus: false, oldFtp: 200 });
    expect(big.xp).toBe(Math.round(150 * 0.25) + 300);
  });
});

describe("what a workout says it's worth", () => {
  it("is what it pays once it's done", () => {
    for (const challenge of LIBRARY) {
      for (const previousCompletions of [0, 3]) {
        for (const isBonus of [false, true]) {
          expect(worth(challenge, { previousCompletions, isBonus }), challenge.name).toBe(challengeReward({ challenge, result: pass, previousCompletions, isBonus, oldFtp: 200 }).xp);
        }
      }
    }
  });
});

describe('promotionXp', () => {
  it('grows with rank', () => {
    expect(promotionXp(1)).toBe(300);
    expect(promotionXp(3)).toBe(500);
  });
});

describe('workout rewards', () => {
  const z2 = challengeById('wk-z2-60')!;
  it('pays full XP on every completion', () => {
    expect(challengeReward({ challenge: z2, result: pass, previousCompletions: 0, isBonus: false, oldFtp: 200 }).xp).toBe(z2.xpReward);
    expect(challengeReward({ challenge: z2, result: pass, previousCompletions: 9, isBonus: false, oldFtp: 200 }).xp).toBe(z2.xpReward);
  });
  it("pays half as much again on today's ride, first time or not", () => {
    for (const previousCompletions of [0, 9]) {
      const r = challengeReward({ challenge: z2, result: pass, previousCompletions, isBonus: true, oldFtp: 200 });
      expect(r.xp).toBe(Math.round(z2.xpReward * 1.5));
      expect(r.lines).toHaveLength(2);
    }
    expect(challengeReward({ challenge: z2, result: { ...pass, passed: false }, previousCompletions: 0, isBonus: true, oldFtp: 200 }).xp).toBe(0);
  });
  it('pays nothing when ended early', () => {
    expect(challengeReward({ challenge: z2, result: { ...pass, passed: false, aborted: true }, previousCompletions: 0, isBonus: false, oldFtp: 200 }).xp).toBe(0);
  });
});
