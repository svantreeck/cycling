/** The pages. The app opens on Home; each of the others is in a file of its own that's fetched when it's first opened, or before. */
import { useEffect } from 'react';
import { Home } from './components/home/Home';
import { has3D } from './has3d';
import { homeThere } from './homeThere';
import { later } from './later';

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

/**
 * Fetch the other pages once Home is there, so there's no wait on opening them. It also keeps them working when a new
 * version of the app comes out meanwhile, which takes the old files away.
 */
export function usePagesSoon() {
  useEffect(() => {
    void homeThere.then(() => {
      const all: { fetch(): Promise<unknown> }[] = [...Object.values(OTHERS), Summary, BigNews, DevicesWindow];
      if (has3D()) all.push(RideScene);
      // if one fails, there's no harm done until it's opened, which says so and offers a reload
      for (const part of all) part.fetch().catch(() => {});
    });
  }, []);
}
