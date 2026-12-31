import { RAMP_TEST } from '../../game/challenges';
import { tripRoute, type Trip } from '../../game/world/trip';
import type { QuestNotice } from '../../store/rideSlice';
import type { RunOutcome } from '../../store/finishRun';
import { defaultProfile } from '../../store/persistence';
import { newRide } from '../../store/rideSession';
import { cornerOf, countWords, goingWords, mapWords, newsWords, spokenAbout, spokenWords, timedWords, turnWords as turnWordsBy } from './cornerWords';
import { Nearing } from './nearing';

type State = Parameters<typeof cornerOf>[0];
const NOW = 1_800_000_000_000;
const town: Trip = { start: 'town', switched: [] };
const { turns, segments } = tripRoute(town);
const up = turns.find((t) => t.exit.to === 'lakeToMountain')!;
const climb = segments.find((s) => s.kind === 'climb')!;
const sprint = segments.find((s) => s.kind === 'sprint')!;

/** Someone at `d` who rides 10 m/s, whose last reading has only just come. */
function at(d: number, { trip = town, mps = 10, news, attempt = null, best = {}, run, ...more }: { trip?: Trip; mps?: number; news?: object; attempt?: object | null; best?: object; run?: object; sec?: number } = {}): State {
  const ride = newRide('world', NOW, trip.start);
  return {
    ride: { ...ride, trip, routeD: d, elapsedSec: more.sec ?? 600, quests: { ...ride.quests, attempt: attempt as never } },
    virtualKph: mps * 3.6,
    readAt: NOW,
    questFeed: news ? [{ id: 1, at: NOW - 1000, ...news } as QuestNotice] : [],
    run: (run ?? null) as never,
    runSnap: (run ? { undo: null } : null) as never,
    picker: null,
    outcome: null,
    celebrations: [],
    profile: { ...defaultProfile(), segments: best as never },
  };
}
const finish = { kind: 'segmentFinish', segId: sprint.id, segKind: 'sprint', name: sprint.name, sec: 21, xp: 75, best: true, prevBestSec: 21.6, firstToday: true, peakW: 612, kph: 50 };
const timed = (seg = climb) => ({ id: seg.id, startSec: 500, startD: seg.startM, splits: [0], peakW: 0, joules: 0 });

const tested: RunOutcome = { challenge: RAMP_TEST, result: { passed: true, aborted: false, reason: 'You cracked. Nice work.', newFtp: 226 }, xp: 210, lines: [], oldFtp: 220 };

/** as they're for someone who has only just come near it */
const turnWords = (s: State, now: number, unit: 'mph' | 'kmh') => turnWordsBy(s, now, unit, new Nearing());

