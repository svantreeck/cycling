import { useMemo } from 'react';
import { routeAt } from '../../game/routes';
import { routeOf } from '../../game/world/trip';
import { Fit } from '../../look/Fit';
import { useGame } from '../../store/gameStore';
import { mapWords } from './cornerWords';
import { landMap, wayOn } from './landMap';

/** the map's size, and how many points a meter is on it */
const [W, H] = [356, 126];
const SCALE = 0.24;
/** what runs beside a road is drawn this far off it (points) */
const BESIDE = 6;
/** the way ahead is white for this long, and has a point this often (m) */
const WAY_M = 2200;
const STEP_M = 20;
/** it's drawn again every so many meters, about a point on it: no need to for every reading */
const EVERY_M = 4;
/** the map leans toward where the road leads, so far ahead (m): by this share, and at most so much (points) */
const LEAN = { aheadM: 480, share: 0.7, x: 105, y: 34 };

const within = (most: number, v: number) => Math.min(most, Math.max(-most, v));

/** The roads round you and the way ahead on them, with what comes next. */
export function CornerMap() {
  const route = useGame((s) => routeOf(s.ride!));
  const d = useGame((s) => Math.round(s.ride!.routeD / EVERY_M) * EVERY_M);
  const say = useGame((s) => mapWords(s, s.profile.settings.speedUnit));
  const map = useMemo(() => landMap({ scale: SCALE, mid: [0, 0], half: 0 }, { stepM: STEP_M, beside: BESIDE }), []);
  const from = Math.floor(d / STEP_M) * STEP_M;
  const way = useMemo(() => wayOn(map, route, from, WAY_M, STEP_M), [map, route, from]);
  const spot = (at: number) => {
    const p = routeAt(route, at);
    return map.at(p.x, p.z);
  };
  const [x, y] = spot(d);
  const [ax, ay] = spot(d + LEAN.aheadM);
  const [cx, cy] = [x + within(LEAN.x, (ax - x) * LEAN.share), y + within(LEAN.y, (ay - y) * LEAN.share)];
  return (
    <div className="corner-map black">
      <svg viewBox={`${(cx - W / 2).toFixed(1)} ${(cy - H / 2).toFixed(1)} ${W} ${H}`} aria-hidden="true">
        <path d={map.lakes} fill="var(--water)" />
        <g fill="none" strokeLinejoin="round" strokeWidth={7}>
          <path d={map.rivers} stroke="var(--water)" strokeWidth={3} />
          <path d={map.roads} stroke="var(--road)" />
          <path d={way} stroke="var(--white)" strokeLinecap="round" />
          <path d={map.climbs} stroke="var(--climb)" />
          <path d={map.sprints} stroke="var(--sprint)" />
        </g>
        <circle cx={x} cy={y} r={10} fill="var(--yellow)" stroke="var(--block)" strokeWidth={4} />
      </svg>
      <Fit as="p">{say}</Fit>
    </div>
  );
}
