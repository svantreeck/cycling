/** What a past ride is called, and where there are times to beat. */
import { riddenName } from '../../game/challenges';
import { getRoute, isSoloId, ROUTE_IDS, type SoloId } from '../../game/routes';
import { segmentTimes, type Segment, type SegmentKind, type SegmentRecords } from '../../game/segments';
import { START_IDS, STARTS, timedOn, type StartId } from '../../game/world/trip';
import type { RideRoute, RideSummary } from '../../store/persistence';
import { convertDistance, distanceLabel, type SpeedUnit } from '../../units';
import { height, segTime } from '../ride/words';

/** where a ride began */
export const whereOf = ({ id, trip }: RideRoute) => (isSoloId(id) ? getRoute(id).name : STARTS[trip?.start ?? 'town'].name);

/** "Threshold 2×10", "Ramp Test and Endurance 30" or, without a workout, "Silvermere, riding free". */
export function rideName({ challenges, route }: Pick<RideSummary, 'challenges' | 'route'>): string {
  const names = [...new Set(challenges.flatMap((c) => riddenName(c.id) ?? []))];
  if (names.length > 2) return `${names[0]} and ${names.length - 1} more`;
  return names.join(' and ') || (route ? `${whereOf(route)}, riding free` : 'Riding free');
}

/** The lands, and after them the routes that were ridden by themselves before there was a world, for whoever has times there: their roads weren't quite the same. */
export interface TimedPlace {
  name: string;
  /** which loop that is on the map */
  start?: StartId;
  timed: Segment[];
}

export function timedPlaces(records: SegmentRecords): TimedPlace[] {
  const lands = START_IDS.map((start) => {
    const { segments, lap } = timedOn(STARTS[start].round);
    return { name: STARTS[start].name, start, timed: [...segments, lap] };
  });
  const before = (id: SoloId) => {
    const { name, segments, lap } = getRoute(id);
    return { name, timed: [...segments, lap].filter((s) => segmentTimes(records[s.id]).length) };
  };
  return [...lands, ...ROUTE_IDS.map(before).filter((p) => p.timed.length)];
}

const KINDS: Record<SegmentKind, { name: string; how: string }> = {
  climb: { name: 'Climb', how: 'Timed from the arch at the bottom to the one at the top.' },
  hill: { name: 'Hill', how: 'Timed from the arch at the bottom to the one at the top.' },
  sprint: { name: 'Sprint', how: 'Timed from the green banner to the finish line.' },
  lap: { name: 'Lap', how: 'Timed from the start line around to it again, stops included.' },
};
export const howTimed = (kind: SegmentKind) => KINDS[kind].how;

/** from this long on it's miles or kilometers (m) */
const LONG_M = 1500;
/** "Climb, 2,313 ft" */
export const timedFacts = ({ kind, startM, endM }: Segment, unit: SpeedUnit) => {
  const m = endM - startM;
  return `${KINDS[kind].name}, ${m < LONG_M ? height(m, unit) : `${convertDistance(m, unit).toFixed(1)} ${distanceLabel(unit)}`}`;
};

/** What goes with a time that's deleted (0 = the best), and what doesn't. */
export function deletingWords(seg: Segment, times: { sec: number }[], i: number): string {
  const after = i > 0 ? '' : times[1] ? ` ${segTime(times[1].sec, seg.kind)} becomes your best.` : ' Then you have none here.';
  return `Delete ${segTime(times[i].sec, seg.kind)}?${after} Your XP and your rides stay.`;
}
