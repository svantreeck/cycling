/**
 * A ride from start to finish, as plain functions: what the rider has, plus one reading from the trainer, gives what
 * they have now. Nothing here saves, shows or sends anything; the store does that with the results.
 */
import type { TrainerSample } from '../ble/trainer';
import { tiersReached, type AvatarTier } from '../game/avatarTiers';
import type { FitnessSystem } from '../game/challenges';
import type { Feel } from '../game/coach';
import { bikeSetupFor } from '../game/equipment';
import { DRAFT_MIN, draftSaving, inDraft, joinPacer, stepPacer, wheelGap, type Pacer } from '../game/pacer';
import { stepSpeed } from '../game/physics';
import { advanceQuests, emptyQuests, pauseQuests, stoppedFor, type QuestEvent, type QuestState } from '../game/quests';
import { bestPower, rideMetrics } from '../game/rideMetrics';
import { FTP_EFFORT_SEC } from '../game/insights';
import { lapsDone, routeAt, type RouteId } from '../game/routes';
import { addStats, statGains, statLevel, SYSTEMS } from '../game/stats';
import type { AchievementId } from '../game/achievements';
import { addRide } from '../game/totals';
import { addXp, levelProgress, rideXp } from '../game/xp';
import { routeOf, RUN_UP_M, type StartId, type Trip } from '../game/world/trip';
import { zoneFor } from '../game/zones';
import type { TrackPoint } from '../strava/track';
import type { Profile, RideSummary } from './persistence';

/** stopped pedaling for this long: the ride pauses, once the bike has all but stopped too */
export const IDLE_PAUSE_MS = 5000;
/** faster than this (m/s, about 7 mph), a bike whose rider isn't pedaling is coasting, not stopped */
const COASTING_MPS = 3;
/** a longer gap between readings (a Bluetooth hiccup) counts as this much */
const MAX_DT_MS = 5000;
/** rides shorter than this aren't kept */
const MIN_RIDE_SEC = 60;
/** heart rate is averaged only with at least this much of it */
const MIN_HR_SEC = 30;

export interface LiveRide {
  startedAt: number;
  elapsedSec: number;
  xp: number;
  /** watt-seconds (J) */
  joules: number;
  maxPower: number;
  zoneSec: number[];
  /** Σ (power / FTP)² × seconds; TSS = stress / 36 */
  stress: number;
  /** Σ bpm × seconds and the seconds it covers, for the average heart rate */
  hrBeats: number;
  hrSec: number;
  maxHr: number;
  lastT: number | null;
  idleMs: number;
  paused: boolean;
  challenges: { id: string; passed: boolean; xp: number; feel?: Feel }[];
  /** some of its power came from the simulator */
  simulated?: boolean;
  routeId: RouteId;
  /** through the world: where it began, and which way it went at the junctions */
  trip?: Trip;
  /** where along the route you are, from the place it starts at (m): it keeps growing lap after lap, and is a little less than 0 at first (RUN_UP_M) */
  routeD: number;
  quests: QuestState;
  /** the pacer riding with you, while one is */
  pacer?: Pacer;
}

export type Celebration =
  /** `cheaper`: they're not from riding, but from levels costing less XP than they did */
  | { kind: 'levelUp'; levels: number[]; tiers: AvatarTier[]; cheaper?: true }
  | { kind: 'star'; stars: number }
  | { kind: 'earned'; ids: AchievementId[] }
  | { kind: 'stat'; system: FitnessSystem; level: number };

/** The rider's speed along the road (m/s), and the trainer time it was worked out for. */
export interface Rolling {
  mps: number;
  lastT: number | null;
}

export const standstill = (): Rolling => ({ mps: 0, lastT: null });

export const newRide = (routeId: RouteId, startedAt: number, start: StartId = 'town'): LiveRide => ({
  startedAt,
  elapsedSec: 0,
  xp: 0,
  joules: 0,
  maxPower: 0,
  zoneSec: [0, 0, 0, 0, 0, 0, 0],
  stress: 0,
  hrBeats: 0,
  hrSec: 0,
  maxHr: 0,
  lastT: null,
  idleMs: 0,
  paused: false,
  challenges: [],
  routeId,
  ...(routeId === 'world' && { trip: { start, switched: [] } }),
  routeD: routeId === 'world' ? -RUN_UP_M : 0,
  quests: emptyQuests(),
});

/** How far you've ridden (m). */
export const riddenM = ({ routeId, routeD }: Pick<LiveRide, 'routeId' | 'routeD'>) => routeD + (routeId === 'world' ? RUN_UP_M : 0);

/** Going up from one level to another, with the titles it brings. */
export const levelUp = (from: number, to: number): Extract<Celebration, { kind: 'levelUp' }> => ({
  kind: 'levelUp',
  levels: Array.from({ length: to - from }, (_, i) => from + 1 + i),
  tiers: tiersReached(from, to),
});

