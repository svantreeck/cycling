import { defaultProfile } from '../../store/persistence';
import { speedAtFtp, speedGain, speedWords } from './speedWords';

const rider = (level: number) => {
  const p = defaultProfile();
  return { ...p, ftp: 220, levels: { level, xp: 0, totalXp: 0 }, settings: { ...p.settings, speedUnit: 'mph' as const } };
};

describe('what a level is worth on the road', () => {
  it('is more speed for the same watts', () => {
    const p = rider(14);
    expect(speedAtFtp(p, 15)).toBeGreaterThan(speedAtFtp(p, 14));
    expect(speedWords(p, 14)).toEqual([speedAtFtp(p, 14).toFixed(1), 'mph at your FTP', 'where you are now']);
    expect(speedWords(p, 15)[2]).toMatch(/^\+0\.\d for the same 220 W$/);
    expect(speedWords(p, 1)[2]).toMatch(/^you've gained \d\.\d since$/);
  });

  it('shows gains of a few hundredths too', () => {
    expect(speedWords(rider(30), 32)[2]).toMatch(/^\+0\.0\d for the same 220 W$/);
    expect(speedGain(rider(32), 31, 32)).toMatch(/^\+0\.0\d mph at your FTP \(220 W\)$/);
  });

  it('is none after the last upgrade', () => {
    expect(speedWords(rider(40), 50)[2]).toBe('no more than now');
    expect(speedWords(rider(60), 50)[2]).toBe('no more than now');
  });
});
