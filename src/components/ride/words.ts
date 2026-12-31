/** Distances, heights, slopes and times, the way the ride's screens say them. */
import { SEGMENT_KINDS, type SegmentKind } from '../../game/segments';
import type { Way } from '../../game/world/trip';
import { clock, convertDistance, convertHeight, distanceLabel, heightLabel, type SpeedUnit } from '../../units';

/** Distance in the rider's units, to 2 decimals under 10, else 1. */
export function dist(m: number, unit: SpeedUnit, withUnit = true) {
  const v = convertDistance(m, unit);
  return `${v.toFixed(v < 10 ? 2 : 1)}${withUnit ? ` ${distanceLabel(unit)}` : ''}`;
}

/** far from something, how far it is goes in bigger steps than near it: [near, the steps there, the steps further off] in feet and meters */
const STEPS = { mph: [200, 10, 50], kmh: [100, 10, 20] } as const;
/** from here it's miles or kilometers */
const FAR = 1000;

/** How far there's still to go, in steps that can be read as they count down: "600 ft", "0.8 mi". */
export function toGo(m: number, unit: SpeedUnit) {
  const [near, fine, coarse] = STEPS[unit];
  const v = convertHeight(m, unit);
  const step = v < near ? fine : coarse;
  const short = Math.max(step, Math.round(v / step) * step);
  return short < FAR ? `${short} ${heightLabel(unit)}` : `${convertDistance(m, unit).toFixed(1)} ${distanceLabel(unit)}`;
}

/** A height: "175 ft", "1,075 ft". */
export const height = (m: number, unit: SpeedUnit) => `${Math.round(convertHeight(m, unit)).toLocaleString('en-US')} ${heightLabel(unit)}`;

/** A way to go at a junction: how much of it there is, and how much of that is up. */
export const wayFacts = ({ lengthM, climbM }: Pick<Way, 'lengthM' | 'climbM'>, unit: SpeedUnit) => `${convertDistance(lengthM, unit).toFixed(1)} ${distanceLabel(unit)}, ${height(climbM, unit)} up`;

export const gradeLabel = (g: number) => `${g < 0 ? '−' : ''}${Math.abs(g).toFixed(1)}%`;

/** A climb or sprint time: sprints and hills to a tenth of a second (0:21.4), climbs and laps to the second (12:04). */
export function segClock(sec: number, kind: SegmentKind) {
  if (!SEGMENT_KINDS[kind].tenths) return clock(sec);
  const t = Math.max(0, Math.round(sec * 10) / 10);
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(1).padStart(4, '0')}`;
}

/** The same in words: "21.5 s", "1:12.4", "4:12". */
export const segTime = (sec: number, kind: SegmentKind) => (sec < 60 ? `${SEGMENT_KINDS[kind].tenths ? sec.toFixed(1) : Math.floor(sec)} s` : segClock(sec, kind));

/** The size of a gap to your best: sprints and hills in tenths (0.4 s), climbs and laps in whole seconds (5 s, or 1:05 past a minute). */
export function segGap(gap: number, kind: SegmentKind) {
  const a = Math.abs(gap);
  if (SEGMENT_KINDS[kind].tenths) return `${a.toFixed(1)} s`;
  const s = Math.round(a);
  return s >= 60 ? clock(s) : `${s} s`;
}
