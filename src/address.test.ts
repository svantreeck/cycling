import { addressOf, keepAddress, screenAt } from './address';
import { useGame, type Screen } from './store/gameStore';
import type { RideSummary } from './store/persistence';

const g = () => useGame.getState();

/** a browser with a back button, and no more */
function browser(hash: string) {
  const past = [hash];
  let back = () => {};
  return {
    past,
    location: { get hash() { return past.at(-1)!; } } as Location,
    history: {
      pushState: (_: unknown, __: string, to: string) => void past.push(to),
      replaceState: (_: unknown, __: string, to: string) => void past.splice(-1, 1, to),
    } as unknown as History,
    addEventListener: (_: string, f: unknown) => void (back = f as () => void),
    scrollTo: () => {},
    back: () => (past.pop(), back()),
  };
}

it('gives each page an address that leads back to it', () => {
  for (const s of ['home', 'ride', 'challenges', 'garage', 'settings'] as Screen[]) expect(screenAt(addressOf(s))).toBe(s);
  for (const hash of ['', '#', '#/', '#/nowhere']) expect(screenAt(hash)).toBe('home');
});

it('opens the page in the address, and follows both the app and the back button', () => {
  const win = browser('#/garage');
  keepAddress(win);
  expect(g().screen).toBe('garage');
  expect(win.past).toEqual(['#/garage']);
  g().setScreen('challenges');
  g().setScreen('challenges');
  expect(win.past).toEqual(['#/garage', '#/train']);
  win.back();
  expect(g().screen).toBe('garage');
  expect(win.past).toEqual(['#/garage']);
});

it("a ride's address leads Home once there's no ride, and isn't in the way of the back button", () => {
  const win = browser('#/ride');
  keepAddress(win);
  expect(g().screen).toBe('home');
  expect(win.past).toEqual(['#/']);
  g().setScreen('garage');
  useGame.setState({ screen: 'ride', lastRide: {} as RideSummary });
  g().dismissSummary();
  expect(win.past).toEqual(['#/', '#/garage', '#/ride', '#/']);
  win.back();
  expect(g().screen).toBe('home');
  expect(win.past).toEqual(['#/', '#/garage', '#/']);
  win.back();
  expect(g().screen).toBe('garage');
});
