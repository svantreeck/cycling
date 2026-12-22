import { useMemo } from 'react';
import { getRoute, type RouteId } from '../../game/routes';

const W = 320;
const H = 72;

/** The shape of the whole loop, start line to start line. */
function outline(id: RouteId) {
  const { ys, minY, maxY } = getRoute(id);
  const N = 120;
  // a flat route still looks flat
  const span = Math.max(80, maxY - minY);
  const pts = Array.from({ length: N + 1 }, (_, i) => `${((i / N) * W).toFixed(1)},${(H - 8 - ((ys[Math.round((i / N) * (ys.length - 1))] - minY) / span) * (H - 16)).toFixed(1)}`);
  return `0,${H} ${pts.join(' ')} ${W},${H}`;
}

/**
 * Over the 3D view while a route's world is built: the route's own profile, filling with gold from the start line as it
 * goes. The fill only ever slides, which browsers keep up even while the page is busy.
 */
export function WorldLoading({ routeId, share, doing, done }: { routeId: RouteId; /** 0…1 */ share: number; doing: string; done: boolean }) {
  const shape = useMemo(() => outline(routeId), [routeId]);
  const pct = Math.round(share * 100);
  const profile = (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={shape} />
    </svg>
  );
  return (
    <div className={`rv-loading ${done ? 'done' : ''}`} aria-hidden={done}>
      <div className="rv-loading-card" key={routeId}>
        <div className="kicker">Loading route</div>
        <div className="rv-loading-name">{getRoute(routeId).name}</div>
        <div className="rv-loading-road" role="progressbar" aria-label={`Loading ${getRoute(routeId).name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          {profile}
          <div className="rv-loading-fill" style={{ transform: `translateX(${pct - 100}%)` }}>
            <div style={{ transform: `translateX(${100 - pct}%)` }}>{profile}</div>
          </div>
        </div>
        <div className="rv-loading-doing">{doing || 'Getting started'}</div>
      </div>
    </div>
  );
}
