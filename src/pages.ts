/** The pages, each in a file of its own that's fetched when it's first opened. */
import { lazy, useEffect } from 'react';
import { hasWebGL } from './webgl';

const FETCH = {
  home: () => import('./components/Home').then((m) => ({ default: m.Home })),
  ride: () => import('./components/ride/RideView').then((m) => ({ default: m.RideView })),
  challenges: () => import('./components/Train').then((m) => ({ default: m.TrainScreen })),
  garage: () => import('./components/Garage').then((m) => ({ default: m.GarageScreen })),
  settings: () => import('./components/Settings').then((m) => ({ default: m.SettingsScreen })),
};

export const PAGES = {
  home: lazy(FETCH.home),
  ride: lazy(FETCH.ride),
  challenges: lazy(FETCH.challenges),
  garage: lazy(FETCH.garage),
  settings: lazy(FETCH.settings),
};

/** the welcome for a new rider */
export const Setup = lazy(() => import('./components/Setup').then((m) => ({ default: m.Setup })));

/**
 * Fetch the other pages and the 3D view once this page has nothing better to do, so there's no wait on opening them. It
 * also keeps them working when a new version of the app comes out meanwhile, which takes the old files away.
 */
export function usePagesSoon() {
  useEffect(() => {
    const get = () => {
      const all: (() => Promise<unknown>)[] = Object.values(FETCH);
      if (hasWebGL()) all.push(() => import('./ride3d/RideScene'));
      // if one fails, there's no harm done until it's opened, which says so and offers a reload
      for (const fetch of all) fetch().catch(() => {});
    };
    // Safari has no idle callback
    if (!window.requestIdleCallback) {
      const t = setTimeout(get, 1500);
      return () => clearTimeout(t);
    }
    const id = requestIdleCallback(get, { timeout: 4000 });
    return () => cancelIdleCallback(id);
  }, []);
}
