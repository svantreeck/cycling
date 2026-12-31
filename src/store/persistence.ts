import type { AchievementId } from '../game/achievements';
import { totalsOf, withWorld, type Totals } from '../game/totals';
import { cleanCosmetics, defaultCosmetics, type Cosmetics } from '../game/look';
import type { CoachState, Feel, Promotion, TrainingPlan } from '../game/coach';
import { isSoloId, LAND_DEFS, timesUnder, type RouteId } from '../game/routes';
import { VALLEY_LINE_M, worldId } from '../game/world/roads';
import { isStartId, startIn, type StartId, type Trip } from '../game/world/trip';
import { lineMoved, type SegmentKind, type SegmentRecords } from '../game/segments';
import type { RideMetrics } from '../game/rideMetrics';
import { emptyStats, type Stats } from '../game/stats';
import { initialLevelState, ontoThisCurve, type LevelState } from '../game/xp';
import { cleanSettings, DEFAULT_SETTINGS, fromOldPicture, type Settings } from '../settings';
import { unitsFor } from '../units';
import { dropOldestTrack, TRACKS_KEY } from '../strava/track';

export const STORAGE_KEY = 'cyclingquest.profile';
/**
 * 1 → 2: climbs and sprints, kept apart until then, became `segments` (in the profile and in each ride).
 * 2 → 3: `settings.picture` is only there if the rider picked it. Until then it was 'smooth77' for everyone who hadn't.
 * 3 → 4: levels cost different amounts of XP (game/xp.ts), so riders move up to the level their lifetime XP is worth.
 * 4 → 5: `settings.graphics` has a Medium, which was called High, and High and `smooth` took the place of `picture`.
 * 5 → 6: Willow Valley's start line is further up its road, so that's where the splits of its lap times begin.
 */
export const SCHEMA_VERSION = 6;
const MAX_RIDES = 200;

export interface RideSummary {
  id: string;
  startedAt: number;
  durationSec: number;
  kj: number;
  avgPower: number;
  maxPower: number;
  /** seconds per zone, index 0 = Z1 */
  zoneSec: number[];
  xpEarned: number;
  challenges: { id: string; passed: boolean; xp: number; feel?: Feel }[];
  /** training stress score; missing on rides saved before it was tracked */
  tss?: number;
  /** meters (trainer-reported speed, or estimated from power); missing on older rides */
  distanceM?: number;
  /** heart rate (bpm), when a monitor was connected */
  avgHr?: number;
  maxHr?: number;
  /** post-ride check-in for the ride as a whole */
  feel?: Feel;
  /** cadence and heart-rate numbers the coach compares across rides; missing on older rides */
  metrics?: RideMetrics;
  /** best average power held for 20 minutes without a pause (W); missing on shorter and older rides */
  best20W?: number;
  /** ridden on the simulator, at least in part; older rides don't say */
  simulated?: boolean;
  /** the route ridden, and what happened on it; missing on rides before routes */
  route?: RideRoute;
}

export interface RideRoute {
  id: RouteId;
  /** through the world: which way the ride went */
  trip?: Trip;
  laps: number;
  /** kilometers that earned their XP */
  waystones: number;
  /** climbs and sprints finished: time (s), whether it was a new best, and peak power (W; missing on older climbs) */
  segments: { id: string; kind: SegmentKind; sec: number; best: boolean; peakW?: number; avgW?: number; drafted?: true }[];
  /** XP from kilometers, laps, climbs and sprints (included in xpEarned) */
  questXp: number;
}

export interface ChallengeRecord {
  count: number;
  attempts: number;
  lastCompletedAt?: number;
}

export interface Profile {
  schemaVersion: number;
  name: string;
  ftp: number;
  ftpHistory: { at: number; ftp: number }[];
  levels: LevelState;
  /** the level before schema 4 moved them up, until they've been shown what that brought */
  movedUpFrom?: number;
  completed: Record<string, ChallengeRecord>;
  rides: RideSummary[];
  /** everything ridden, for good (never trimmed, unlike `rides`) */
  totals: Totals;
  /** feats done, and when */
  achievements: Partial<Record<AchievementId, number>>;
  /** what the rider wears and rides on; looks only (see game/look.ts) */
  cosmetics: Cosmetics;
  settings: Settings;
  /** for road speed: mass and drag (see game/physics.ts) */
  heightCm: number;
  weightKg: number;
  /** local date (YYYY-MM-DD) today's-ride bonus was last claimed */
  bonusClaimedOn?: string;
  /** the rider's goal and weekly availability; the coach uses defaults when unset */
  plan?: TrainingPlan;
  /** lifetime fitness-stat points per system (never trimmed, unlike `rides`) */
  stats: Stats;
  /** training blocks completed with a passed FTP retest; the count is the rider's rank */
  promotions: Promotion[];
  /** the rider's answers to coach suggestions */
  coach?: CoachState;
  /** best times and daily completions for each climb, sprint and full lap, by segment id */
  segments: SegmentRecords;
  /** where in the world the last ride began */
  lastStart?: StartId;
}

