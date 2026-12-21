import type { CoachState, Feel, Promotion, TrainingPlan } from '../game/coach';
import type { SegmentRecord } from '../game/quests';
import { isRouteId, type RouteId } from '../game/routes';
import type { RideMetrics } from '../game/rideMetrics';
import { emptyStats, type Stats } from '../game/stats';
import { initialLevelState, type LevelState } from '../game/xp';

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
export const SCHEMA_VERSION = 1;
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
  /** climbs completed: id, time (s), and whether it was a new best */
  climbs: { id: string; sec: number; best: boolean }[];
  /** sprints completed, likewise, with peak power (W); missing on rides before sprints */
  sprints?: { id: string; sec: number; best: boolean; peakW: number }[];
  /** XP from waystones, climbs and sprints (included in xpEarned) */
  questXp: number;
}

export interface ChallengeRecord {
  count: number;
  attempts: number;
  lastCompletedAt?: number;
  /** best avg power (bestAvg rules) */
  best?: number;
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
  /** best times and daily completions per climb, keyed by climb id */
  climbs: Record<string, SegmentRecord>;
  /** the same for sprints, keyed by sprint id */
  sprints: Record<string, SegmentRecord>;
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
  climbs: {},
  sprints: {},
  heightCm: DEFAULT_HEIGHT_CM,
  weightKg: DEFAULT_WEIGHT_KG,
});

/** Read a saved profile, filling any missing fields with defaults. */
export function migrate(raw: unknown): Profile {
  if (!raw || typeof raw !== 'object') return defaultProfile();
  const p = raw as Partial<Profile>;
  const base = defaultProfile();
  const levels = { ...base.levels, ...(p.levels ?? {}) };
  return {
    ...base,
    ...p,
    levels: { level: levels.level, xp: levels.xp, totalXp: levels.totalXp },
    cosmetics: { ...base.cosmetics, ...(p.cosmetics ?? {}) },
    settings: cleanSettings({ ...base.settings, ...(p.settings ?? {}) }, base.settings),
    stats: { ...base.stats, ...(p.stats ?? {}) },
    climbs: p.climbs && typeof p.climbs === 'object' ? p.climbs : {},
    sprints: p.sprints && typeof p.sprints === 'object' ? p.sprints : {},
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

export function loadProfile(storage: Storage | undefined = globalThis.localStorage): Profile {
  try {
    const s = storage?.getItem(STORAGE_KEY);
    return s ? migrate(JSON.parse(s)) : defaultProfile();
  } catch (e) {
    console.warn('Failed to load profile, starting fresh', e);
    return defaultProfile();
  }
}

export function saveProfile(p: Profile, storage: Storage | undefined = globalThis.localStorage) {
  const trimmed = { ...p, rides: p.rides.slice(-MAX_RIDES) };
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch (e) {
    console.warn('Failed to save profile', e);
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
