import { useMemo, type MouseEvent } from 'react';
import { getRoute, routeAt } from '../../game/routes';
import { SEGMENT_KINDS } from '../../game/segments';
import { onMap, ROAD_IDS, worldRoads } from '../../game/world/roads';
import { legAt, roundFacts, routeOf, START_IDS, STARTS, type StartId, type TripRoute } from '../../game/world/trip';
import { lakeFor } from '../../ride3d/lake/land';

/** the lines have a point this often along the road (m) */
const STEP_M = 40;
/** the way ahead is lit this far (m): past the next junction or two */
const AHEAD_M = 6000;

/** What a map of the world is drawn with, `size` px across: its roads, the lake, the climbs and sprints, and where anything is on it. */
function useDrawn(size: number) {
  return useMemo(() => {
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
}

/** The whole world from above, north up: every road, the way ahead lit, the climbs and sprints, the lake and the rider. */
export function WorldMap({ route, d, kitColor, size }: { route: TripRoute; d: number; kitColor: string; size: number }) {
  const map = useDrawn(size);
  // redrawn every so often: it hardly moves on a map this small
  const from = Math.floor(d / STEP_M) * STEP_M;
  const ahead = useMemo(() => Array.from({ length: AHEAD_M / STEP_M }, (_, i) => routeAt(route, from + i * STEP_M)).map((p) => map.point(p.x, p.z)).join('L'), [route, from, map]);
  const p = routeAt(route, d);
  const [x, y] = map.at(p.x, p.z);
  const here = worldRoads().roads[legAt(route, d).road].route;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="rv-minimap" role="img" aria-label={`Map of ${route.name}: you're on ${here.name}`}>
      <Land map={map} />
      <path d={`M${ahead}`} fill="none" stroke="#f6ecd6" strokeWidth={2.6} strokeLinejoin="round" strokeLinecap="round" opacity={0.85} />
      {map.segments.map((s) => (
        <path key={s.id} d={s.path} fill="none" stroke={s.color} strokeWidth={2.8} strokeLinecap="round" />
      ))}
      <circle cx={x} cy={y} r={5} fill={kitColor} stroke="#fff" strokeWidth={1.8} />
    </svg>
  );
}

/** the lake, and every road */
function Land({ map }: { map: ReturnType<typeof useDrawn> }) {
  return (
    <>
      {map.lake && <path d={map.lake} fill="#5fa8d8" opacity={0.35} />}
      {map.roads.map((r) => (
        <path key={r} d={r} fill="none" stroke="rgba(246, 236, 214, 0.32)" strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />
      ))}
    </>
  );
}

/** the map in the start picker is drawn this big, and shown as big as there's room for (px) */
const PICKER_PX = 200;

/**
 * Where a ride could begin: the loop it would go round lit, from a dot where it starts. A tap on a road picks the loop
 * that has it. It's for the eye: the names beside it are what a keyboard or a screen reader uses.
 */
export function StartMap({ start, onPick }: { start: StartId; onPick: (id: StartId) => void }) {
  const map = useDrawn(PICKER_PX);
  const rounds = useMemo(
    () =>
      START_IDS.map((id) => {
        const route = routeOf({ routeId: 'world', trip: { start: id, switched: [] } });
        const { lengthM } = roundFacts(STARTS[id].round);
        const at = Array.from({ length: Math.ceil(lengthM / STEP_M) + 1 }, (_, i) => routeAt(route, Math.min(lengthM, i * STEP_M))).map((p) => map.at(p.x, p.z));
        return { id, at, path: `M${at.map((p) => p.map((v) => v.toFixed(1)).join(',')).join('L')}` };
      }),
    [map],
  );
  const pick = (e: MouseEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [x, y] = [((e.clientX - box.left) / box.width) * PICKER_PX, ((e.clientY - box.top) / box.height) * PICKER_PX];
    const off = rounds.map(({ id, at }) => ({ id, m: Math.min(...at.map(([a, b]) => Math.hypot(a - x, b - y))) }));
    onPick(off.reduce((a, b) => (b.m < a.m ? b : a)).id);
  };
  const { path, at } = rounds.find((r) => r.id === start)!;
  return (
    <svg viewBox={`0 0 ${PICKER_PX} ${PICKER_PX}`} className="start-map" aria-hidden="true" onClick={pick}>
      <Land map={map} />
      <path d={path} fill="none" stroke="var(--gold)" strokeWidth={3.2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={at[0][0]} cy={at[0][1]} r={6} fill="var(--gold)" stroke="#1b1329" strokeWidth={2.5} />
    </svg>
  );
}
