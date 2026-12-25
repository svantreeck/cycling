/** Small pieces the ride view shares: icons, the route minimap and the elevation strip. */
import { useMemo } from 'react';
import { elevationAhead, lapPos, routeAt, segmentsOf, type Route } from '../../game/routes';
import { SEGMENT_KINDS, type SegmentKind } from '../../game/segments';
import { isTrip } from '../../game/world/trip';
import { lakeFor } from '../../ride3d/lake/land';
import { railFor, trainNow } from '../../ride3d/rail';
import { riverFor } from '../../ride3d/river';
import { gradeColor } from '../../ride3d/guide';
import { WorldMap } from './WorldMap';
import { M_PER_MILE, clock, convertDistance, distanceLabel, fmtClimb, type SpeedUnit } from '../../units';

const PATHS = {
  pause: 'M7 5h3v14H7zM14 5h3v14h-3z',
  play: 'M8 5l11 7-11 7z',
  skip: 'M6 5l9 7-9 7zM17 5h2v14h-2z',
  minus: 'M5 11h14v2H5z',
  plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
  camera: 'M4 7h3l2-2h6l2 2h3v12H4zM12 10a3 3 0 100 6 3 3 0 000-6z',
  down: 'M7 10l5 5 5-5z',
  up: 'M7 14l5-5 5 5z',
  flag: 'M6 3h2v18H6zM8 4h10l-2 4 2 4H8z',
  menu: 'M4 6h16v2.2H4zM4 10.9h16v2.2H4zM4 15.8h16V18H4z',
  undo: 'M12.5 8c-2.65 0-5.05 1-6.9 2.6L2 7v9h9l-3.62-3.62c1.39-1.16 3.16-1.88 5.12-1.88 3.54 0 6.55 2.31 7.6 5.5l2.37-.78C21.08 11.03 17.15 8 12.5 8z',
  close: 'M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z',
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d={PATHS[name]} />
    </svg>
  );
}

export const gradeLabel = (g: number) => `${g < 0 ? '−' : ''}${Math.abs(g).toFixed(1)}%`;

/** Distance in the rider's units, to 2 decimals under 10, else 1. */
export function dist(m: number, unit: SpeedUnit, withUnit = true) {
  const v = convertDistance(m, unit);
  return `${v.toFixed(v < 10 ? 2 : 1)}${withUnit ? ` ${distanceLabel(unit)}` : ''}`;
}

