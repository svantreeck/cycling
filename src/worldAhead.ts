/**
 * The world takes a few seconds to build, and on some devices a good deal longer. So that's done behind Home, out of sight,
 * and a ride begins as soon as it's asked for (ride3d/RideScene.tsx). Here it's settled whether that may be, and when.
 */
import { useEffect } from 'react';
import { create } from 'zustand';
import { compilerOff } from './compiler';
import { aheadFailed, mayBuildAhead, noteAhead } from './crashes';
import { has3D } from './has3d';
import { homeThere } from './homeThere';
import { PAGES, RideScene } from './pages';
import { useGame } from './store/gameStore';

/** `ready`: only what it takes is fetched, and the graphics card gets on with its part */
type Plan = 'nothing' | 'ready' | 'build';
const usePlan = create<{ plan: Plan }>(() => ({ plan: 'nothing' }));

/** once it's there, it may still turn out to have been too much for the device, for this long (ms) */
const SAFE_MS = 10_000;
/** nobody has looked at the page for this long: then it's put away until they do, as it takes a few hundred MB (ms) */
const AWAY_MS = 10 * 60_000;

async function best(): Promise<Plan> {
  if (!has3D()) return 'nothing';
  const { isSparing } = await import('./ride3d/ahead');
  if (isSparing() || !mayBuildAhead() || (await compilerOff())) return 'ready';
  // without them it's tried again when there's a ride
  return Promise.all([PAGES.ride.fetch(), RideScene.fetch()]).then(
    () => 'build' as const,
    () => 'nothing' as const,
  );
}

/** it's written down while it's being built, in case the page doesn't live through it. Not in the background, where a page can be closed any time */
let building = false;
let safe = 0;
const note = () => noteAhead(building && !document.hidden);

/** It's being built, with no ride on. */
export function buildingAhead() {
  clearTimeout(safe);
  building = true;
  note();
}
/** It's there, and has been drawn. */
export function builtAhead() {
  if (!building) return;
  clearTimeout(safe);
  safe = window.setTimeout(() => {
    building = false;
    note();
  }, SAFE_MS);
}
/** It didn't work out: from now on it's only built for a ride. */
export function giveUpAhead() {
  clearTimeout(safe);
  building = false;
  aheadFailed();
  usePlan.setState({ plan: 'nothing' });
}

/** Should the world be there, though there may be no ride yet? */
export function useWorldAhead(): boolean {
  const plan = usePlan((s) => s.plan);
  const sky = useGame((s) => s.profile.settings.sky);
  const graphics = useGame((s) => s.profile.settings.graphics);

  useEffect(() => {
    let over = false;
    void homeThere.then(best).then((plan) => !over && usePlan.setState({ plan }));
    let away = 0;
    let put = false;
    const look = () => {
      note();
      clearTimeout(away);
      if (document.hidden) {
        away = window.setTimeout(() => {
          put = usePlan.getState().plan === 'build';
          if (put) usePlan.setState({ plan: 'nothing' });
        }, AWAY_MS);
      } else if (put) {
        put = false;
        usePlan.setState({ plan: 'build' });
      }
    };
    document.addEventListener('visibilitychange', look);
    return () => {
      over = true;
      clearTimeout(away);
      document.removeEventListener('visibilitychange', look);
    };
  }, []);

  useEffect(() => {
    if (plan !== 'ready') return;
    let over = false;
    import('./ride3d/ahead').then((m) => m.getReady({ sky, graphics }, () => over)).catch(() => {});
    return () => {
      over = true;
    };
  }, [plan, sky, graphics]);

  return plan === 'build';
}
