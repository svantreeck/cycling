import { vi } from 'vitest';
import { hasTrack, saveTrack, TRACKS_KEY } from '../strava/track';
import { STORAGE_KEY, defaultProfile, newProfile, importProfile, migrate, readProfile, saveProfile, storageProtected, UNREADABLE_PREFIX, unreadableCopy } from './persistence';

class MemStorage {
  m = new Map<string, string>();
  /** characters it can hold */
  constructor(private room = Infinity) {}
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    const others = [...this.m].reduce((n, [key, val]) => n + (key === k ? 0 : val.length), 0);
    if (others + v.length > this.room) throw new DOMException('full', 'QuotaExceededError');
    this.m.set(k, v);
  }
}

describe('persistence', () => {
  it('round-trips a profile', () => {
    const st = new MemStorage() as unknown as Storage;
    const p = { ...defaultProfile(), ftp: 275 };
    p.levels.level = 7;
    saveProfile(p, st);
    expect(readProfile(st).profile).toEqual(p);
  });

  it('fills missing fields from defaults and survives garbage', () => {
    const st = new MemStorage() as unknown as Storage;
    st.setItem(STORAGE_KEY, JSON.stringify({ ftp: 300, levels: { level: 3 } }));
    const p = readProfile(st).profile;
    expect(p.ftp).toBe(300);
    expect(p.levels.level).toBe(3);
    expect(p.levels.totalXp).toBe(0);
    st.setItem(STORAGE_KEY, '{not json');
    expect(readProfile(st).profile).toEqual(newProfile());
  });

  it("profiles saved before height and weight get 5'10\", 180 lb and imperial units", () => {
    const old = migrate({ name: 'Old', ftp: 250, settings: { onboarded: true, speedUnit: 'mph' } });
    expect(old).toMatchObject({ heightCm: 177.8, weightKg: 81.65, settings: { onboarded: true, speedUnit: 'mph', bodyUnit: 'imperial', climbFeel: 0.5, graphics: 'auto', sky: 'dusk' } });
  });

  it.each(['auto', 'low', 'medium', 'high', 'ultra'])('keeps %s graphics', (graphics) => {
    expect(migrate({ ...defaultProfile(), settings: { graphics } }).settings.graphics).toBe(graphics);
  });

  it.each(['flow', 'low', 'heli', 'tv'])('loads what was saved with the %s camera, when there was more than one, and forgets that', (camera) => {
    const { settings } = migrate({ ...defaultProfile(), settings: { ...defaultProfile().settings, climbFeel: 0.75, camera } });
    expect(settings).toEqual({ ...defaultProfile().settings, climbFeel: 0.75 });
  });

  it('ride settings default to 50% climb feel, auto graphics and a dusk sky, and bad values fall back', () => {
    expect(defaultProfile().settings).toMatchObject({ climbFeel: 0.5, graphics: 'auto', sky: 'dusk' });
    const kept = migrate({ ...defaultProfile(), settings: { climbFeel: 0.75, graphics: 'low', smooth: false, sky: 'day' } });
    expect(kept.settings).toMatchObject({ climbFeel: 0.75, graphics: 'low', smooth: false, sky: 'day' });
    const bad = migrate({ settings: { climbFeel: 3, graphics: 'max', sky: 'night' }, lastStart: 'moon' as never });
    expect(bad.settings).toMatchObject({ climbFeel: 0.5, graphics: 'auto', sky: 'dusk' });
    expect(bad.lastStart).toBeUndefined();
    expect(bad.segments).toEqual({});
    // the ghost is on unless it's been turned off
    expect(bad.settings.ghost).toBe(true);
    expect(migrate({ settings: { ghost: false } }).settings.ghost).toBe(false);
    // and the frame rate off unless it's been turned on
    expect(migrate({ settings: { fps: 'yes' } }).settings.fps).toBe(false);
    expect(migrate({ settings: { fps: true } }).settings.fps).toBe(true);
    // who last rode a single route, before the world was the only way, starts in that land
    expect(migrate({ lastRoute: 'emberwood' })).toMatchObject({ lastStart: 'mountain' });
    expect(migrate({ lastRoute: 'emberwood', lastStart: 'jade' })).toMatchObject({ lastStart: 'jade' });
    expect(migrate({ lastRoute: 'emberwood' })).not.toHaveProperty('lastRoute');
  });

  it('what was High is Medium now, once', () => {
    const old = migrate({ schemaVersion: 4, settings: { graphics: 'high', picture: 'sharp77' } });
    expect(old.settings).toMatchObject({ graphics: 'medium', smooth: false });
    expect(old.settings).not.toHaveProperty('picture');
    const picked = migrate({ ...old, settings: { ...old.settings, graphics: 'high' } });
    expect(picked.settings).toMatchObject({ graphics: 'high', smooth: false });
  });

  describe('profiles from before climbs and sprints were kept together', () => {
    const climb = { count: 2, bestSec: 900, runnersUp: [{ sec: 950 }], lastDoneOn: '2026-12-10' };
    const sprint = { count: 5, bestSec: 24.3, bestSplits: [0, 24.3], lastDoneOn: '2026-12-12' };
    const route = { id: 'emberwood', distanceM: 14000, laps: 1, waystones: 14, questXp: 200 };
    const old = {
      schema: 1,
      name: 'Old',
      climbs: { 'emberwood:peak': climb },
      sprints: { 'emberwood:sprint:dash': sprint },
      rides: [
        { id: 'c', route: { ...route, climbs: [{ id: 'emberwood:peak', sec: 900, best: true }], sprints: [{ id: 'emberwood:sprint:dash', sec: 24.3, best: false, peakW: 800 }] } },
        { id: 'b', route: { ...route, climbs: [{ id: 'emberwood:peak', sec: 950, best: false }] } }, // before sprints
        { id: 'a' }, // before routes
      ],
    };

    it('keeps every time, in the profile and in past rides', () => {
      const p = migrate(old);
      expect(p.segments).toEqual({ 'emberwood:peak': climb, 'emberwood:sprint:dash': sprint });
      expect(p.rides.map((r) => r.route?.segments)).toEqual([
        [
          { id: 'emberwood:peak', kind: 'climb', sec: 900, best: true },
          { id: 'emberwood:sprint:dash', kind: 'sprint', sec: 24.3, best: false, peakW: 800 },
        ],
        [{ id: 'emberwood:peak', kind: 'climb', sec: 950, best: false }],
        undefined,
      ]);
      expect(p.rides[0].route).toMatchObject(route);
      for (const x of [p, p.rides[0].route, p.rides[1].route]) {
        expect(x).not.toHaveProperty('climbs');
        expect(x).not.toHaveProperty('sprints');
      }
    });

    it('comes out the same read a second time, and from a backup file', () => {
      const p = migrate(old);
      expect(migrate(JSON.parse(JSON.stringify(p)))).toEqual(p);
      expect(importProfile(JSON.stringify({ ...old, levels: defaultProfile().levels })).segments).toEqual(p.segments);
    });

    it('does without records that make no sense', () => {
      expect(migrate({ climbs: 'x', sprints: null, segments: 3 }).segments).toEqual({});
      expect(migrate({ rides: [{ id: 'a', route: { ...route, climbs: 'x' } }] }).rides[0].route?.segments).toEqual([]);
    });
  });

  describe('profiles from before levels cost what they do now', () => {
    const old = { ...defaultProfile(), schemaVersion: 3, levels: { level: 13, xp: 1000, totalXp: 22_150 } };

    it('move up to the level their XP is worth, and remember where they were', () => {
      expect(migrate(old)).toMatchObject({ levels: { level: 20, xp: 300, totalXp: 22_150 }, movedUpFrom: 13 });
      expect(migrate({ ...old, levels: { level: 13, xp: 1000 } }).levels).toEqual({ level: 13, xp: 1000, totalXp: 0 });
    });

    it('do it only once', () => {
      const p = migrate(old);
      expect(migrate(JSON.parse(JSON.stringify(p)))).toEqual(p);
      const now = { ...old, schemaVersion: defaultProfile().schemaVersion };
      expect(migrate(now)).toEqual(now);
    });

    it('have nothing to remember when they stay where they are', () => {
      expect(migrate({ ...old, levels: { level: 3, xp: 40, totalXp: 386 } })).not.toHaveProperty('movedUpFrom');
      expect(newProfile()).not.toHaveProperty('movedUpFrom');
    });
  });

  it("turns the splits of the valley's lap round once, now that its line is further up the road", () => {
    // slower over the first tenth: that's now the second
    const bestSplits = Array.from({ length: 101 }, (_, k) => 10 * k + 5 * Math.min(k, 10));
    const [lap, sprint] = [{ count: 2, bestSec: 1050, bestAt: 5, bestSplits }, { count: 1, bestSec: 20, bestSplits: [0, 9, 20] }];
    const old = { ...defaultProfile(), schemaVersion: 5, segments: { 'world:valley:lap': lap, 'world:lake:lap': lap, 'world:valley:sprint:ferry-lane': sprint } };
    const p = migrate(old);
    expect(p.segments['world:valley:lap']).toMatchObject({ count: 2, bestSec: 1050, bestAt: 5 });
    expect([0, 10, 20, 30, 100].map((k) => p.segments['world:valley:lap'].bestSplits![k])).toEqual([0, 100, 250, 350, 1050]);
    expect(p.segments).toMatchObject({ 'world:lake:lap': lap, 'world:valley:sprint:ferry-lane': sprint });
    expect(migrate(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it('rejects non-profile imports', () => {
    expect(() => importProfile('{"hello":1}')).toThrow();
  });
});

describe('when saving or reading goes wrong', () => {
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());
  const store = (room?: number) => new MemStorage(room) as unknown as Storage;
  const size = JSON.stringify(defaultProfile()).length;
  const track = (rideId: string, n = 40) => ({ rideId, startedAt: 0, points: Array.from({ length: n }, (_, sec) => ({ sec, power: 200, cadence: 90, speedKph: 30, distanceM: sec })) });

  it('full storage gives up the oldest ride tracks to save the profile, and no more than it needs', () => {
    const probe = store();
    saveTrack(track('a'), probe);
    const one = probe.getItem(TRACKS_KEY)!.length;
    const st = store(size + one * 2);
    for (const id of ['a', 'b']) saveTrack(track(id), st);
    st.setItem('other', 'x'.repeat(50));
    expect(saveProfile(defaultProfile(), st)).toBe(true);
    expect(readProfile(st).profile).toEqual(defaultProfile());
    expect(hasTrack('a', st)).toBe(false);
    expect(hasTrack('b', st)).toBe(true);
  });

  it("says so when the profile can't be saved, and leaves the tracks and the last save alone", () => {
    const st = store(size + 3000);
    saveProfile(defaultProfile(), st);
    saveTrack(track('a'), st);
    const before = [st.getItem(STORAGE_KEY), st.getItem(TRACKS_KEY)];
    expect(before[1]).not.toBeNull();
    expect(saveProfile({ ...defaultProfile(), name: 'x'.repeat(5000) }, st)).toBe(false);
    expect([st.getItem(STORAGE_KEY), st.getItem(TRACKS_KEY)]).toEqual(before);
  });

  it('keeps a profile it cannot read, even after the fresh one is saved', () => {
    for (const raw of ['{"name":"Steve","rides":[', '"text"', '[]', '{"rides":{}}', '{"levels":null}']) {
      const st = store();
      st.setItem(STORAGE_KEY, raw);
      const { profile, unreadable } = readProfile(st);
      expect(unreadable).toBe(true);
      expect(profile).toEqual(newProfile());
      saveProfile(profile, st);
      expect(unreadableCopy(st)).toBe(raw);
      // and only complains the once
      expect(readProfile(st).unreadable).toBe(false);
    }
  });

  it('keeps it even when storage is full', () => {
    const raw = `{"name":"${'x'.repeat(1000)}`;
    const st = store(raw.length + 10);
    st.setItem(STORAGE_KEY, raw);
    expect(readProfile(st).unreadable).toBe(true);
    expect(unreadableCopy(st)).toBe(raw);
  });

  it('a first visit is not a problem', () => {
    const st = store();
    expect(readProfile(st)).toEqual({ profile: newProfile(), unreadable: false });
    expect(unreadableCopy(st)).toBeNull();
    expect(st.length).toBe(0);
    expect(UNREADABLE_PREFIX.startsWith(STORAGE_KEY)).toBe(true);
  });

  it('asks the browser to protect the data only when told to, and copes with browsers that cannot', async () => {
    const storage = { persisted: vi.fn(async () => false), persist: vi.fn(async () => true) };
    vi.stubGlobal('navigator', { storage });
    expect(await storageProtected(false)).toBe(false);
    expect(storage.persist).not.toHaveBeenCalled();
    expect(await storageProtected(true)).toBe(true);
    vi.stubGlobal('navigator', {});
    expect(await storageProtected(true)).toBe(false);
    vi.unstubAllGlobals();
  });
});