/** Everything there was to celebrate on a ride, as one of each kind: all of its levels at once, and only the last star. */
export function together(all: Celebration[]): Celebration[] {
  const out: Celebration[] = [];
  for (const c of all) {
    const i = out.findIndex((o) => o.kind === c.kind && c.kind !== 'stat');
    const o = out[i];
    if (o?.kind === 'levelUp' && c.kind === 'levelUp') out[i] = { ...o, levels: [...o.levels, ...c.levels], tiers: [...o.tiers, ...c.tiers] };
    else if (o?.kind === 'earned' && c.kind === 'earned') out[i] = { ...o, ids: [...o.ids, ...c.ids] };
    else if (o) out[i] = c;
    else out.push(c);
  }
  return out;
}

/** Give the rider XP. A new level, or a star past the top one, is something to celebrate. */
export function gainXp(profile: Profile, xp: number): { profile: Profile; celebrations: Celebration[] } {
  if (xp <= 0) return { profile, celebrations: [] };
  const { state, levelsGained } = addXp(profile.levels, xp);
  const celebrations: Celebration[] = [];
  if (levelsGained.length) celebrations.push(levelUp(profile.levels.level, state.level));
  const { stars } = levelProgress(state);
  if (stars > levelProgress(profile.levels).stars) celebrations.push({ kind: 'star', stars });
  return { profile: { ...profile, levels: state }, celebrations };
}

export interface Reading {
  sample: TrainerSample;
  heartRate: number | null;
  /** from the simulator, not a trainer */
  simulated?: boolean;
  /** the pacer's power (W), if you want one along */
  pace?: number | null;
  /** ms, and the rider's own date */
  now: number;
  today: string;
}

export interface Advance {
  profile: Profile;
  ride: LiveRide;
  rolling: Rolling;
  /** road speed (km/h) */
  kph: number;
  /** the time this reading covers (ms), and whether the ride was moving (not paused) for it */
  dtMs: number;
  moving: boolean;
  events: QuestEvent[];
  celebrations: Celebration[];
  /** something the rider would hate to lose: a segment time or a new level */
  worthSaving: boolean;
}

const gapMs = (t: number, lastT: number | null) => (lastT == null ? 0 : Math.min(Math.max(0, t - lastT), MAX_DT_MS));

/**
 * Road speed after a reading. It comes from power, the rider's size (mass and drag) and their bike and kit, not the
 * trainer's flywheel, so it's the same in ERG and in any gear, and builds and fades with momentum. On a route, hills
 * slow you and descents carry you (in ERG too: ERG holds the watts, the hill sets the speed). In the pacer's draft
 * there's less air to push.
 */
export function roll(rolling: Rolling, sample: TrainerSample, profile: Profile, ride: LiveRide | null): Rolling {
  const grade = ride ? routeAt(routeOf(ride), ride.routeD).grade : 0;
  const dtSec = gapMs(sample.t, rolling.lastT) / 1000;
  const bike = inDraft(bikeSetupFor(profile.levels.level), ride?.pacer ? draftSaving(wheelGap(ride.pacer, ride.routeD)) : 0);
  const mps = ride?.paused ? 0 : stepSpeed(rolling.mps, sample.power, dtSec, profile, bike, grade);
  return { mps, lastT: sample.t };
}

