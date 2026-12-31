import { useMemo, type MouseEvent } from 'react';
import { elevationAhead, lapAt, lapsDone, routeAt, segmentsOf, type Route } from '../../game/routes';
import { SEGMENT_KINDS } from '../../game/segments';
import { aroundHere, roundFacts, routeOf, START_IDS, STARTS, type StartId, type TripRoute } from '../../game/world/trip';
import { Fit } from '../../look/Fit';
import { gradeColor } from '../../ride3d/guide';
import { trainNow } from '../../ride3d/rail';
import { useGame } from '../../store/gameStore';
import { M_PER_MILE, type SpeedUnit } from '../../units';
import { mapWords } from './cornerWords';
import { landMap, wayOn, whole, type LandMap } from './landMap';
import { dist, height } from './words';

/** the map is drawn this big, and shown as big as there's room for (points) */
const SIZE = 780;
/** the lines have a point this often along the road (m) */
const STEP_M = 40;
/** the way ahead is lit this far (m): past the next junction or two */
const AHEAD_M = 6000;

/** The road you're on, and where on it you are: in steps this map can show. */
function useHere() {
  const route = useGame((s) => routeOf(s.ride!) as TripRoute);
  const d = useGame((s) => Math.floor(s.ride!.routeD / STEP_M) * STEP_M);
  return { route, d, here: aroundHere(route, d) };
}

/** What goes with the map, in the corner: where you are in words, what comes next, and what the road does. */
export function WorldWords() {
  const { route, d, here } = useHere();
  const say = useGame((s) => mapWords(s, s.profile.settings.speedUnit));
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const lapFrom = useGame((s) => s.ride!.quests.lap?.startD);
  const round = lapAt(route, d, lapFrom);
  return (
    <div className="world-words">
      <Fit as="h2">{here.name}</Fit>
      <p>{here.region}</p>
      {round && <p className="world-at">{`Loop ${lapsDone(route, d) + 1}, ${dist(d - round.from, unit, false)} of ${dist(round.to - round.from, unit)}`}</p>}
      <Fit as="p" className="world-at">
        {say}
      </Fit>
      <RoadAhead route={route} d={d} unit={unit} />
    </div>
  );
}

/** The whole world from above, with you and the way ahead on it. The ride goes on under it. */
export function WorldMap() {
  const { route, d, here } = useHere();
  const map = useMemo(() => landMap(whole(SIZE)), []);
  const way = useMemo(() => wayOn(map, route, d, AHEAD_M, STEP_M), [map, route, d]);
  const p = routeAt(route, d);
  const [x, y] = map.at(p.x, p.z);
  const train = trainNow.s == null ? null : map.train(trainNow.s);
  return (
    <div className="world black" role="dialog" aria-label="World map">
      <svg className="world-map" viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={`You're on ${here.name}`}>
        <Land map={map} />
        <path d={way} fill="none" stroke="var(--white)" strokeWidth={6} strokeLinejoin="round" strokeLinecap="round" />
        <Timed map={map} />
        {train && <circle cx={train[0]} cy={train[1]} r={6} fill="var(--soft)" stroke="var(--block)" strokeWidth={3} />}
        <circle cx={x} cy={y} r={12} fill="var(--yellow)" stroke="var(--block)" strokeWidth={5} />
      </svg>
    </div>
  );
}

/** The lakes and rivers, the railway with its stations, and every road. */
function Land({ map }: { map: LandMap }) {
  return (
    <>
      <path d={map.lakes} fill="var(--water)" />
      <g fill="none" strokeLinejoin="round" strokeLinecap="round">
        <path d={map.rivers} stroke="var(--water)" strokeWidth={3} />
        <path d={map.rail} stroke="#5d6370" strokeWidth={1.6} />
        <path d={map.rail} stroke="#5d6370" strokeWidth={6} strokeLinecap="butt" strokeDasharray="1.6 7" />
        <path d={map.roads} stroke="var(--road)" strokeWidth={6} />
      </g>
      {map.stations.map(([x, y]) => (
        <rect key={x} x={x - 5} y={y - 5} width={10} height={10} fill="var(--soft)" stroke="var(--block)" strokeWidth={2} />
      ))}
    </>
  );
}

