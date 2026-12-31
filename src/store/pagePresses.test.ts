import { setPresses } from './pagePresses';
import { useGame } from './gameStore';
import { levelUp } from './rideSession';

const g = useGame.getState;

describe("the Click's buttons on a page", () => {
  const did: string[] = [];
  const page = { select: () => void did.push('A'), shiftUp: () => void did.push('+') };
  let leave = () => {};
  beforeEach(() => {
    did.length = 0;
    leave = setPresses(page);
  });
  afterEach(async () => {
    leave();
    g().setDevicesOpen(false);
    await g().disconnect();
    g().dismissSummary();
    while (g().celebrations.length) g().dismissCelebration();
  });

  it('do what the page has for them, and holding A is a slow press', () => {
    const { gear } = g();
    for (const a of ['shiftUp', 'select', 'hold'] as const) g().controllerAction(a);
    expect(did).toEqual(['+', 'A', 'A']);
    expect(g().gear).toBe(gear);
    // what it has nothing for is as it is elsewhere
    g().controllerAction('shiftDown');
    expect(g().gear).toBe(gear - 1);
  });

  it('are for a window open over it first', () => {
    g().setDevicesOpen(true);
    g().controllerAction('select');
    expect(g().devicesOpen).toBe(false);
    expect(did).toEqual([]);
  });

  it('close that window before what there is to celebrate, which waits for it', () => {
    useGame.setState({ celebrations: [levelUp(3, 4)] });
    g().setDevicesOpen(true);
    g().controllerAction('select');
    expect(g()).toMatchObject({ devicesOpen: false, celebrations: [{ kind: 'levelUp' }] });
    g().controllerAction('select');
    expect(g().celebrations).toEqual([]);
    expect(did).toEqual([]);
  });

  it("are the ride's while there's one, whatever page is open, and then its summary's", async () => {
    await g().connectMock();
    g().startRide();
    g().setScreen('garage');
    g().controllerAction('select');
    expect(g().screen).toBe('ride');
    // one that's ended from elsewhere shows how it was
    g().setScreen('garage');
    g().endRide();
    expect(g().screen).toBe('ride');
    while (g().celebrations.length) g().controllerAction('select');
    g().controllerAction('select');
    expect(g()).toMatchObject({ lastRide: null, screen: 'home' });
    expect(did).toEqual([]);
  });

  it('are the next page\'s from when it comes, whichever goes first', () => {
    const next = setPresses({ select: () => void did.push('next') });
    leave();
    g().controllerAction('select');
    next();
    g().controllerAction('select');
    expect(did).toEqual(['next']);
  });
});