describe("what's in the corner", () => {
  it('is a small map when nothing goes on', () => {
    expect(cornerOf(at(2500), NOW)).toBe('map');
  });

  it('is the junction from when it can be chosen until the fork is behind you', () => {
    expect(cornerOf(at(up.parts - 210), NOW)).toBe('map');
    expect(cornerOf(at(up.parts - 190), NOW)).toBe('turn');
    expect(cornerOf(at(up.parts + 1), NOW)).toBe('going');
    expect(cornerOf(at(up.forks + 100), NOW)).toBe('map');
  });

  it('is the junction before anything else, then what was finished, then the clock', () => {
    const inClimb = { attempt: timed() };
    expect(cornerOf(at(climb.startM + 50, inClimb), NOW)).toBe('timed');
    expect(cornerOf(at(climb.startM + 50, { ...inClimb, news: finish }), NOW)).toBe('news');
    expect(cornerOf(at(up.parts - 100, { ...inClimb, news: finish }), NOW)).toBe('turn');
  });

  it("says what was finished for six seconds, and that a time doesn't count for four", () => {
    const s = at(2500, { news: finish });
    expect(cornerOf(s, NOW + 4900)).toBe('news');
    expect(cornerOf(s, NOW + 5100)).toBe('map');
    const off = at(2500, { news: { kind: 'segmentCanceled', segId: climb.id, segKind: 'climb', name: climb.name } });
    expect(cornerOf(off, NOW + 2900)).toBe('news');
    expect(cornerOf(off, NOW + 3100)).toBe('map');
    // that a climb has begun is no news: its clock says so
    expect(cornerOf(at(2500, { news: { kind: 'segmentStart', segId: climb.id, segKind: 'climb', name: climb.name } }), NOW)).toBe('map');
  });

  it('counts the last three seconds to a start line, till the reading that starts the clock', () => {
    expect(cornerOf(at(climb.startM - 31), NOW)).toBe('map');
    expect(countWords(at(climb.startM - 29), NOW)).toEqual({ id: climb.id, sec: 3, name: climb.name, say: expect.stringContaining('arch') });
    expect(countWords(at(climb.startM - 29), NOW + 1000)?.sec).toBe(2);
    expect(countWords(at(climb.startM - 5), NOW + 1000)?.sec).toBe(1);
    expect(cornerOf(at(climb.startM - 5), NOW + 1000)).toBe('count');
    expect(countWords(at(sprint.startM - 5, { best: { [sprint.id]: { count: 1, bestSec: 21.5 } } }), NOW)?.say).toBe('Your best 21.5 s');
    // not for someone who's standing just before it
    expect(cornerOf(at(climb.startM - 5, { mps: 0 }), NOW)).toBe('map');
  });

  it('has the steps of a workout instead of the map and the clocks', () => {
    const run = {};
    expect(cornerOf(at(2500, { run }), NOW)).toBe('steps');
    expect(cornerOf(at(climb.startM + 50, { run, attempt: timed() }), NOW)).toBe('steps');
    expect(cornerOf(at(climb.startM - 5, { run }), NOW)).toBe('steps');
    expect(cornerOf(at(2500, { run, news: finish }), NOW)).toBe('news');
    expect(cornerOf(at(up.parts - 100, { run }), NOW)).toBe('turn');
    const undo = { ...at(2500, { run, news: finish }), runSnap: { undo: { to: 'the easy step' } } as never };
    expect(cornerOf(undo, NOW)).toBe('undo');
    // opened up they come before all that, but not before a junction
    const picker = { step: 2 };
    expect(cornerOf({ ...undo, picker }, NOW)).toBe('pick');
    expect(cornerOf({ ...at(up.parts - 100, { run }), picker }, NOW)).toBe('turn');
  });

  it('has the outcome of a workout until it has been answered, but a junction can wait for no one', () => {
    const outcome = tested;
    expect(cornerOf({ ...at(2500, { news: finish }), outcome }, NOW)).toBe('outcome');
    expect(cornerOf({ ...at(up.parts - 100), outcome }, NOW)).toBe('turn');
  });

  it('has a new level once nothing else goes on', () => {
    const celebrations: State['celebrations'] = [{ kind: 'levelUp', levels: [15], tiers: [] }];
    const cheer = (s: State) => cornerOf({ ...s, celebrations }, NOW);
    expect(cheer(at(2500))).toBe('cheer');
    expect(cheer(at(2500, { run: {} }))).toBe('cheer');
    expect(cheer(at(2500, { news: finish }))).toBe('news');
    expect(cheer(at(climb.startM + 50, { attempt: timed() }))).toBe('timed');
    expect(cheer(at(climb.startM - 5))).toBe('count');
    expect(cheer(at(up.parts - 100))).toBe('turn');
    expect(cornerOf({ ...at(2500), celebrations, outcome: tested }, NOW)).toBe('outcome');
  });
});