/** the climbs and sprints */
const Timed = ({ map }: { map: LandMap }) => (
  <g fill="none" strokeWidth={6} strokeLinejoin="round">
    <path d={map.climbs} stroke="var(--climb)" />
    <path d={map.sprints} stroke="var(--sprint)" />
  </g>
);

/** the drawing of the road ahead is so big (points), and has so many points */
const [W, H] = [340, 96];
const POINTS = 80;
/** a road that hardly rises isn't drawn as if it were steep (m) */
const RISES_M = 30;

/** The road's height over the next 2 miles or 3 km, in the colors of how steep it is, with the start and end of climbs and the sprints on it. */
function RoadAhead({ route, d, unit }: { route: Route; d: number; unit: SpeedUnit }) {
  const spanM = unit === 'mph' ? 2 * M_PER_MILE : 3000;
  const { pts, up, y } = useMemo(() => {
    const pts = elevationAhead(route, d, spanM, POINTS).map((p) => ({ ...p, grade: routeAt(route, p.d).grade }));
    const low = Math.min(...pts.map((p) => p.y));
    const rises = Math.max(RISES_M, Math.max(...pts.map((p) => p.y)) - low);
    return { pts, up: pts.slice(1).reduce((sum, p, i) => sum + Math.max(0, p.y - pts[i].y), 0), y: (v: number) => H - 8 - ((v - low) / rises) * (H - 16) };
  }, [route, d, spanM]);
  const x = (m: number) => (Math.min(spanM, Math.max(0, m - d)) / spanM) * W;
  const seen = (at: number) => at > d && at < d + spanM;
  const arches = route.segments.filter((s) => SEGMENT_KINDS[s.kind].uphill).flatMap((s) => [s.startM, s.endM].filter(seen));
  return (
    <figure className="road-ahead">
      <figcaption>
        The next {unit === 'mph' ? '2 mi' : '3 km'}, {height(up, unit)} up
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {pts.slice(1).map((p, i) => (
          // a hair wider, so that no seam shows between two
          <path key={i} d={`M${x(pts[i].d)} ${H}V${y(pts[i].y)}L${x(p.d) + 0.6} ${y(p.y)}V${H}Z`} fill={gradeColor(p.grade)} />
        ))}
        {segmentsOf(route, 'sprint')
          .filter((s) => s.endM > d && s.startM < d + spanM)
          .map((s) => (
            <rect key={s.startM} x={x(s.startM)} y={H - 6} width={x(s.endM) - x(s.startM)} height={6} fill="var(--sprint)" />
          ))}
        {arches.map((m) => (
          <rect key={m} x={x(m) - 1.5} y={0} width={3} height={H} fill="var(--white)" />
        ))}
      </svg>
    </figure>
  );
}

/** the map in the start picker is drawn this big (points) */
const PICKER = 200;

/**
 * Where a ride could begin: the loop it would go round lit, from a dot where it starts. A tap on a road picks the loop
 * that has it. It's for the eye: the names beside it are what a keyboard or a screen reader uses.
 */
export function StartMap({ start, onPick }: { start: StartId; onPick: (id: StartId) => void }) {
  const map = useMemo(() => landMap(whole(PICKER)), []);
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
    const [x, y] = [((e.clientX - box.left) / box.width) * PICKER, ((e.clientY - box.top) / box.height) * PICKER];
    const off = rounds.map(({ id, at }) => ({ id, m: Math.min(...at.map(([a, b]) => Math.hypot(a - x, b - y))) }));
    onPick(off.reduce((a, b) => (b.m < a.m ? b : a)).id);
  };
  const { path, at } = rounds.find((r) => r.id === start)!;
  return (
    <svg viewBox={`0 0 ${PICKER} ${PICKER}`} className="start-map" aria-hidden="true" onClick={pick}>
      <path d={map.lakes} fill="var(--water)" />
      <path d={map.rivers} fill="none" stroke="var(--water)" strokeWidth={1.3} />
      <path d={map.roads} fill="none" stroke="var(--road)" strokeWidth={2.4} strokeLinejoin="round" />
      <path d={path} fill="none" stroke="var(--white)" strokeWidth={3.2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={at[0][0]} cy={at[0][1]} r={6} fill="var(--yellow)" stroke="var(--block)" strokeWidth={2.5} />
    </svg>
  );
}
