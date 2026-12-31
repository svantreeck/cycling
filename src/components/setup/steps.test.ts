import { FIRST_SPIN } from '../../game/challenges';
import type { TrainingPlan } from '../../game/coach';
import { newProfile, type Profile } from '../../store/persistence';
import { firstRide, goFrom, rideNow } from './steps';

// a Thursday
const NOW = new Date(2026, 11, 31, 18).getTime();
const THURSDAY = 4;
const HOUR = 60;
const week = (rest?: number): TrainingPlan => ({ goal: 'ftp', minutesByDay: Array.from({ length: 7 }, (_, d) => (d === rest ? 0 : HOUR)), createdAt: NOW });
const rider = (patch: Partial<Profile> = {}): Profile => ({ ...newProfile(), weightKg: 75, ...patch });
const first = (p: Profile, ftp: number | null) => firstRide(p, ftp, 'town', NOW);

describe('the first ride', () => {
  it("is First Spin for who doesn't know their FTP, plan or not", () => {
    for (const plan of [undefined, week(), week(THURSDAY)]) {
      const { day, offer } = first(rider({ plan }), null);
      expect(day).toMatchObject({ off: null, free: false });
      expect(day.workout).toBe(FIRST_SPIN);
      expect(offer.title).toBe(FIRST_SPIN.name);
      expect(offer.why).toMatch(/Ramp Test finds your FTP/);
    }
  });

  it("is a workout from the coach for who does, as it needs no test", () => {
    const { day } = first(rider({ plan: week() }), 250);
    expect(day.off).toBeNull();
    expect(['intro', 'test']).not.toContain(day.suggestion.kind);
  });

  it('waits when the plan has a day off', () => {
    const { day, offer } = first(rider({ plan: week(THURSDAY) }), 250);
    expect(day.off).toBe('rest');
    expect(offer.title).toBe('Rest day');
    expect(offer.why).toMatch(/Next ride: tomorrow/);
  });

  it("changes nothing about the rider until they're done", () => {
    const p = rider({ plan: week() });
    const was = structuredClone(p);
    first(p, 250);
    first(p, null);
    expect(p).toEqual(was);
  });
});

describe('the button that goes on', () => {
  const spin = first(rider(), null).day;
  const off = first(rider({ plan: week(THURSDAY) }), 250).day;
  const go = (step: number, more: Partial<Parameters<typeof goFrom>[1]> = {}) => goFrom(step, { planned: true, conn: 'connected', day: spin, ...more });

  it('says what comes next', () => {
    expect(go(0)).toEqual({ big: 'Next', small: 'your plan' });
    expect(go(1)).toEqual({ big: 'Next', small: 'your trainer' });
    expect(go(2)).toEqual({ big: 'Next', small: 'your first ride' });
  });

  it('leaves the plan and the trainer for later, and says so quietly', () => {
    expect(go(1, { planned: false })).toMatchObject({ big: 'Skip', quiet: true });
    expect(go(2, { conn: 'disconnected' })).toMatchObject({ big: 'Later', quiet: true });
    expect(go(2, { conn: 'lost' })).toMatchObject({ big: 'Later', quiet: true });
    expect(go(2, { conn: 'connecting' })).toMatchObject({ busy: true });
  });

  it('starts the ride only with a trainer, on a day for riding', () => {
    expect(go(3)).toEqual({ big: 'Start', small: FIRST_SPIN.name });
    expect(go(3, { conn: 'disconnected' })).toMatchObject({ big: 'Done' });
    expect(go(3, { day: off })).toMatchObject({ big: 'Done' });
    expect(rideNow('connected', spin)).toBe(true);
    expect(rideNow('connected', off)).toBe(false);
  });
});
