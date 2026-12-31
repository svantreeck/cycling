/** The pages. The app opens on Home; each of the others is in a file of its own that's fetched when it's first opened, or before. */
import { useEffect } from 'react';
import { Home } from './components/home/Home';
import { has3D } from './has3d';
import { later } from './later';
import { useGame } from './store/gameStore';

const OTHERS = {
  ride: later(() => import('./components/ride/RideView').then((m) => m.RideView)),
  challenges: later(() => import('./components/train/Train').then((m) => m.Train)),
  garage: later(() => import('./components/garage/Garage').then((m) => m.Garage)),
  settings: later(() => import('./components/settings/Settings').then((m) => m.SettingsPage)),
};
export const PAGES = { home: Home, ...OTHERS };

/** the 3D view of a ride, which brings three.js with it */
export const RideScene = later(() => import('./ride3d/RideScene').then((m) => m.default));

/** what a ride came to, after it */
export const Summary = later(() => import('./components/summary/Summary').then((m) => m.Summary));

/** new levels, stars and achievements */
export const BigNews = later(() => import('./components/news/BigNews').then((m) => m.BigNews));

/** the window over all of them with your devices */
export const DevicesWindow = later(() => import('./components/devices/DevicesWindow').then((m) => m.DevicesWindow));

/** the welcome for a new rider */
export const Setup = later(() => import('./components/setup/Setup').then((m) => m.Setup));

/** Do this once the page has nothing better to do. Returns what calls it off. */
function whenIdle(run: () => void) {
  // Safari has no idle callback
  if (!window.requestIdleCallback) {
    const t = setTimeout(run, 1500);
    return () => clearTimeout(t);
  }
  const id = requestIdleCallback(run, { timeout: 4000 });
  return () => cancelIdleCallback(id);
}

/**
 * Fetch the other pages and the 3D view once this page has nothing better to do, so there's no wait on opening them. It
 * also keeps them working when a new version of the app comes out meanwhile, which takes the old files away.
 */
export function usePagesSoon() {
  useEffect(
    () =>
      whenIdle(() => {
        const all: { fetch(): Promise<unknown> }[] = [...Object.values(OTHERS), Summary, BigNews, DevicesWindow];
        if (has3D()) all.push(RideScene);
        // if one fails, there's no harm done until it's opened, which says so and offers a reload
        for (const part of all) part.fetch().catch(() => {});
      }),
    [],
  );
}

/** And get ready for a ride, with the sky and the level of graphics that the rider has picked: what it needs is fetched, and the graphics card works it out. */
export function useGraphicsSoon() {
  const sky = useGame((s) => s.profile.settings.sky);
  const graphics = useGame((s) => s.profile.settings.graphics);
  useEffect(() => {
    let over = false;
    const off = whenIdle(() => {
      if (!has3D()) return;
      import('./ride3d/ahead').then((m) => m.getReady({ sky, graphics }, () => over)).catch(() => {});
    });
    return () => {
      over = true;
      off();
    };
  }, [sky, graphics]);
}