/** until they've said what they're called */
export const DEFAULT_NAME = 'Rider';
/** 5'10" and 180 lb */
export const DEFAULT_HEIGHT_CM = 177.8;
export const DEFAULT_WEIGHT_KG = 81.65;

export const defaultProfile = (): Profile => ({
  schemaVersion: SCHEMA_VERSION,
  name: DEFAULT_NAME,
  ftp: 200,
  ftpHistory: [],
  levels: initialLevelState(),
  completed: {},
  rides: [],
  stats: emptyStats(),
  promotions: [],
  totals: totalsOf([]),
  achievements: {},
  cosmetics: defaultCosmetics(),
  settings: { ...DEFAULT_SETTINGS },
  segments: {},
  heightCm: DEFAULT_HEIGHT_CM,
  weightKg: DEFAULT_WEIGHT_KG,
});

/** Someone opening the app for the first time, with the units of where they are. */
export const newProfile = (): Profile => {
  const p = defaultProfile();
  return { ...p, settings: { ...p.settings, ...unitsFor() } };
};

type OldResult = Omit<RideRoute['segments'][number], 'kind'>;
/** Schema 1 kept climbs and sprints apart. */
interface OldProfile extends Partial<Profile> {
  climbs?: SegmentRecords;
  sprints?: SegmentRecords;
  /** before the world, a ride was on a route of its own */
  lastRoute?: unknown;
}
type OldRoute = RideRoute & { climbs?: OldResult[]; sprints?: OldResult[] };

function withSegments(ride: RideSummary): RideSummary {
  if (!ride.route || Array.isArray(ride.route.segments)) return ride;
  const { climbs, sprints, ...route } = ride.route as OldRoute;
  const as = (kind: SegmentKind, list?: OldResult[]) => (Array.isArray(list) ? list : []).map((r) => ({ ...r, kind }));
  return { ...ride, route: { ...route, segments: [...as('climb', climbs), ...as('sprint', sprints)] } };
}

/** Its line was where the valley's road begins. */
function withLineMoved(segments: SegmentRecords): SegmentRecords {
  const { valley } = LAND_DEFS;
  const lap = worldId(`${timesUnder(valley)}:lap`);
  return segments[lap] ? { ...segments, [lap]: lineMoved(segments[lap], VALLEY_LINE_M / valley.lengthM) } : segments;
}

/** An object to spread, whatever a hand-edited file holds instead. */
const orEmpty = <T extends object>(x: T | undefined): Partial<T> => (x && typeof x === 'object' ? x : {});

/** Read a saved profile of any version, filling any missing fields with defaults. */
export function migrate(raw: unknown): Profile {
  if (!raw || typeof raw !== 'object') return defaultProfile();
  const { climbs, sprints, lastRoute, ...p } = raw as OldProfile;
  const base = defaultProfile();
  const rides = (p.rides ?? []).map(withSegments);
  const { level, xp, totalXp } = { ...base.levels, ...(p.levels ?? {}) };
  const saved: LevelState = { level, xp, totalXp };
  const version = p.schemaVersion ?? 1;
  const levels = version < 4 ? ontoThisCurve(saved) : saved;
  const segments = { ...orEmpty(climbs), ...orEmpty(sprints), ...orEmpty(p.segments) } as SegmentRecords;
  const { picture, ...old } = (p.settings ?? {}) as Partial<Settings> & { picture?: string };
  const settings = version < 5 ? fromOldPicture({ ...old, picture: version < 3 && picture === 'smooth77' ? undefined : picture }) : old;
  return {
    ...base,
    ...p,
    levels,
    ...(levels.level > level && { movedUpFrom: level }),
    cosmetics: cleanCosmetics(p.cosmetics),
    settings: cleanSettings(settings as Partial<Settings>),
    stats: { ...base.stats, ...(p.stats ?? {}) },
    rides,
    // rides from before there were totals count too
    totals: p.totals ? withWorld({ ...base.totals, ...p.totals }, rides) : totalsOf(rides),
    achievements: { ...orEmpty(p.achievements) },
    segments: version < 6 ? withLineMoved(segments) : segments,
    // who last rode one of the routes from before the world starts in the same land
    lastStart: isStartId(p.lastStart) ? p.lastStart : isSoloId(lastRoute) ? startIn(lastRoute) : undefined,
    schemaVersion: SCHEMA_VERSION,
  };
}

