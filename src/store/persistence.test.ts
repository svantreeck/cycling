import { STORAGE_KEY, defaultProfile, importProfile, loadProfile, migrate, saveProfile } from './persistence';

class MemStorage {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

describe('persistence', () => {
  it('round-trips a profile', () => {
    const st = new MemStorage() as unknown as Storage;
    const p = { ...defaultProfile(), ftp: 275 };
    p.levels.level = 7;
    saveProfile(p, st);
    expect(loadProfile(st)).toEqual(p);
  });

  it('fills missing fields from defaults and survives garbage', () => {
    const st = new MemStorage() as unknown as Storage;
    st.setItem(STORAGE_KEY, JSON.stringify({ ftp: 300, levels: { level: 3 } }));
    const p = loadProfile(st);
    expect(p.ftp).toBe(300);
    expect(p.levels.level).toBe(3);
    expect(p.levels.totalXp).toBe(0);
    st.setItem(STORAGE_KEY, '{not json');
    expect(loadProfile(st)).toEqual(defaultProfile());
  });

  it("profiles saved before height and weight get 5'10\", 180 lb and imperial units", () => {
    const old = migrate({ name: 'Old', ftp: 250, settings: { onboarded: true, speedUnit: 'mph' } });
    expect(old).toMatchObject({ heightCm: 177.8, weightKg: 81.65, settings: { onboarded: true, speedUnit: 'mph', bodyUnit: 'imperial', climbFeel: 0.5, graphics: 'auto', sky: 'dusk', camera: 'flow' } });
  });

  it('ride settings default to 50% climb feel, auto graphics and a dusk sky, and bad values fall back', () => {
    expect(defaultProfile().settings).toMatchObject({ climbFeel: 0.5, graphics: 'auto', sky: 'dusk' });
    const kept = migrate({ settings: { climbFeel: 0.75, graphics: 'low', sky: 'day' } });
    expect(kept.settings).toMatchObject({ climbFeel: 0.75, graphics: 'low', sky: 'day' });
    const bad = migrate({ settings: { climbFeel: 3, graphics: 'ultra', sky: 'night', camera: 'tv' }, lastRoute: 'moon' });
    expect(bad.settings).toMatchObject({ climbFeel: 0.5, graphics: 'auto', sky: 'dusk', camera: 'flow' });
    expect(bad.lastRoute).toBeUndefined();
    expect(bad.climbs).toEqual({});
    // the ghost is on unless it's been turned off
    expect(bad.settings.ghost).toBe(true);
    expect(migrate({ settings: { ghost: false } }).settings.ghost).toBe(false);
    expect(migrate({ lastRoute: 'emberwood' }).lastRoute).toBe('emberwood');
  });

  it('rejects non-profile imports', () => {
    expect(() => importProfile('{"hello":1}')).toThrow();
  });
});
