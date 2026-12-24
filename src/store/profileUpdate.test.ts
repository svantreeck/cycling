import { useGame } from './gameStore';
import { defaultProfile } from './persistence';

describe('updateProfile and the FTP history', () => {
  beforeEach(() => useGame.setState({ profile: defaultProfile() }));

  it('records a first FTP entered by hand, even when it matches the default', () => {
    const before = useGame.getState().profile.ftp;
    useGame.getState().updateProfile({ ftp: before });
    expect(useGame.getState().profile.ftpHistory.map((h) => h.ftp)).toEqual([before]);
  });

  it('records each change once and ignores re-saving the same value', () => {
    useGame.getState().updateProfile({ ftp: 245 });
    useGame.getState().updateProfile({ ftp: 245 });
    useGame.getState().updateProfile({ ftp: 250 });
    expect(useGame.getState().profile.ftpHistory.map((h) => h.ftp)).toEqual([245, 250]);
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
