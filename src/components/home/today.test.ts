import { FIRST_SPIN, RAMP_TEST, challengeById } from '../../game/challenges';
import { forecastDays } from '../../game/coach';
import { newProfile, type Profile, type RideSummary } from '../../store/persistence';
import { goFor, workoutOffer, type Bike } from './offers';
import { betterStart, dayFor, kindsOf, ladderOf, nextRide, offerFor } from './today';

const DAY = 864e5;
// a Thursday
const NOW = new Date(2026, 11, 31, 18).getTime();
const HOUR = 60;
const ride = (daysAgo: number, tss: number, more: Partial<RideSummary> = {}): RideSummary => {
  const sec = tss * 60;
  return { id: `r${daysAgo}`, startedAt: NOW - daysAgo * DAY - 36e5, durationSec: sec, kj: 500, avgPower: 150, maxPower: 300, zoneSec: [0, sec, 0, 0, 0, 0, 0], xpEarned: tss * 5, challenges: [], tss, distanceM: 20_000, ...more };
};
/** up the mountain, so that a workout is what the coach has in mind */
const CLIMBED = { route: { id: 'world' as const, trip: { start: 'mountain' as const, switched: [] }, laps: 0, waystones: 0, questXp: 0, segments: [{ id: 'world:emberwood-2:emberpeak', kind: 'climb' as const, sec: 1500, best: true, avgW: 200 }] } };

const rider = (patch: Partial<Profile> = {}): Profile => ({
  ...newProfile(),
  ftp: 220,
  ftpHistory: [{ at: NOW - 9 * DAY, ftp: 220 }],
  plan: { goal: 'ftp', minutesByDay: Array(7).fill(HOUR), createdAt: NOW - 10 * DAY },
  rides: [ride(13, 44), ride(9, 44), ride(5, 60, CLIMBED), ride(3, 44), ride(2, 44)],
  ...patch,
});
const BIKE: Bike = { conn: 'connected', name: 'KICKR CORE', bluetooth: true };
const offered = (p: Profile, pick: Parameters<typeof dayFor>[1] = null, start = 'town' as const) => {
  const day = dayFor(p, pick, NOW);
  return { day, offer: offerFor(day, p, { start, ahead: forecastDays(p, 6, NOW), now: NOW }) };
};

describe('what Home offers', () => {
  it("is the coach's workout, with what it pays today", () => {
    const { day, offer } = offered(rider());
    expect(day).toMatchObject({ off: null, free: false, swapped: false, bonus: true });
    expect(offer.title).toBe(day.workout.name);
    expect(offer.facts).toEqual([expect.stringMatching(/ min$/), `${day.workout.workout.tss} TSS`, `+${Math.round(day.workout.xpReward * 1.5)} XP today`]);
    expect(offer.steps).toBe(day.workout.steps);
  });

  it('can be another workout, and then says what that one is about', () => {
    const { day } = offered(rider());
    const harder = ladderOf(day.workout).harder!;
    const { day: now, offer } = offered(rider(), { suggestionId: day.suggestion.workout.id, workoutId: harder.id });
    expect(now.swapped).toBe(true);
    expect(offer).toMatchObject({ title: harder.name, why: harder.description });
  });

  it('forgets what was picked once the coach has something else in mind', () => {
    const { day } = offered(rider(), { suggestionId: 'wk-of-yesterday', workoutId: 'wk-vo2-5x2' });
    expect(day.swapped).toBe(false);
  });

  it('is the mountain when it has been a week, with its hills', () => {
    const p = rider({ rides: [ride(13, 44), ride(9, 44), ride(3, 44)] });
    const { day, offer } = offered(p, null);
    expect(day.free).toBe(true);
    expect(kindsOf(day)).toEqual({ work: 'Workout', free: 'Mountain day' });
    // from another start it says where to go instead
    expect(betterStart(day, 'town')).toBe('mountain');
    expect(betterStart(day, 'mountain')).toBeNull();
    expect(offer.title).toBe('Silvermere, riding free');
    expect(offer.facts).toEqual([expect.stringMatching(/ (km|mi)$/), expect.stringMatching(/ up$/)]);
  });

  it('says the day is done, what it came to, and what is next', () => {
    const p = rider();
    p.rides = [...p.rides, ride(0, 41, { durationSec: 44 * 60, challenges: [{ id: 'wk-ss-2x10', passed: true, xp: 123 }] })];
    const { day, offer } = offered(p);
    expect(day.off).toBe('done');
    expect(offer).toMatchObject({ title: 'Done for today', facts: ['44 min', '41 TSS', '+205 XP'], news: true });
    expect(offer.why).toMatch(/Next ride: tomorrow, /);
    expect(offer.steps).toBe(challengeById('wk-ss-2x10')!.steps);
    expect(kindsOf(day)).toEqual({ work: 'Done', free: 'Free ride' });
  });

  it('is a day off when the plan says so, and nothing keeps you from riding', () => {
    const minutesByDay = Array(7).fill(HOUR);
    minutesByDay[4] = 0;
    const p = rider({ plan: { goal: 'ftp', minutesByDay, createdAt: NOW - 10 * DAY } });
    const { day, offer } = offered(p);
    expect(day.off).toBe('rest');
    expect(offer).toMatchObject({ title: 'Rest day', news: true });
    const anyway = { workout: day.suggestion.workout, start: 'town' as const, anyway: true };
    expect(goFor(anyway, BIKE, null)).toMatchObject({ big: 'Ride', small: 'anyway, 30 easy minutes', does: 'start', quiet: true });
    // the window that connects a trainer goes on to start it
    expect(goFor(anyway, { ...BIKE, conn: 'disconnected' }, null)).toMatchObject({ big: 'Ride', does: 'devices' });
  });

  it('is the event on its day', () => {
    const p = rider({ plan: { goal: 'event', eventDate: '2026-12-31', minutesByDay: Array(7).fill(HOUR), createdAt: NOW - 10 * DAY } });
    expect(offered(p).offer.title).toBe('Event day');
  });

  it('begins with the First Spin, and then the test', () => {
    const { day, offer } = offered(rider({ rides: [], ftpHistory: [], plan: undefined }));
    expect(day.workout.id).toBe(FIRST_SPIN.id);
    expect(offer.title).toBe('First Spin');
    expect(ladderOf(day.workout)).toMatchObject({ at: '1st', of: 'ride', easier: null, harder: { id: RAMP_TEST.id } });
    expect(ladderOf(RAMP_TEST)).toMatchObject({ at: 'FTP', of: 'test' });
  });
});

