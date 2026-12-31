import { deletingWords, rideName, timedFacts, timedPlaces } from './rideWords';
import { getRoute } from '../../game/routes';
import type { RideRoute } from '../../store/persistence';

const workout = (id: string) => ({ id, passed: true, xp: 100 });
const world = (start: 'town' | 'jade'): RideRoute => ({ id: 'world', trip: { start, switched: [] }, laps: 0, waystones: 0, segments: [], questXp: 0 });

describe('what a ride is called', () => {
  it('goes by its workouts, once each', () => {
    expect(rideName({ challenges: [workout('wk-z2-60')], route: world('jade') })).toBe('Endurance 60');
    expect(rideName({ challenges: [workout('ramp-test'), workout('wk-recovery-30'), workout('ramp-test')] })).toBe('Ramp Test and Recovery Spin');
    expect(rideName({ challenges: [workout('ramp-test'), workout('wk-recovery-30'), workout('tabata')] })).toBe('Ramp Test and 2 more');
  });
  it('or by where it began', () => {
    expect(rideName({ challenges: [], route: world('jade') })).toBe('Jadewater, riding free');
    expect(rideName({ challenges: [workout('no-longer-known')], route: { ...world('town'), id: 'emberwood', trip: undefined } })).toBe('Emberwood Peaks, riding free');
    expect(rideName({ challenges: [] })).toBe('Riding free');
  });
});

describe('where there are times to beat', () => {
  it('in every land, with a whole lap at the end', () => {
    const places = timedPlaces({});
    expect(places.map((p) => p.name)).toEqual(['Silvermere', 'Emberpeak', 'Willow Valley', 'Hollowbrook', 'Jadewater']);
    for (const p of places) expect(p.timed.at(-1)!.kind).toBe('lap');
    expect(places[0].timed.map((s) => s.name).slice(0, -1)).toEqual(['Cascade Climb', 'Beach Parade', 'Harbor Street']);
  });
  it('and on the old routes, but only the times you have there', () => {
    const lake = getRoute('lake');
    const places = timedPlaces({ [lake.segments[0].id]: { count: 2, bestSec: 251 }, [lake.lap.id]: { count: 1 } });
    expect(places).toHaveLength(6);
    expect(places[5]).toMatchObject({ name: 'Silvermere Falls', timed: [lake.segments[0]] });
    expect(places[5].start).toBeUndefined();
  });
});

describe('the words for them', () => {
  const [climb, sprint, , lap] = timedPlaces({})[0].timed;
  it('say how long they are', () => {
    expect(timedFacts(climb, 'mph')).toBe('Climb, 2,313 ft');
    expect(timedFacts(sprint, 'kmh')).toBe('Sprint, 250 m');
    expect(timedFacts(lap, 'mph')).toBe('Lap, 7.3 mi');
  });
  it('and what deleting a time comes to', () => {
    const times = [{ sec: 252 }, { sec: 258.4 }];
    expect(deletingWords(climb, times, 0)).toBe('Delete 4:12? 4:18 becomes your best. Your XP and your rides stay.');
    expect(deletingWords(climb, times, 1)).toBe('Delete 4:18? Your XP and your rides stay.');
    expect(deletingWords(climb, times.slice(1), 0)).toBe('Delete 4:18? Then you have none here. Your XP and your rides stay.');
  });
});