/** Move the ride on by one reading. */
export function advanceRide(was: LiveRide, profile: Profile, before: Rolling, { sample, heartRate, simulated, pace, now, today }: Reading): Advance {
  const route = routeOf(was);
  const { pacer: along, ...alone } = was;
  const pacer = pace ? along ?? joinPacer(was.routeD, before.mps) : undefined;
  const ride: LiveRide = pacer ? { ...alone, pacer } : alone;
  const rolling = roll(before, sample, profile, ride);
  const dtMs = gapMs(sample.t, ride.lastT);
  const dt = dtMs / 1000;
  const idleMs = sample.power <= 0 && sample.cadence <= 0 ? ride.idleMs + dtMs : 0;
  // over a crest and down the other side there's no need to pedal, so it's only a stop once the speed has gone
  const paused = idleMs >= IDLE_PAUSE_MS && rolling.mps < COASTING_MPS;
  const moving = !paused && dtMs > 0;
  // a stop costs lap time, however long the trainer goes quiet for
  const sinceMs = ride.lastT == null ? 0 : Math.max(0, sample.t - ride.lastT);
  const stoppedMs = paused ? sinceMs : ride.idleMs >= IDLE_PAUSE_MS ? sinceMs - dtMs : 0;
  const quests = stoppedFor(ride.quests, stoppedMs / 1000);
  const still = { ...ride, lastT: sample.t, idleMs, paused, quests, ...(simulated && { simulated }) };
  const base = { rolling, kph: rolling.mps * 3.6, dtMs, moving };

  if (paused) {
    // stopping mid-segment ends the timed attempt
    const stop = pauseQuests(route, quests);
    return { ...base, rolling: { ...rolling, mps: 0 }, profile, ride: { ...still, quests: stop.quests, ...(pacer && { pacer: { ...pacer, mps: 0 } }) }, events: stop.events, celebrations: [], worthSaving: false };
  }
  if (!moving) return { ...base, profile, ride: still, events: [], celebrations: [], worthSaving: false };

  const nextD = ride.routeD + ((before.mps + rolling.mps) / 2) * dt;
  const elapsedSec = ride.elapsedSec + dt;
  const move = { prevD: ride.routeD, nextD, prevSec: ride.elapsedSec, nextSec: elapsedSec, power: sample.power, drafted: !!pacer && draftSaving(wheelGap(pacer, ride.routeD)) >= DRAFT_MIN };
  const step = advanceQuests(route, quests, profile.segments, move, today, now);

  const zoneSec = [...ride.zoneSec];
  if (sample.power > 0) zoneSec[zoneFor(sample.power, profile.ftp).id - 1] += dt;
  const pedaled = rideXp(sample.power, profile.ftp, dt);
  const timed = step.records !== profile.segments;
  const recorded = timed ? { ...profile, segments: step.records } : profile;
  const quested = gainXp(recorded, step.xp);
  const gained = gainXp(quested.profile, pedaled);
  const celebrations = [...quested.celebrations, ...gained.celebrations];

  return {
    ...base,
    profile: gained.profile,
    ride: {
      ...still,
      routeD: nextD,
      quests: step.quests,
      ...(pacer && pace && { pacer: stepPacer(pacer, pace, { d: ride.routeD, mps: before.mps }, dt, profile, bikeSetupFor(profile.levels.level), routeAt(route, pacer.d).grade) }),
      xp: ride.xp + step.xp + pedaled,
      elapsedSec,
      joules: ride.joules + sample.power * dt,
      maxPower: Math.max(ride.maxPower, sample.power),
      zoneSec,
      stress: ride.stress + (sample.power / profile.ftp) ** 2 * dt,
      ...(heartRate ? { hrBeats: ride.hrBeats + heartRate * dt, hrSec: ride.hrSec + dt, maxHr: Math.max(ride.maxHr, heartRate) } : {}),
    },
    events: step.events,
    celebrations,
    worthSaving: timed || celebrations.length > 0,
  };
}

/** The ride is over: its summary, and the rider with it in their history (`kept`, unless it was very short). */
export function finishRide(ride: LiveRide, profile: Profile, track: { points: TrackPoint[]; distance: number }) {
  const metrics = rideMetrics(track.points, profile.ftp);
  const best20 = bestPower(track.points, FTP_EFFORT_SEC);
  const summary: RideSummary = {
    id: `${ride.startedAt}`,
    startedAt: ride.startedAt,
    durationSec: Math.round(ride.elapsedSec),
    kj: Math.round(ride.joules / 1000),
    avgPower: ride.elapsedSec > 0 ? Math.round(ride.joules / ride.elapsedSec) : 0,
    maxPower: ride.maxPower,
    zoneSec: ride.zoneSec.map(Math.round),
    xpEarned: Math.round(ride.xp),
    challenges: ride.challenges,
    tss: Math.round(ride.stress / 36),
    distanceM: Math.round(track.distance),
    ...(ride.hrSec >= MIN_HR_SEC ? { avgHr: Math.round(ride.hrBeats / ride.hrSec), maxHr: ride.maxHr } : {}),
    route: {
      id: ride.routeId,
      ...(ride.trip && { trip: ride.trip }),
      laps: ride.trip ? ride.quests.laps : lapsDone(routeOf(ride), ride.routeD),
      waystones: ride.quests.waystones,
      segments: ride.quests.segments.map(({ xp: _, ...s }) => s),
      questXp: ride.quests.xp,
    },
    ...(metrics.cadence || metrics.aerobic ? { metrics } : {}),
    ...(best20 ? { best20W: Math.round(best20) } : {}),
    ...(ride.simulated && { simulated: true }),
  };
  if (ride.elapsedSec < MIN_RIDE_SEC) return { summary, profile, celebrations: [], kept: false };

  const stats = addStats(profile.stats, statGains(summary.zoneSec));
  const celebrations = SYSTEMS.flatMap((system): Celebration[] => {
    const { level } = statLevel(stats[system]);
    return level > statLevel(profile.stats[system]).level ? [{ kind: 'stat', system, level }] : [];
  });
  return { summary, profile: { ...profile, rides: [...profile.rides, summary], totals: addRide(profile.totals, summary), stats }, celebrations, kept: true };
}
