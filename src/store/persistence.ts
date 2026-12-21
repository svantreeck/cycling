import type { CoachState, Feel, Promotion, TrainingPlan } from '../game/coach';
import { isRouteId, type RouteId } from '../game/routes';
import type { SegmentKind, SegmentRecords } from '../game/segments';
import type { RideMetrics } from '../game/rideMetrics';
import { emptyStats, type Stats } from '../game/stats';
import { initialLevelState, type LevelState } from '../game/xp';
import { dropOldestTrack, TRACKS_KEY } from '../strava/track';

export type SpeedUnit = 'kmh' | 'mph';
/** How height and weight are shown and entered (stored as cm and kg either way). */
export type BodyUnit = 'imperial' | 'metric';
/** 3D graphics quality: Auto picks by device speed, Low forces the cheapest scene. */
export type GraphicsQuality = 'auto' | 'low';
/** Sky for the 3D ride scene. */
export type SkyTheme = 'dusk' | 'day';
/** 3D ride camera, in the order the camera button cycles through them. */
export const CAMERA_MODES = ['flow', 'low', 'chase', 'heli', 'diorama'] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];

export interface Settings {
  onboarded: boolean;
  speedUnit: SpeedUnit;
  bodyUnit: BodyUnit;
  /** share of the road gradient the trainer simulates in Sim mode, 0…1 */
  climbFeel: number;
  graphics: GraphicsQuality;
  sky: SkyTheme;
  /** the last camera picked in the ride view */
  camera: CameraMode;
  /** on climbs and sprints, a see-through rider sets the pace of your best time */
  ghost: boolean;
}

/** Climb feel choices offered in Profile, as fractions of the real gradient. */
export const CLIMB_FEEL_STEPS = [0.25, 0.5, 0.75, 1] as const;

export const STORAGE_KEY = 'cyclingquest.profile';
/** 1 → 2: climbs and sprints, kept apart until then, became `segments` (in the profile and in each ride). */
export const SCHEMA_VERSION = 2;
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
  /** metres (trainer-reported speed, or estimated from power); missing on older rides */
  distanceM?: number;
  /** heart rate (bpm), when a monitor was connected */
  avgHr?: number;
  maxHr?: number;
  /** post-ride check-in for the ride as a whole */
  feel?: Feel;
  /** cadence and heart-rate numbers the coach compares across rides; missing on older rides */
  metrics?: RideMetrics;
  /** the route ridden, and what happened on it; missing on rides before routes */
  route?: RideRoute;
}

export interface RideRoute {
  id: RouteId;
  laps: number;
  waystones: number;
  /** climbs and sprints finished: time (s), whether it was a new best, and peak power (W; missing on older climbs) */
  segments: { id: string; kind: SegmentKind; sec: number; best: boolean; peakW?: number }[];
  /** XP from waystones, climbs and sprints (included in xpEarned) */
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
  completed: Record<string, ChallengeRecord>;
  rides: RideSummary[];
  cosmetics: { kitColor: string };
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
  /** best times and daily completions for each climb and sprint, by segment id */
  segments: SegmentRecords;
  /** the route last ridden; free rides start there */
  lastRoute?: RouteId;
}

/** 5'10" and 180 lb */
export const DEFAULT_HEIGHT_CM = 177.8;
export const DEFAULT_WEIGHT_KG = 81.65;

export const defaultProfile = (): Profile => ({
  schemaVersion: SCHEMA_VERSION,
  name: 'Rider',
  ftp: 200,
  ftpHistory: [],
  levels: initialLevelState(),
  completed: {},
  rides: [],
  stats: emptyStats(),
  promotions: [],
  cosmetics: { kitColor: '#95a5a6' },
  settings: { onboarded: false, speedUnit: 'kmh', bodyUnit: 'imperial', climbFeel: 0.5, graphics: 'auto', sky: 'dusk', camera: 'flow', ghost: true },
  segments: {},
  heightCm: DEFAULT_HEIGHT_CM,
  weightKg: DEFAULT_WEIGHT_KG,
});

type OldResult = Omit<RideRoute['segments'][number], 'kind'>;
/** Schema 1 kept climbs and sprints apart. */
interface OldProfile extends Partial<Profile> {
  climbs?: SegmentRecords;
  sprints?: SegmentRecords;
}
type OldRoute = RideRoute & { climbs?: OldResult[]; sprints?: OldResult[] };

function withSegments(ride: RideSummary): RideSummary {
  if (!ride.route || Array.isArray(ride.route.segments)) return ride;
  const { climbs, sprints, ...route } = ride.route as OldRoute;
  const as = (kind: SegmentKind, list?: OldResult[]) => (Array.isArray(list) ? list : []).map((r) => ({ ...r, kind }));
  return { ...ride, route: { ...route, segments: [...as('climb', climbs), ...as('sprint', sprints)] } };
}

/** An object to spread, whatever a hand-edited file holds instead. */
const orEmpty = <T extends object>(x: T | undefined): Partial<T> => (x && typeof x === 'object' ? x : {});

/** Read a saved profile of any version, filling any missing fields with defaults. */
export function migrate(raw: unknown): Profile {
  if (!raw || typeof raw !== 'object') return defaultProfile();
  const { climbs, sprints, ...p } = raw as OldProfile;
  const base = defaultProfile();
  const levels = { ...base.levels, ...(p.levels ?? {}) };
  return {
    ...base,
    ...p,
    levels: { level: levels.level, xp: levels.xp, totalXp: levels.totalXp },
    cosmetics: { ...base.cosmetics, ...(p.cosmetics ?? {}) },
    settings: cleanSettings({ ...base.settings, ...(p.settings ?? {}) }, base.settings),
    stats: { ...base.stats, ...(p.stats ?? {}) },
    rides: (p.rides ?? []).map(withSegments),
    segments: { ...orEmpty(climbs), ...orEmpty(sprints), ...orEmpty(p.segments) } as SegmentRecords,
    lastRoute: isRouteId(p.lastRoute) ? p.lastRoute : undefined,
    schemaVersion: SCHEMA_VERSION,
  };
}

/** Hand-edited or imported files can hold any value: fall back to the default for anything out of range. */
function cleanSettings(s: Settings, d: Settings): Settings {
  const feel = Number(s.climbFeel);
  return {
    ...s,
    climbFeel: Number.isFinite(feel) && feel >= 0 && feel <= 1 ? feel : d.climbFeel,
    graphics: s.graphics === 'low' ? 'low' : 'auto',
    sky: s.sky === 'day' ? 'day' : 'dusk',
    camera: (CAMERA_MODES as readonly string[]).includes(s.camera) ? s.camera : d.camera,
    ghost: typeof s.ghost === 'boolean' ? s.ghost : d.ghost,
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
  if (!raw || !storage) return { profile: defaultProfile(), unreadable: false };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!looksLikeProfile(parsed)) throw new Error('Not a profile');
    return { profile: migrate(parsed), unreadable: false };
  } catch (e) {
    console.warn('Failed to load profile, keeping it aside and starting fresh', e);
    // out of its old place first, so there is always room for it in the new one
    storage.removeItem(STORAGE_KEY);
    if (!storeWithRoom(storage, `${UNREADABLE_PREFIX}${Date.now()}`, raw)) storeWithRoom(storage, STORAGE_KEY, raw);
    return { profile: defaultProfile(), unreadable: true };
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
