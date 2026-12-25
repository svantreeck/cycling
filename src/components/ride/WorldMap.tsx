import { useMemo } from 'react';
import { getRoute, routeAt } from '../../game/routes';
import { SEGMENT_KINDS } from '../../game/segments';
import { onMap, ROAD_IDS, worldRoads } from '../../game/world/roads';
import { legAt, type TripRoute } from '../../game/world/trip';
import { lakeFor } from '../../ride3d/lake/land';

/** the lines have a point this often along the road (m) */
const STEP_M = 40;
/** the way ahead is lit this far (m): past the next junction or two */
const AHEAD_M = 6000;

/** The whole world from above, north up: every road, the way ahead lit, the climbs and sprints, the lake and the rider. */
export function WorldMap({ route, d, kitColor, size }: { route: TripRoute; d: number; kitColor: string; size: number }) {
  const map = useMemo(() => {
    const { roads } = worldRoads();
    const all = ROAD_IDS.map((id) => roads[id].route);
    const xs = all.flatMap((r) => Array.from(r.xs, (x) => -x));
    const zs = all.flatMap((r) => Array.from(r.zs, (z) => -z));
    // a loop's worth of points is too many to spread into Math.min
    const range = (a: number[]) => a.reduce(([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)], [Infinity, -Infinity]);
    const [[x0, x1], [z0, z1]] = [range(xs), range(zs)];
    const span = Math.max(x1 - x0, z1 - z0) * 1.08;
    const at = (x: number, z: number) => {
      const [mx, mz] = onMap(x, z);
      return [((mx - (x0 + x1) / 2) / span + 0.5) * size, ((mz - (z0 + z1) / 2) / span + 0.5) * size] as const;
    };
    const point = (x: number, z: number) => at(x, z).map((v) => v.toFixed(1)).join(',');
    const lake = lakeFor(getRoute('lake'));
    return {
      at,
      point,
      lake: lake && `M${lake.shoreline.map(([x, z]) => point(x, z)).join('L')}Z`,
      roads: ROAD_IDS.map((id) => {
        const r = roads[id].route;
        const pts: string[] = [];
        for (let m = 0; m < r.lengthM; m += STEP_M) pts.push(point(routeAt(r, m).x, routeAt(r, m).z));
        const end = routeAt(r, r.lengthM);
        return `M${pts.join('L')}L${point(end.x, end.z)}`;
      }),
      segments: all.flatMap((r) =>
        r.segments.map((s) => {
          const pts = Array.from({ length: Math.ceil((s.endM - s.startM) / STEP_M) + 1 }, (_, i) => routeAt(r, Math.min(s.endM, s.startM + i * STEP_M)));
          return { id: s.id, color: SEGMENT_KINDS[s.kind].color, path: `M${pts.map((p) => point(p.x, p.z)).join('L')}` };
        }),
      ),
    };
  }, [size]);
  // redrawn every so often: it hardly moves on a map this small
  const from = Math.floor(d / STEP_M) * STEP_M;
  const ahead = useMemo(() => Array.from({ length: AHEAD_M / STEP_M }, (_, i) => routeAt(route, from + i * STEP_M)).map((p) => map.point(p.x, p.z)).join('L'), [route, from, map]);
  const p = routeAt(route, d);
  const [x, y] = map.at(p.x, p.z);
  const here = worldRoads().roads[legAt(route, d).road].route;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="rv-minimap" role="img" aria-label={`Map of ${route.name}: you're on ${here.name}`}>
      {map.lake && <path d={map.lake} fill="#5fa8d8" opacity={0.35} />}
      {map.roads.map((r) => (
        <path key={r} d={r} fill="none" stroke="rgba(246, 236, 214, 0.32)" strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />
      ))}
      <path d={`M${ahead}`} fill="none" stroke="#f6ecd6" strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
      {map.segments.map((s) => (
        <path key={s.id} d={s.path} fill="none" stroke={s.color} strokeWidth={2.8} strokeLinecap="round" />
      ))}
      <circle cx={x} cy={y} r={5} fill={kitColor} stroke="#fff" strokeWidth={1.8} />
    </svg>
  );
}
