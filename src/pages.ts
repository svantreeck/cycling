/** The pages, each in a file of its own that's fetched when it's first opened. */
import { lazy, useEffect } from 'react';
import { has3D } from './has3d';
import { useGame } from './store/gameStore';

const FETCH = {
  home: () => import('./components/home/Home').then((m) => ({ default: m.Home })),
  ride: () => import('./components/ride/RideView').then((m) => ({ default: m.RideView })),
  challenges: () => import('./components/train/Train').then((m) => ({ default: m.Train })),
  garage: () => import('./components/garage/Garage').then((m) => ({ default: m.Garage })),
  settings: () => import('./components/settings/Settings').then((m) => ({ default: m.SettingsPage })),
};

export const PAGES = {
  home: lazy(FETCH.home),
  ride: lazy(FETCH.ride),
  challenges: lazy(FETCH.challenges),
  garage: lazy(FETCH.garage),
  settings: lazy(FETCH.settings),
};

/** what a ride came to, after it */
const fetchSummary = () => import('./components/summary/Summary').then((m) => ({ default: m.Summary }));
export const Summary = lazy(fetchSummary);

/** new levels, stars and achievements */
const fetchNews = () => import('./components/news/BigNews').then((m) => ({ default: m.BigNews }));
export const BigNews = lazy(fetchNews);

/** the window over all of them with your devices */
const fetchDevices = () => import('./components/devices/DevicesWindow').then((m) => ({ default: m.DevicesWindow }));
export const DevicesWindow = lazy(fetchDevices);

/** the welcome for a new rider */
export const Setup = lazy(() => import('./components/setup/Setup').then((m) => ({ default: m.Setup })));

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
        const all: (() => Promise<unknown>)[] = [...Object.values(FETCH), fetchSummary, fetchNews, fetchDevices];
        if (has3D()) all.push(() => import('./ride3d/RideScene'));
        // if one fails, there's no harm done until it's opened, which says so and offers a reload
        for (const fetch of all) fetch().catch(() => {});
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