/** A climb or sprint time: sprints to a tenth of a second (0:21.4), climbs to the second (12:04). */
export function segClock(sec: number, kind: SegmentKind) {
  if (!SEGMENT_KINDS[kind].tenths) return clock(sec);
  const t = Math.max(0, Math.round(sec * 10) / 10);
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, '0')}`;
}

/** The size of a gap to your best: sprints in tenths (0.4 s), climbs in whole seconds (5 s, or 1:05 past a minute). */
export function segGap(gap: number, kind: SegmentKind) {
  const a = Math.abs(gap);
  if (SEGMENT_KINDS[kind].tenths) return `${a.toFixed(1)} s`;
  const s = Math.round(a);
  return s >= 60 ? clock(s) : `${s} s`;
}

/** the map's lines have a point this often along the road (m) */
const MAP_STEP_M = 20;
/** a railway or a river is drawn this far from the road: to scale, it would be hidden under it (px on a 160 px map) */
const SIDE_GAP_PX = 6;
/** and drawn swinging across the road over this distance: to scale, each crossing would be a sharp kink (m) */
const SIDE_SWING_M = 1100;
/** a shorter swing for the river, whose bridges are closer together (m) */
const RIVER_SWING_M = 620;

/** Top-down map of the loop with the climbs, the sprints, the waystones, the railway and its train, the river or the lake, and the rider. */
export function MiniMap({ route, d, kitColor, size = 160 }: MapProps) {
  return isTrip(route) ? <WorldMap route={route} d={d} kitColor={kitColor} size={size} /> : <LoopMap route={route} d={d} kitColor={kitColor} size={size} />;
}
interface MapProps {
  route: Route;
  d: number;
  kitColor: string;
  size?: number;
}

function LoopMap({ route, d, kitColor, size }: Required<MapProps>) {
  const map = useMemo(() => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < route.xs.length; i++) {
      minX = Math.min(minX, route.xs[i]);
      maxX = Math.max(maxX, route.xs[i]);
      minZ = Math.min(minZ, route.zs[i]);
      maxZ = Math.max(maxZ, route.zs[i]);
    }
    const span = Math.max(maxX - minX, maxZ - minZ) * 1.12;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const px = (x: number) => ((x - cx) / span + 0.5) * size;
    const pz = (z: number) => ((z - cz) / span + 0.5) * size;
    const path = (from: number, to: number, close = false) => {
      let s = '';
      const n = route.xs.length;
      for (let m = from; m <= to; m += MAP_STEP_M) {
        const i = Math.round(m / route.stepM) % n;
        s += `${s ? 'L' : 'M'}${px(route.xs[i]).toFixed(1)},${pz(route.zs[i]).toFixed(1)}`;
      }
      return close ? `${s}Z` : s;
    };
    const rail = railFor(route);
    /** a point `side` of the road (1 right, -1 left), at the distance the lines beside it are drawn */
    const beside = (at: number, side: number) => {
      const p = routeAt(route, at);
      const l = side * (size / 160) * SIDE_GAP_PX;
      return [px(p.x) - p.dz * l, pz(p.z) + p.dx * l] as const;
    };
    const railAt = (at: number) => beside(at, rail!.sideAt(at, SIDE_SWING_M));
    const lineOf = (from: number, to: number, point: (at: number) => readonly [number, number]) => {
      const pts: string[] = [];
      for (let at = from; at <= to; at += MAP_STEP_M) pts.push(point(at).map((v) => v.toFixed(1)).join(','));
      return `M${pts.join('L')}`;
    };
    const river = riverFor(route);
    const lake = lakeFor(route);
    const [from, to] = river ? [river.dAt(0), river.dAt(river.lengthM)] : [0, 0];
    const riverAt = (at: number) => beside(at, river!.sideAt(at, RIVER_SWING_M));
    return {
      px,
      pz,
      rail,
      railAt,
      line: rail && lineOf(rail.dAt(rail.mouths[0]), rail.dAt(rail.mouths[1]), railAt),
      river: river && lineOf(from, to, riverAt),
      lakes: river ? [from, to].map(riverAt) : [],
      lake: lake && `M${lake.shoreline.map(([x, z]) => `${px(x).toFixed(1)},${pz(z).toFixed(1)}`).join('L')}Z`,
      loop: path(0, route.lengthM, true),
      segments: route.segments.map((s) => ({ id: s.id, color: SEGMENT_KINDS[s.kind].color, path: path(s.startM, s.endM) })),
      start: routeAt(route, 0),
    };
  }, [route, size]);
  const p = routeAt(route, d);
  const at = lapPos(route, d);
  const train = map.rail && trainNow.s != null ? map.railAt(map.rail.dAt(trainNow.s)) : null;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="rv-minimap" role="img" aria-label={`Map of ${route.name}`}>
      {/* one quiet line, so the route stays the thing you see first */}
      {map.line && <path d={map.line} fill="none" stroke="#c9a27c" strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round" opacity={0.5} />}
      {map.river && (
        <g opacity={0.6}>
          <path d={map.river} fill="none" stroke="#5fa8d8" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
          {map.lakes.map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r={3.2} fill="#5fa8d8" />
          ))}
        </g>
      )}
      {map.lake && <path d={map.lake} fill="#5fa8d8" opacity={0.35} />}
      <path d={map.loop} fill="none" stroke="rgba(246, 236, 214, 0.35)" strokeWidth={4} strokeLinejoin="round" />
      {map.segments.map((s) => (
        <path key={s.id} d={s.path} fill="none" stroke={s.color} strokeWidth={4} strokeLinecap="round" />
      ))}
      {route.waystones.map((w) => {
        const q = routeAt(route, w);
        return <circle key={w} cx={map.px(q.x)} cy={map.pz(q.z)} r={2.6} fill={w < at ? '#ffd54f' : 'rgba(246, 236, 214, 0.5)'} />;
      })}
      <rect x={map.px(map.start.x) - 3} y={map.pz(map.start.z) - 3} width={6} height={6} fill="#f6ecd6" />
      {train && <circle cx={train[0]} cy={train[1]} r={2.4} fill="#e0b88f" />}
      <circle cx={map.px(p.x)} cy={map.pz(p.z)} r={6.5} fill={kitColor} stroke="#fff" strokeWidth={2} />
    </svg>
  );
}

/** how far ahead the profile shows (m): a round number in the rider's units, 2 miles or 3 km */
const profileSpan = (unit: SpeedUnit) => (unit === 'mph' ? 2 * M_PER_MILE : 3000);

/** The road's height over the next 2 miles or 3 km, colored by gradient, with climb arches marked. */
export function ElevationStrip({ route, d, unit, height = 46 }: { route: Route; d: number; unit: SpeedUnit; height?: number }) {
  const spanM = profileSpan(unit);
  // redraw every 10 m: enough for a strip this size
  const from = Math.floor(d / 10) * 10;
  const { pts, lo, hi } = useMemo(() => {
    const pts = elevationAhead(route, from, spanM, 90).map((p) => ({ ...p, g: routeAt(route, p.d).grade }));
    let lo = Math.min(...pts.map((p) => p.y));
    const top = Math.max(...pts.map((p) => p.y));
    const span = Math.max(30, top - lo);
    lo -= span * 0.1;
    return { pts, lo, hi: lo + span * 1.25 };
  }, [route, from, spanM]);
  const W = 300;
  const x = (m: number) => ((m - from) / spanM) * W;
  const y = (v: number) => height - ((v - lo) / (hi - lo)) * height;
  // a loop comes round again; an open road doesn't
  const rounds = route.open ? [0] : [0, route.lengthM, 2 * route.lengthM];
  const laps = (m: number) => rounds.map((k) => m + k).filter((x) => x >= from && x <= from + spanM);
  const marks = route.segments.filter((s) => SEGMENT_KINDS[s.kind].uphill).flatMap((c) => [c.startM, c.endM].flatMap(laps));
  // sprints: a green band from banner to line
  const sprints = segmentsOf(route, 'sprint').flatMap((s) => rounds.map((k) => [s.startM + k, s.endM + k])).filter(([a, b]) => b >= from && a <= from + spanM);
  const label = unit === 'mph' ? `Next ${convertDistance(spanM, unit).toFixed(1)} mi` : `Next ${spanM / 1000} km`;
  return (
    <div className="rv-elev">
      <div className="rv-elev-head">
        <span>{label}</span>
        <span className="rv-elev-gain">
          ↑ {fmtClimb(pts.slice(1).reduce((a, p, i) => a + Math.max(0, p.y - pts[i].y), 0), unit)}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" style={{ height }} aria-hidden="true">
        {pts.slice(1).map((p, i) => {
          const q = pts[i];
          return (
            <polygon key={i} points={`${x(q.d)},${height} ${x(q.d)},${y(q.y)} ${x(p.d)},${y(p.y)} ${x(p.d)},${height}`} fill={gradeColor(p.g)} opacity={0.85} />
          );
        })}
        {sprints.map(([a, b]) => (
          <rect key={a} x={x(Math.max(from, a))} width={x(Math.min(from + spanM, b)) - x(Math.max(from, a))} y={0} height={height} fill={SEGMENT_KINDS.sprint.color} opacity={0.3} />
        ))}
        {marks.map((m) => (
          <line key={m} x1={x(m)} x2={x(m)} y1={0} y2={height} stroke="#f6ecd6" strokeDasharray="3 3" opacity={0.7} vectorEffect="non-scaling-stroke" />
        ))}
        <line x1={1} x2={1} y1={0} y2={height} stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}
