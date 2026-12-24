import { defaultProfile, migrate, type Profile, type RideSummary } from '../store/persistence';
import { award } from './achievements';
import { climbedM, getRoute } from './routes';
import { addRide, totalsOf } from './totals';

const ride = (over: Partial<RideSummary> = {}): RideSummary => ({
  id: '1', startedAt: 0, durationSec: 3600, kj: 0, avgPower: 0, maxPower: 0, zoneSec: [], xpEarned: 0, challenges: [], distanceM: 10_000, ...over,
});
const seg = (kind: 'climb' | 'sprint') => ({ id: kind, kind, sec: 60, best: false });
const over = (p: Partial<Profile>): Profile => ({ ...defaultProfile(), ...p });

describe('lifetime totals', () => {
  it('add up climbing from the road ridden, lap after lap', () => {
    const r = getRoute('emberwood');
    expect(climbedM(r, 0)).toBe(0);
    expect(climbedM(r, r.lengthM)).toBeCloseTo(r.ascentM, 3);
    expect(climbedM(r, r.lengthM * 2.5)).toBeCloseTo(r.ascentM * 2 + climbedM(r, r.lengthM / 2), 3);
  });

  it('count summits, sprints and routes lapped, but not on the simulator', () => {
    const ember = ride({ route: { id: 'emberwood', laps: 1, waystones: 0, segments: [seg('climb'), seg('sprint')], questXp: 0 } });
    const lake = ride({ route: { id: 'lake', laps: 0, waystones: 0, segments: [seg('climb')], questXp: 0 } });
    expect(totalsOf([ember, ember, lake, { ...ember, simulated: true }])).toMatchObject({ distanceM: 30_000, summits: 2, sprints: 2, lapped: ['emberwood'] });
  });

  it('start from the saved rides, and then keep their own count', () => {
    const saved = { ...defaultProfile(), rides: [ride(), ride()], totals: undefined };
    const p = migrate(saved);
    expect(p.totals.distanceM).toBe(20_000);
    expect(migrate({ ...p, rides: [], totals: addRide(p.totals, ride()) }).totals.distanceM).toBe(30_000);
  });
});

describe('achievements', () => {
  it('are noted once, when they are reached', () => {
    const totals = { ...totalsOf([]), distanceM: 161_000 };
    const { profile, earned } = award(over({ totals }), 5);
    expect(earned).toEqual(['century']);
    expect(profile.achievements).toEqual({ century: 5 });
    expect(award(profile, 9)).toEqual({ profile, earned: [] });
  });

  it('measure FTP from the first one on record, and stay if it drops again', () => {
    const at = (...ftps: number[]) => award(over({ ftp: ftps[ftps.length - 1] ?? 200, ftpHistory: ftps.map((ftp, i) => ({ at: i, ftp })) })).earned;
    expect(at()).toEqual([]);
    expect(at(200, 219)).toEqual([]);
    expect(at(200, 220)).toEqual(['stronger']);
    expect(at(200, 220, 190)).toEqual(['stronger']);
  });

  it('are all out of reach for someone new', () => {
    expect(award(defaultProfile()).earned).toEqual([]);
  });
});
