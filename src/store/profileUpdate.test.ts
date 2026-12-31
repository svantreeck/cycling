import { useGame } from './gameStore';
import { defaultProfile, migrate } from './persistence';

describe('updateProfile and the FTP history', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 1) });
    useGame.setState({ profile: defaultProfile() });
  });
  afterEach(() => void vi.useRealTimers());
  const later = (sec: number) => vi.setSystemTime(Date.now() + sec * 1000);

  it('records a first FTP entered by hand, even when it matches the default', () => {
    const before = useGame.getState().profile.ftp;
    useGame.getState().updateProfile({ ftp: before });
    expect(useGame.getState().profile.ftpHistory.map((h) => h.ftp)).toEqual([before]);
  });

  it('records each change once and ignores re-saving the same value', () => {
    useGame.getState().updateProfile({ ftp: 245 });
    useGame.getState().updateProfile({ ftp: 245 });
    later(3600);
    useGame.getState().updateProfile({ ftp: 250 });
    expect(useGame.getState().profile.ftpHistory.map((h) => h.ftp)).toEqual([245, 250]);
  });

  it('takes a change right after another for a correction of it', () => {
    const g = () => useGame.getState();
    const history = () => g().profile.ftpHistory.map((h) => h.ftp);
    g().updateProfile({ ftp: 240 });
    later(5);
    g().updateProfile({ ftp: 245 });
    expect(history()).toEqual([245]);
    later(3600);
    g().updateProfile({ ftp: 300 });
    later(3);
    g().updateProfile({ ftp: 255 });
    expect(history()).toEqual([245, 255]);
    // and back to where it was, as if nothing had been
    later(3);
    g().updateProfile({ ftp: 245 });
    expect(history()).toEqual([245]);
    expect(g().profile.ftp).toBe(245);
  });

  it("guesses a first FTP from the rider's weight without calling it tested, and never over a real one", () => {
    const g = () => useGame.getState();
    g().updateProfile({ weightKg: 52 });
    g().guessFtp();
    expect(g().profile).toMatchObject({ ftp: 115, ftpHistory: [] });
    g().updateProfile({ ftp: 260 });
    g().guessFtp();
    expect(g().profile.ftp).toBe(260);
  });
});

describe('levels gained when they got cheaper', () => {
  const g = () => useGame.getState();
  const old = { ...defaultProfile(), schemaVersion: 3, levels: { level: 13, xp: 1000, totalXp: 22_150 } };
  const shown = [{ kind: 'levelUp', levels: [14, 15, 16, 17, 18, 19, 20], tiers: [{ title: 'Climber' }, { title: 'Sprinter' }], cheaper: true }];
  beforeEach(() => useGame.setState({ profile: defaultProfile(), celebrations: [] }));

  it('are celebrated once when the app opens', () => {
    useGame.setState({ profile: migrate(old) });
    g().awardPast();
    g().awardPast();
    expect(g().celebrations).toMatchObject(shown);
    expect(g().profile).not.toHaveProperty('movedUpFrom');
    expect(g().profile.levels.level).toBe(20);
  });

  it('are celebrated when an older file is imported, but not one saved since', () => {
    g().importJson(JSON.stringify(old));
    expect(g().celebrations).toMatchObject(shown);
    const file = g().exportJson();
    useGame.setState({ celebrations: [] });
    g().importJson(file);
    g().awardPast();
    expect(g().celebrations).toEqual([]);
  });

  it('are nothing to celebrate for a new rider, or one who gained none', () => {
    g().awardPast();
    g().importJson(JSON.stringify({ ...old, levels: { level: 3, xp: 40, totalXp: 386 } }));
    expect(g().celebrations).toEqual([]);
  });
});