describe('the next ride', () => {
  it('is named by its day', () => {
    const minutesByDay = Array(7).fill(0);
    minutesByDay[6] = HOUR;
    const p = rider({ plan: { goal: 'fitness', minutesByDay, createdAt: NOW - 10 * DAY } });
    expect(nextRide(forecastDays(p, 6, NOW), NOW)).toBe('Next ride: Saturday, Emberpeak, riding free.');
    const climbed = { ...p, rides: [ride(0.5, 60, CLIMBED)] };
    expect(nextRide(forecastDays(climbed, 6, NOW), NOW)).toMatch(/^Next ride: Saturday, .+, \d+ min\.$/);
    expect(nextRide([], NOW)).toBe('The coach picks your next ride tomorrow.');
  });
});

describe('a workout in the big block', () => {
  it('says what it brings, which for a test is less the second time', () => {
    const facts = (count: number, bonus = false) => workoutOffer(RAMP_TEST, '', { completed: { [RAMP_TEST.id]: { count, attempts: count } } }, bonus).facts;
    // it ends when you do, so there's no training load to it
    expect(facts(0)).toEqual([expect.stringMatching(/min/), '+150 XP']);
    expect(facts(1)[1]).toBe('+38 XP');
    expect(facts(1, true)[1]).toBe('+57 XP today');
  });
});

describe('the big button', () => {
  const workout = challengeById('wk-ss-2x10')!;
  const go = (bike: Partial<Bike>, ride: 'free' | 'workout' | null = null, what: typeof workout | null = workout) => goFor({ workout: what, start: 'jade' }, { ...BIKE, ...bike }, ride);

  it('starts when there is a trainer', () => {
    expect(go({})).toEqual({ big: 'Start', small: 'from Jadewater', does: 'start' });
  });

  it('connects the trainer from last time, or any', () => {
    expect(go({ conn: 'disconnected' })).toEqual({ big: 'Connect', small: 'KICKR CORE, to start', does: 'connect' });
    expect(go({ conn: 'disconnected', name: undefined })).toEqual({ big: 'Connect', small: 'a trainer, to start', does: 'devices' });
    // without Bluetooth the window says what to do about that
    expect(go({ conn: 'disconnected', bluetooth: false }).does).toBe('devices');
    expect(go({ conn: 'disconnected', looking: 'Looking for KICKR CORE…' })).toMatchObject({ small: 'Looking for KICKR CORE…', does: 'connect' });
    expect(go({ conn: 'connecting' })).toMatchObject({ big: 'Connecting', busy: true });
    expect(go({ conn: 'lost' })).toMatchObject({ big: 'Reconnect', does: 'connect' });
  });

  it('leads back to a ride that is on, or starts the workout in it', () => {
    expect(go({}, 'workout')).toEqual({ big: 'Back', small: 'to your ride', does: 'back' });
    expect(go({}, 'free')).toEqual({ big: 'Start', small: 'in this ride', does: 'start' });
    expect(go({}, 'free', null).does).toBe('back');
  });
});
