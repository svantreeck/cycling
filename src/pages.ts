/** The pages. The app opens on Home; each of the others is in a file of its own that's fetched when it's first opened, or before. */
import { useEffect } from 'react';
import { Home } from './components/Home';
import { has3D } from './has3d';
import { later } from './later';
import { useGame } from './store/gameStore';

const OTHERS = {
  ride: later(() => import('./components/ride/RideView').then((m) => m.RideView)),
  challenges: later(() => import('./components/Train').then((m) => m.TrainScreen)),
  garage: later(() => import('./components/Garage').then((m) => m.GarageScreen)),
  settings: later(() => import('./components/Settings').then((m) => m.SettingsScreen)),
};
export const PAGES = { home: Home, ...OTHERS };

/** the 3D view of a ride, which brings three.js with it */
export const RideScene = later(() => import('./ride3d/RideScene').then((m) => m.default));

/** the welcome for a new rider */
export const Setup = later(() => import('./components/Setup').then((m) => m.Setup));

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
        const all: { fetch(): Promise<unknown> }[] = Object.values(OTHERS);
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
