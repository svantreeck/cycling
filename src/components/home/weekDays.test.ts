import type { ForecastDay } from '../../game/coach';
import { challengeById } from '../../game/challenges';
import type { RideSummary } from '../../store/persistence';
import { weekOf } from './weekDays';

const at = (day: number, hour = 9) => new Date(2026, 11, day, hour).getTime();
const rode = (day: number, tss: number, id?: string) => ({ startedAt: at(day), tss, challenges: id ? [{ id, passed: true, xp: 1 }] : [] }) as unknown as RideSummary;
const ahead = (day: number, id = 'wk-z2-45', more = {}) => ({ at: at(day, 12), suggestion: { kind: 'easy', workout: challengeById(id)!, ...more } }) as unknown as ForecastDay;
const OFFER = { what: 'Endurance 45', much: '45 min' };
const plan = (minutesByDay: number[], more = {}) => ({ goal: 'ftp' as const, minutesByDay, createdAt: 0, ...more });

describe('the week on Home', () => {
  // Wednesday, December 16
  const now = at(16, 18);

  it('goes from Monday to Sunday, with what you rode, what there is today, and what the coach has in mind', () => {
    const days = weekOf({ rides: [rode(1, 20), rode(15, 41, 'wk-ss-2x10')], ahead: [ahead(17), ahead(18, 'wk-z2-60'), ahead(19, 'wk-z2-45', { kind: 'rest' })], offer: OFFER, now });
    expect(days.map((d) => d.name)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(days[1]).toMatchObject({ done: true, what: 'Sweet Spot 2×10', much: '41 TSS' });
    expect(days[2]).toMatchObject({ today: true, done: false, ...OFFER });
    expect(days[4]).toMatchObject({ what: 'Endurance 60', much: '60 min', rest: false });
    expect(days[5]).toMatchObject({ what: 'Rest', rest: true });
  });

  it('names the hardest ride of a day, and adds them all up', () => {
    const [monday] = weekOf({ rides: [rode(14, 10), rode(14, 41, 'wk-ss-2x10'), rode(14, 9)], ahead: [], offer: OFFER, now });
    expect(monday).toMatchObject({ what: 'Sweet Spot 2×10', much: '60 TSS' });
  });

  it('tells a rest from a ride that was left out, and has nothing to say about the days before your first', () => {
    const minutes = [60, 0, 60, 60, 60, 60, 60];
    expect(weekOf({ rides: [rode(1, 20)], plan: plan(minutes), ahead: [], offer: OFFER, now }).slice(0, 2).map((d) => d.what)).toEqual(['Rest', 'No ride']);
    expect(weekOf({ rides: [rode(15, 20)], plan: plan(minutes), ahead: [], offer: OFFER, now }).slice(0, 2).map((d) => d.what)).toEqual(['', 'Free ride']);
    expect(weekOf({ rides: [], ahead: [], offer: OFFER, now }).slice(0, 2).map((d) => d.what)).toEqual(['', '']);
  });

  it('always has some days ahead, also on a Sunday', () => {
    const days = weekOf({ rides: [], ahead: [ahead(21), ahead(22), ahead(23)], offer: null, now: at(20) });
    expect(days.findIndex((d) => d.today)).toBe(3);
    expect(days[3]).toMatchObject({ name: 'Sun', what: 'Rest' });
    expect(days[6]).toMatchObject({ name: 'Wed', what: 'Endurance 45' });
  });

  it('has the event on its day', () => {
    const days = weekOf({ rides: [], plan: plan(Array(7).fill(60), { goal: 'event', eventDate: '2026-12-19' }), ahead: [ahead(19)], offer: OFFER, now });
    expect(days[5]).toMatchObject({ what: 'Your event', rest: false });
  });
});
