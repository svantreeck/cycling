/** What a ride came to, the way the page after it and Train's list of rides say it. */
import { riddenName } from '../../game/challenges';
import { isRouteId } from '../../game/routes';
import { KIND_ORDER, SEGMENT_KINDS, type SegmentKind } from '../../game/segments';
import { secOf, statGains, statLevel, SYSTEM_INFO, SYSTEMS, type Stats } from '../../game/stats';
import { climbOf } from '../../game/totals';
import { placeOf } from '../../game/world/trip';
import { ZONES } from '../../game/zones';
import type { RunOutcome } from '../../store/finishRun';
import type { RideSummary } from '../../store/persistence';
import { clock, convertDistance, distanceLabel, type SpeedUnit } from '../../units';
import { outcomeWords } from '../ride/outcomeWords';
import { height, segTime } from '../ride/words';

export interface Fact {
  value: string;
  unit?: string;
  label: string;
}

/** The ride in numbers. One from long ago doesn't have them all. */
export function rideFacts(r: RideSummary, unit: SpeedUnit): Fact[] {
  const { durationSec, distanceM, avgPower, maxPower, avgHr, maxHr, tss, kj, best20W, route } = r;
  const facts: (Fact | false)[] = [
    { value: clock(durationSec), label: 'riding' },
    distanceM != null && { value: convertDistance(distanceM, unit).toFixed(1), unit: distanceLabel(unit), label: route ? `${height(climbOf(r), unit)} up` : 'ridden' },
    { value: String(avgPower), unit: 'W', label: `average, ${maxPower} max` },
    avgHr != null && { value: String(avgHr), unit: 'bpm', label: `average, ${maxHr} max` },
    tss != null && { value: String(tss), unit: 'TSS', label: 'training load' },
    { value: kj.toLocaleString('en-US'), unit: 'kJ', label: 'of work' },
    best20W != null && { value: String(best20W), unit: 'W', label: 'best 20 minutes' },
  ];
  return facts.filter((f) => !!f);
}

export interface Timed {
  kind: SegmentKind;
  name: string;
  time: string;
  /** a new best */
  best: boolean;
  say: string;
}

/** The climbs, sprints and laps that were timed on a ride, in the order lists have them. */
export function timesOf({ route }: Pick<RideSummary, 'route'>): Timed[] {
  if (!route?.segments.length || !isRouteId(route.id)) return [];
  const { segments, laps } = placeOf(route.id);
  const named = new Map([...segments, ...laps].map((s) => [s.id, s.name]));
  return KIND_ORDER.flatMap((kind) =>
    route.segments
      .filter((s) => s.kind === kind)
      .map(({ id, sec, best, peakW, avgW, drafted }, i) => {
        const lap = kind === 'lap';
        const name = named.get(id) ?? SEGMENT_KINDS[kind].label;
        const { allOut } = SEGMENT_KINDS[kind];
        const watts = allOut ? peakW : avgW;
        const how = drafted ? ", in the pacer's draft" : allOut ? ' at the most' : ' on average';
        return {
          kind,
          name: lap ? `Lap ${i + 1}` : name,
          time: segTime(sec, kind),
          best,
          say: [lap && name.replace('Lap: ', ''), watts && `${watts} W${how}`].filter(Boolean).join(', '),
        };
      }),
  );
}

export interface ZoneRow {
  name: string;
  color: string;
  sec: number;
  /** what it added to your fitness there, and the level that took it to, if it's a new one */
  gain: number;
  level: number | null;
}

/** How long a ride was in each kind of effort, and what it built. `after`: your fitness since, for the ride you've just finished. */
export function zonesOf({ zoneSec }: Pick<RideSummary, 'zoneSec'>, after?: Stats): ZoneRow[] {
  const gains = statGains(zoneSec);
  const levelUp = (now: number, gain: number) => {
    const { level } = statLevel(now);
    // they're kept in tenths
    return level > statLevel(Math.round((now - gain) * 10) / 10).level ? level : null;
  };
  const [easy] = ZONES;
  return [
    { name: easy.name, color: easy.color, sec: zoneSec[0] ?? 0, gain: 0, level: null },
    ...SYSTEMS.map((s) => {
      const { name, color } = SYSTEM_INFO[s];
      return { name, color, sec: secOf(zoneSec, s), gain: Math.round(gains[s]), level: after ? levelUp(after[s], gains[s]) : null };
    }),
  ].filter((z) => Math.round(z.sec) > 0);
}

/** Where a ride's XP came from: together it's all of it. `outcome`: its last workout, if that has only just ended. */
export function earnedOn(r: Pick<RideSummary, 'xpEarned' | 'challenges' | 'route'>, outcome: RunOutcome | null = null): string[] {
  const line = (what: string, xp: number) => (xp > 0 ? [`${what}: ${xp.toLocaleString('en-US')} XP`] : []);
  const quests = r.route?.questXp ?? 0;
  const riding = r.xpEarned - quests - r.challenges.reduce((sum, c) => sum + c.xp, 0);
  const told = outcome ? r.challenges.slice(0, -1) : r.challenges;
  return [
    ...line('Riding', riding),
    ...line('Quests', quests),
    ...told.flatMap((c) => {
      const name = riddenName(c.id) ?? 'A workout';
      return c.passed ? line(name, c.xp) : [`${name}: ended early`];
    }),
    ...(outcome ? outcomeWords(outcome).lines : []),
  ];
}
