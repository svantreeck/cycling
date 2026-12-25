import { useEffect, useMemo, useState } from 'react';
import { routeName, WORLD_NAME, type RouteId } from '../../game/routes';
import { roundFacts, routeOf, STARTS, type StartId } from '../../game/world/trip';
import { useGame } from '../../store/gameStore';

const W = 320;
const H = 72;

/** The shape of the loop you'd ride, start to start. */
function outline(id: RouteId, start: StartId) {
  const route = routeOf({ routeId: id, trip: { start, switched: [] } });
  const n = Math.round((id === 'world' ? roundFacts(STARTS[start].round).lengthM : route.lengthM) / route.stepM);
  const ys = Array.from(route.ys.subarray(0, n + 1));
  const [minY, maxY] = ys.reduce(([lo, hi], y) => [Math.min(lo, y), Math.max(hi, y)], [Infinity, -Infinity]);
  const N = 120;
  // a flat route still looks flat
  const span = Math.max(80, maxY - minY);
  const pts = Array.from({ length: N + 1 }, (_, i) => `${((i / N) * W).toFixed(1)},${(H - 8 - ((ys[Math.round((i / N) * (ys.length - 1))] - minY) / span) * (H - 16)).toFixed(1)}`);
  return `0,${H} ${pts.join(' ')} ${W},${H}`;
}

/** building a route takes two or three seconds, and up to ten on an old tablet; past this (ms) something's holding it up */
const FAR_TOO_LONG_MS = 12_000;
/** the world has all of them in it, and a land more */
const WORLD_TOO_LONG_MS = 25_000;

/**
 * Has building taken far too long, in Safari? Content blockers and Lockdown Mode can turn off its JavaScript compiler,
 * and then all of this takes over ten times as long. Every browser on an iPhone or iPad is Safari underneath, and says so.
 */
function useHeldUp(building: boolean, tooLongMs: number) {
  const [heldUp, setHeldUp] = useState(false);
  useEffect(() => {
    if (!building || !navigator.vendor.startsWith('Apple')) return;
    // tabs you aren't looking at are slow anyway
    const t = setTimeout(() => setHeldUp(!document.hidden), tooLongMs);
    return () => {
      clearTimeout(t);
      setHeldUp(false);
    };
  }, [building, tooLongMs]);
  return heldUp;
}

/**
 * Over the 3D view while a route's world is built: the route's own profile, filling with gold from the start line as it
 * goes. The fill only ever slides, which browsers keep up even while the page is busy.
 */
export function WorldLoading({ routeId, share, doing, done }: { routeId: RouteId; /** 0…1 */ share: number; doing: string; done: boolean }) {
  const world = routeId === 'world';
  const start = useGame((s) => s.tripStart);
  const shape = useMemo(() => outline(routeId, start), [routeId, start]);
  const name = world ? STARTS[start].name : routeName(routeId);
  const pct = Math.round(share * 100);
  // before that it's still being downloaded
  const heldUp = useHeldUp(!!doing && !done, world ? WORLD_TOO_LONG_MS : FAR_TOO_LONG_MS);
  const profile = (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={shape} />
    </svg>
  );
  return (
    <div className={`rv-loading ${done ? 'done' : ''}`} aria-hidden={done}>
      <div className="rv-loading-card" key={routeId}>
        <div className="kicker">Loading {world ? WORLD_NAME : 'route'}</div>
        <div className="rv-loading-name">{name}</div>
        <div className="rv-loading-road" role="progressbar" aria-label={`Loading ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          {profile}
          <div className="rv-loading-fill" style={{ transform: `translateX(${pct - 100}%)` }}>
            <div style={{ transform: `translateX(${100 - pct}%)` }}>{profile}</div>
          </div>
        </div>
        <div className="rv-loading-doing">{doing || 'Getting started'}</div>
        {heldUp && (
          <p className="rv-loading-note" role="status">
            Slow? Try turning off your content blocker for this site.
          </p>
        )}
      </div>
    </div>
  );
}
