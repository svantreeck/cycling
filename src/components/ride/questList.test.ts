import { tripRoute, type Trip } from '../../game/world/trip';
import { defaultProfile } from '../../store/persistence';
import { newRide } from '../../store/rideSession';
import { questList } from './questList';

const town: Trip = { start: 'town', switched: [] };
const route = tripRoute(town);
const climb = route.segments.find((s) => s.kind === 'climb')!;
const TODAY = '2026-12-30';

function rows(d: number, { quests = {}, records = {}, challenges = [], run = null, runSnap = null, sec = 600 }: { quests?: object; records?: object; challenges?: object[]; run?: object | null; runSnap?: object | null; sec?: number } = {}) {
  const ride = newRide('world', 1, 'town');
  const profile = defaultProfile();
  const s = {
    ride: { ...ride, routeD: d, elapsedSec: sec, challenges, quests: { ...ride.quests, ...quests } },
    run,
    runSnap,
    profile: { ...profile, settings: { ...profile.settings, speedUnit: 'mph' }, segments: records },
  };
  return Object.fromEntries(questList(s as never, TODAY).map((q) => [q.id, q]));
}
const all = (d: number, more = {}) => Object.values(rows(d, more)).map((q) => q.name);
const attempt = (more = {}) => ({ attempt: { id: climb.id, startSec: 500, startD: climb.startM, splits: [0], peakW: 0, joules: 0, ...more } });

describe('the quests in the menu', () => {
  it('are the climb, the next sprint and the loop, near you', () => {
    expect(all(2500)).toEqual([`Conquer ${climb.name}`, 'Sprint: Beach Parade', 'Complete the loop']);
    // the next one once that's behind you
    expect(all(10_000)).toContain('Sprint: Harbor Street');
  });

  it('say how far it is to a climb, how high that goes and what it pays', () => {
    expect(rows(2500)[climb.id]).toEqual({ id: climb.id, name: 'Conquer Cascade Climb', say: expect.stringMatching(/^in 1\.5 mi, \d+ ft up, no time yet$/), xp: '100 XP', state: 'open' });
    const records = { [climb.id]: { count: 3, bestSec: 252, lastDoneOn: TODAY } };
    expect(rows(2500, { records })[climb.id]).toMatchObject({ say: expect.stringContaining('beat 4:12'), xp: '50 XP' });
    records[climb.id].lastDoneOn = '2026-12-29';
    expect(rows(2500, { records })[climb.id]).toMatchObject({ say: expect.stringContaining('best 4:12'), xp: '100 XP' });
  });

  it('say how it goes on a climb, and how it went', () => {
    const half = (climb.startM + climb.endM) / 2;
    const records = { [climb.id]: { count: 3, bestSec: 210 } };
    expect(rows(half, { quests: attempt(), records })[climb.id]).toMatchObject({ say: expect.stringMatching(/^1:40, 5 s ahead, \d+ ft up to go$/), state: 'on' });
    expect(rows(half, { quests: attempt() })[climb.id].say).toMatch(/^1:40, \d+ ft up to go$/);
    expect(rows(half, { quests: attempt({ drafted: true }), records })[climb.id].say).toMatch(/^1:40, \d+ ft up to go$/);
    expect(rows(half)[climb.id]).toMatchObject({ say: "on it now, but its clock isn't running", state: 'on' });
    const done = { segments: [{ id: climb.id, kind: 'climb', sec: 252, xp: 100, best: true, peakW: 0, avgW: 0 }] };
    // this lap's is behind you, and the next lap's is the same climb
    expect(rows(climb.endM + 50, { quests: done })[climb.id]).toMatchObject({ say: 'done in 4:12, your best', state: 'done' });
  });

  it('have the workout first, and keep it once it is done', () => {
    const step = { label: 'Interval 2/2', kind: 'work', durationSec: 240 };
    const run = { adjustable: true, challenge: { name: 'Threshold', xpReward: 90 }, steps: [{ kind: 'warmup', durationSec: 300 }, { kind: 'work', durationSec: 240 }, step, { kind: 'cooldown', durationSec: 300 }] };
    const runSnap = { status: 'running', stepIndex: 2, step, stepRemainingSec: 75.2 };
    expect(Object.values(rows(2500, { run, runSnap }))[0]).toEqual({ id: 'workout', name: 'Threshold', say: 'step 3 of 4, 6:16 to go', xp: '90 XP', state: 'on' });
    expect(rows(2500, { challenges: [{ id: 'ramp-test', passed: true, xp: 150 }] }).workout).toMatchObject({ name: 'Ramp Test', say: 'done', xp: '150 XP', state: 'done' });
    expect(rows(2500, { challenges: [{ id: 'ramp-test', passed: false, xp: 0 }] }).workout).toMatchObject({ say: 'ended early', state: 'open' });
  });

  it('time the loop, against your best one', () => {
    const lap = { lap: { id: route.lap.id, startSec: 0, startD: 0, splits: [0], peakW: 0, joules: 0 } };
    expect(rows(2500, { quests: lap }).loop.say).toMatch(/^\d\.\d mi to go, 10:00$/);
    const records = { [route.laps![0].id]: { count: 1, bestSec: 3000 } };
    expect(rows(2500, { quests: lap, records }).loop.say).toMatch(/^\d\.\d mi to go, 10:00, (\d+ s|\d+:\d\d) (ahead|behind)$/);
    expect(rows(route.laps![0].endM + 100).loop.name).toBe('Loop 2');
  });
});
