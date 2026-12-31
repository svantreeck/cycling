import { useEffect, useMemo, useState } from 'react';
import { compilerOff } from '../../compiler';
import { WORLD_NAME } from '../../game/routes';
import { roundFacts, routeOf, STARTS, type StartId } from '../../game/world/trip';
import { useGame } from '../../store/gameStore';

const W = 320;
const H = 72;

/** The shape of the loop you'd ride, start to start. */
function outline(start: StartId) {
  const route = routeOf({ routeId: 'world', trip: { start, switched: [] } });
  const n = Math.round(roundFacts(STARTS[start].round).lengthM / route.stepM);
  // there's some road behind the line too
  const line = route.leadM! / route.stepM;
  const ys = Array.from(route.ys.subarray(line, line + n + 1));
  const [minY, maxY] = ys.reduce(([lo, hi], y) => [Math.min(lo, y), Math.max(hi, y)], [Infinity, -Infinity]);
  const N = 120;
  // a flat route still looks flat
  const span = Math.max(80, maxY - minY);
  const pts = Array.from({ length: N + 1 }, (_, i) => `${((i / N) * W).toFixed(1)},${(H - 8 - ((ys[Math.round((i / N) * (ys.length - 1))] - minY) / span) * (H - 16)).toFixed(1)}`);
  return `0,${H} ${pts.join(' ')} ${W},${H}`;
}

/**
 * Is Safari's JavaScript compiler off? Every browser on an iPhone or iPad is Safari underneath, and says so. It's asked
 * rather than told by how long loading takes, which can have other reasons.
 */
function useHeldUp(building: boolean) {
  const [heldUp, setHeldUp] = useState(false);
  useEffect(() => {
    if (!building || !navigator.vendor.startsWith('Apple')) return;
    let gone = false;
    void compilerOff().then((off) => !gone && setHeldUp(off));
    return () => {
      gone = true;
      setHeldUp(false);
    };
  }, [building]);
  return heldUp;
}

/** where Safari's extensions are turned off: turning a blocker off for one site isn't always enough */
const EXTENSIONS = navigator.maxTouchPoints > 1 ? 'Settings → Apps → Safari → Extensions' : 'Safari → Settings → Extensions';

/**
 * Over the 3D view while the world is built: the profile of the loop you start on, filling with gold from the start line as it
 * goes. The fill only ever slides, which browsers keep up even while the page is busy.
 */
export function WorldLoading({ share, doing, done, note }: { /** 0…1 */ share: number; doing: string; done: boolean; /** why it's loading again */ note?: string }) {
  const start = useGame((s) => s.tripStart);
  const held = useGame((s) => s.held);
  const shape = useMemo(() => outline(start), [start]);
  const { name } = STARTS[start];
  const pct = Math.round(share * 100);
  // before that it's still being downloaded
  const heldUp = useHeldUp(!!doing && !done);
  const profile = (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={shape} />
    </svg>
  );
  return (
    <div className={`rv-loading ${done ? 'done' : ''}`} aria-hidden={done}>
      <div className="rv-loading-card">
        <div className="kicker">Loading {WORLD_NAME}</div>
        <div className="rv-loading-name">{name}</div>
        <div className="rv-loading-road" role="progressbar" aria-label={`Loading ${name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          {profile}
          <div className="rv-loading-fill" style={{ transform: `translateX(${pct - 100}%)` }}>
            <div style={{ transform: `translateX(${100 - pct}%)` }}>{profile}</div>
          </div>
        </div>
        <div className="rv-loading-doing">{doing || 'Getting started'}</div>
        {held && <p className="rv-loading-note">Your ride starts once it's loaded.</p>}
        {note && (
          <p className="rv-loading-note" role="status">
            {note}
          </p>
        )}
        {heldUp && (
          <p className="rv-loading-note" role="status">
            Safari is running about ten times slower than it can. Turn off ad blockers in {EXTENSIONS}, then restart Safari. Lockdown Mode slows it too.
          </p>
        )}
      </div>
    </div>
  );
}