describe('at a junction', () => {
  it('offers the other way, in seconds, and the way back once it is chosen', () => {
    const s = at(up.parts - 158);
    expect(turnWords(s, NOW, 'mph')).toEqual({ nth: up.nth, side: -1, left: { n: '16', unit: 'sec' }, place: 'Emberpeak', facts: expect.stringMatching(/^\d+\.\d mi, [\d,]+ ft up$/), chosen: false, act: 'to turn left', label: 'Turn left to Emberpeak in 16 seconds' });
    // the seconds go on between two readings
    expect(turnWords(s, NOW + 900, 'mph')?.left).toEqual({ n: '15', unit: 'sec' });
    const chosen = at(up.parts - 158, { trip: { start: 'town', switched: [up.nth] } });
    expect(turnWords(chosen, NOW, 'mph')).toMatchObject({ place: 'Emberpeak', chosen: true, act: 'to stay instead', label: 'Turning left to Emberpeak in 16 seconds. Press to stay instead' });
  });

  it("never says zero, and says how far it is to someone who's nearly stopped", () => {
    expect(turnWords(at(up.parts - 2), NOW, 'mph')?.left).toEqual({ n: '1', unit: 'sec' });
    expect(turnWords(at(up.parts - 61, { mps: 1 }), NOW, 'mph')).toMatchObject({ left: { n: '200', unit: 'ft' }, label: 'Turn left to Emberpeak in 200 feet' });
  });

  it('knows the round that stays by turning off', () => {
    const hills: Trip = { start: 'hills', switched: [] };
    const corner = tripRoute(hills).turns.find((t) => t.usually)!;
    const s = at(corner.parts - 100, { trip: hills });
    expect(turnWords(s, NOW, 'mph')).toMatchObject({ side: 0, place: 'Silvermere', chosen: false, act: 'to go straight on' });
    const on = at(corner.parts - 100, { trip: { start: 'hills', switched: [corner.nth] } });
    expect(turnWords(on, NOW, 'mph')?.act).toMatch(/^to turn (left|right) instead$/);
    expect(goingWords(at(corner.parts + 1, { trip: hills }), NOW)).toEqual({ side: corner.exit.side, how: 'Staying on', name: 'Hollowbrook' });
  });

  it('says which way you are going once it is too late', () => {
    expect(goingWords(at(up.parts + 1), NOW)).toEqual({ side: 0, how: 'Staying on', name: 'Silvermere' });
    expect(goingWords(at(up.parts + 1, { trip: { start: 'town', switched: [up.nth] } }), NOW)).toEqual({ side: -1, how: 'Left to', name: 'Emberpeak' });
    expect(turnWords(at(up.parts + 1), NOW, 'mph')).toBeNull();
  });
});

describe('for a screen reader', () => {
  const s = at(up.parts - 158);
  it('has one thing to say while the seconds run, and another once the rider has chosen', () => {
    expect(spokenAbout(s, NOW + 1400)).toBe(spokenAbout(s, NOW));
    expect(spokenWords(s, NOW, 'mph')).toBe('Turn left to Emberpeak in 16 seconds');
    expect(spokenAbout(at(up.parts - 158, { trip: { start: 'town', switched: [up.nth] } }), NOW)).not.toBe(spokenAbout(s, NOW));
    expect(spokenWords(at(up.parts + 1), NOW, 'mph')).toBe('Staying on Silvermere');
    expect(spokenWords(at(up.parts + 1, { trip: { start: 'town', switched: [up.nth] } }), NOW, 'mph')).toBe('Going left to Emberpeak');
  });

  it('says what was finished, and what begins', () => {
    expect(spokenWords(at(2500, { news: finish }), NOW, 'mph')).toMatch(new RegExp(`^${sprint.name}: 0:21\\.0, New best by 0\\.6 s, \\+75 XP$`));
    expect(spokenWords(at(climb.startM - 29), NOW, 'mph')).toMatch(new RegExp(`^${climb.name} in 3 seconds\\. `));
    expect(spokenWords({ ...at(2500, { news: finish }), outcome: tested }, NOW, 'mph')).toBe('Test complete, Ramp Test, your FTP is 226 watts, +210 XP');
    expect(spokenWords({ ...at(2500), celebrations: [{ kind: 'star', stars: 2 }] }, NOW, 'mph')).toBe('New star: 2. For all you ride past level 100');
    expect(spokenAbout(at(2500), NOW)).toBe('');
    expect(spokenWords(at(2500), NOW, 'mph')).toBe('');
  });
});

