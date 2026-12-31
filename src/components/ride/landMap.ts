/** The whole world as lines for a map, north up: its roads, its climbs and sprints, its waters, the railway, and where anything is on it. */
import { routeAt, type Route } from '../../game/routes';
import type { SegmentKind } from '../../game/segments';
import { onMap, ROAD_IDS, worldRoads } from '../../game/world/roads';
import { drawnAt, mapLines, mapRail, type Spot } from './mapLines';

type Point = readonly [number, number];

/** The part of the world that's on a map, and how big. */
interface Frame {
  /** points for each meter */
  scale: number;
  /** this place (m, as `onMap` has it) is so far from the map's upper left corner (points) */
  mid: Point;
  half: number;
}

/** the railway and the rivers are drawn at least this far from the road they run beside (points) */
const BESIDE = 3.8;
/** and all of it has this much room round it */
const MARGIN = 1.08;

const along = (r: Route, stepM: number, from = 0, to = r.lengthM) => Array.from({ length: Math.ceil((to - from) / stepM) + 1 }, (_, i) => routeAt(r, Math.min(to, from + i * stepM)));
const allRoads = () => ROAD_IDS.map((id) => worldRoads().roads[id].route);

/** The frame that has the whole world in a square `size` points across. */
export function whole(size: number): Frame {
  const spots = allRoads().flatMap((r) => along(r, 40)).map((p) => onMap(p.x, p.z));
  const range = (a: number[]) => [Math.min(...a), Math.max(...a)];
  const [[x0, x1], [y0, y1]] = [range(spots.map(([x]) => x)), range(spots.map(([, y]) => y))];
  return { scale: size / (Math.max(x1 - x0, y1 - y0) * MARGIN), mid: [(x0 + x1) / 2, (y0 + y1) / 2], half: size / 2 };
}

/** `stepM`: the lines have a point this often; `beside`: see BESIDE. */
export function landMap({ scale, mid: [mx, my], half }: Frame, { stepM = 40, beside = BESIDE } = {}) {
  const at = (x: number, z: number): Point => {
    const [px, py] = onMap(x, z);
    return [(px - mx) * scale + half, (py - my) * scale + half];
  };
  const line = (spots: Spot[]) => `M${spots.map((p) => at(p.x, p.z).map((v) => v.toFixed(1)).join(',')).join('L')}`;
  /** what runs beside a road is so many meters off it on the map */
  const gap = beside / scale;
  const { rail, stations, rivers, lakes } = mapLines(gap);
  const segments = (...kinds: SegmentKind[]) =>
    allRoads()
      .flatMap((r) => r.segments.filter((s) => kinds.includes(s.kind)).map((s) => line(along(r, stepM, s.startM, s.endM))))
      .join('');
  return {
    at,
    line,
    rail: line(rail),
    stations: stations.map((p) => at(p.x, p.z)),
    /** the train, `s` meters along its railway */
    train: (s: number) => {
      const p = drawnAt(mapRail(), s, gap);
      return at(p.x, p.z);
    },
    rivers: rivers.map(line).join(''),
    lakes: lakes.map((spots) => `${line(spots)}Z`).join(''),
    roads: allRoads().map((r) => line(along(r, stepM))).join(''),
    climbs: segments('climb', 'hill'),
    sprints: segments('sprint'),
  };
}
export type LandMap = ReturnType<typeof landMap>;

/** The way ahead on `route`, from d on for so many meters: the same line for as long as you're between two of its points. */
export const wayOn = (map: LandMap, route: Route, d: number, spanM: number, stepM = 20) => map.line(Array.from({ length: Math.ceil(spanM / stepM) + 1 }, (_, i) => routeAt(route, d + i * stepM)));