const isQuotaError = (e: unknown) => e instanceof Error && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');

/**
 * Store a value, making room when storage is full by deleting ride tracks, oldest first: they're by far the biggest
 * thing kept, and only needed to export a ride. False when it couldn't be stored; the tracks are then left alone.
 */
function storeWithRoom(storage: Storage, key: string, value: string): boolean {
  let tracks: string | null = null;
  for (;;) {
    try {
      storage.setItem(key, value);
      return true;
    } catch (e) {
      try {
        tracks ??= storage.getItem(TRACKS_KEY);
        if (isQuotaError(e) && dropOldestTrack(storage)) continue;
        if (tracks) storage.setItem(TRACKS_KEY, tracks);
      } catch {
        // storage is off altogether: nothing more to try
      }
      console.warn(`Failed to save ${key}`, e);
      return false;
    }
  }
}

/** Could this parsed value be a saved profile? The parts the app can't start without must have the right shape. */
function looksLikeProfile(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const p = raw as Partial<Profile>;
  return (p.rides === undefined || Array.isArray(p.rides)) && (p.levels === undefined || (typeof p.levels === 'object' && p.levels !== null));
}

/** Saved data that couldn't be read is kept under this, plus when it was found. */
export const UNREADABLE_PREFIX = `${STORAGE_KEY}.unreadable.`;

/**
 * Read the saved profile. One that can't be read is moved aside, never overwritten, and a fresh one starts;
 * `unreadable` then says so.
 */
export function readProfile(storage: Storage | undefined = globalThis.localStorage): { profile: Profile; unreadable: boolean } {
  let raw: string | null | undefined;
  try {
    raw = storage?.getItem(STORAGE_KEY);
  } catch (e) {
    console.warn('Storage is not available', e);
  }
  if (!raw || !storage) return { profile: newProfile(), unreadable: false };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!looksLikeProfile(parsed)) throw new Error('Not a profile');
    return { profile: migrate(parsed), unreadable: false };
  } catch (e) {
    console.warn('Failed to load profile, keeping it aside and starting fresh', e);
    // out of its old place first, so there is always room for it in the new one
    storage.removeItem(STORAGE_KEY);
    if (!storeWithRoom(storage, `${UNREADABLE_PREFIX}${Date.now()}`, raw)) storeWithRoom(storage, STORAGE_KEY, raw);
    return { profile: newProfile(), unreadable: true };
  }
}

/** The most recent saved data that couldn't be read, exactly as it was, or null. */
export function unreadableCopy(storage: Storage | undefined = globalThis.localStorage): string | null {
  try {
    if (!storage) return null;
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)!).filter((k) => k.startsWith(UNREADABLE_PREFIX));
    const latest = keys.sort().at(-1);
    return latest ? storage.getItem(latest) : null;
  } catch {
    return null;
  }
}

/** Save the profile. False when it couldn't be: the rider needs to know, since closing the app would lose it. */
export function saveProfile(p: Profile, storage: Storage | undefined = globalThis.localStorage): boolean {
  const trimmed = { ...p, rides: p.rides.slice(-MAX_RIDES) };
  return !!storage && storeWithRoom(storage, STORAGE_KEY, JSON.stringify(trimmed));
}

/**
 * Whether the browser has promised not to clear our data by itself (when the device runs low on space, say). `ask`
 * requests that promise: most browsers decide by how much the app is used, Firefox asks the rider.
 */
export async function storageProtected(ask: boolean): Promise<boolean> {
  try {
    const s = globalThis.navigator?.storage;
    if (!s?.persisted) return false;
    return (await s.persisted()) || (ask && (await s.persist()));
  } catch {
    return false;
  }
}

export function exportProfile(p: Profile): string {
  return JSON.stringify(p, null, 2);
}

export function importProfile(json: string): Profile {
  const parsed = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed == null || !('levels' in parsed)) {
    throw new Error("That file doesn't look like a Cadence Quest profile.");
  }
  return migrate(parsed);
}