describe('on a climb or sprint', () => {
  const best = { [climb.id]: { count: 1, bestSec: 200 } };

  it('says how far ahead of your best you are, and the height that is left', () => {
    const half = at((climb.startM + climb.endM) / 2, { attempt: timed(), best });
    expect(timedWords(half, 'mph', true)).toMatchObject({ kind: 'climb', k: 0.5, gap: { ahead: true, say: '0 s' }, say: expect.stringMatching(/^\d+ ft up to go$/), why: null });
    expect(timedWords({ ...half, ride: { ...half.ride!, elapsedSec: 604 } }, 'mph', true)).toMatchObject({ gap: { ahead: false, say: '4 s' }, ghost: expect.closeTo(0.52, 2) });
    expect(timedWords(half, 'mph', false)?.ghost).toBeNull();
  });

  it("has no gap on a first go, nor in the pacer's draft", () => {
    const first = at(sprint.startM + 100, { attempt: timed(sprint) });
    expect(timedWords(first, 'mph', true)).toMatchObject({ gap: null, ghost: null, note: 'first go', say: expect.stringContaining(`${sprint.name}, `) });
    const drafted = at(climb.startM + 100, { attempt: { ...timed(), drafted: true }, best });
    expect(timedWords(drafted, 'mph', true)).toMatchObject({ gap: null, ghost: null, note: "won't count", why: "In the pacer's draft" });
  });

  it('says how it went', () => {
    expect(newsWords(at(2500, { news: finish }), NOW)).toEqual({ id: 1, title: sprint.name, big: '0:21.0', say: 'New best by 0.6 s', xp: '+75 XP', watts: 612, wattsOf: 'at the most' });
    expect(newsWords(at(2500, { news: { ...finish, best: false, xp: 0 } }), NOW)).toMatchObject({ say: 'Best 21.6 s', xp: null });
    expect(newsWords(at(2500, { news: { ...finish, prevBestSec: undefined } }), NOW)?.say).toBe('First time');
    expect(newsWords(at(2500, { news: { ...finish, drafted: true } }), NOW)?.say).toBe("In the draft, so it won't count");
    expect(newsWords(at(2500, { news: { ...finish, segKind: 'climb', sec: 252 } }), NOW)).toMatchObject({ big: '4:12', watts: null });
    expect(newsWords(at(2500, { news: { kind: 'lap', lap: 2, xp: 60, time: { sec: 1300, best: true, prevBestSec: 1312, avgW: 201 } } }), NOW)).toMatchObject({ title: 'Loop 2', big: '21:40', say: 'New best by 12 s', xp: '+60 XP', watts: 201 });
    expect(newsWords(at(2500, { news: { kind: 'segmentCanceled', segId: climb.id, segKind: 'climb', name: climb.name } }), NOW)).toMatchObject({ off: true, title: 'Timing stopped' });
  });
});

describe('under the map', () => {
  it('says what comes first, a junction or something timed', () => {
    expect(mapWords(at(climb.startM - 183), 'mph')).toBe(`${climb.name} in 600 ft`);
    expect(mapWords(at(up.parts - 215), 'mph')).toBe('Road to Emberpeak in 700 ft');
  });

  it("says so when you joined a climb halfway, and where a link leads", () => {
    expect(mapWords(at(climb.startM + 50), 'mph')).toBe(`On ${climb.name}, not timed`);
    const trip: Trip = { start: 'town', switched: [up.nth] };
    expect(mapWords(at(up.forks + 300, { trip }), 'mph')).toBe('On the way to Emberpeak');
  });
});
