/**
 * Each page has an address of its own, like #/garage, so that a reload stays on it and the browser's back button leads to
 * the page before. It's all after the #, because the site it's on serves this one page and knows of no other.
 */
import { useGame, type Screen } from './store/gameStore';

const NAMES: Record<Screen, string> = { home: '', ride: 'ride', challenges: 'train', garage: 'garage', settings: 'settings' };

export const addressOf = (screen: Screen) => `#/${NAMES[screen]}`;

/** Which page is at that address? Home, if it's none of them. */
export const screenAt = (hash: string) => (Object.keys(NAMES) as Screen[]).find((s) => addressOf(s) === hash) ?? 'home';

/** Open the page the address says, and keep the two the same from now on. */
export function keepAddress(win: Pick<Window, 'location' | 'history' | 'addEventListener' | 'scrollTo'> = window) {
  let opening = false;
  const open = () => {
    opening = true;
    useGame.getState().setScreen(screenAt(win.location.hash));
    opening = false;
    const { screen } = useGame.getState();
    // it can lead elsewhere, as a ride's does without a ride: then it's gone, or the back button would never get past it
    if (screenAt(win.location.hash) !== screen) win.history.replaceState(null, '', addressOf(screen));
  };
  open();
  win.addEventListener('popstate', open);
  useGame.subscribe(({ screen }) => {
    if (opening || screenAt(win.location.hash) === screen) return;
    win.history.pushState(null, '', addressOf(screen));
    win.scrollTo(0, 0);
  });
}
