/** What the rider can set in Settings, or picks during a ride and finds the same next time. */
import { isIOS, isPad } from './device';
import type { BodyUnit, SpeedUnit } from './units';

/**
 * 3D graphics quality. Low, Medium and Ultra each draw more than the one before; High is Ultra drawn smaller and made bigger
 * again. Auto starts with what suits the device and gives up what it's too slow for; the others stay as picked.
 */
export const GRAPHICS = ['auto', 'low', 'medium', 'high', 'ultra'] as const;
export type GraphicsQuality = (typeof GRAPHICS)[number];
/** High is drawn at this share of the width and height */
export const HIGH_SHARE = 0.77;
/** Sky for the 3D ride scene. */
export type SkyTheme = 'dusk' | 'day';
/** 3D ride camera, in the order the camera button cycles through them. */
export const CAMERA_MODES = ['flow', 'low', 'heli'] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];

export interface Settings {
  onboarded: boolean;
  speedUnit: SpeedUnit;
  bodyUnit: BodyUnit;
  /** share of the road gradient the trainer simulates in Sim mode, 0…1 */
  climbFeel: number;
  graphics: GraphicsQuality;
  /** on an iPad or iPhone, smooth the edges in the finished picture (High and Ultra); computers always smooth them, as they draw */
  smooth: boolean;
  sky: SkyTheme;
  /** the last camera picked in the ride view */
  camera: CameraMode;
  /** on climbs and sprints, a see-through rider sets the pace of your best time */
  ghost: boolean;
  /** show the 3D view's frame rate during a ride */
  fps: boolean;
  /** the garage shows only what the rider has earned */
  hideLocked: boolean;
  /** what the simulator's rider pushes when nothing sets a target */
  simWatts: number;
}

/** the most the simulator's rider can push */
export const SIM_MAX_W = 1000;

/** Climb feel choices offered in Settings, as fractions of the real gradient. */
export const CLIMB_FEEL_STEPS = [0.25, 0.5, 0.75, 1] as const;

export const DEFAULT_SETTINGS: Settings = {
  onboarded: false,
  speedUnit: 'kmh',
  bodyUnit: 'imperial',
  climbFeel: 0.5,
  graphics: 'auto',
  smooth: true,
  sky: 'dusk',
  camera: 'flow',
  ghost: true,
  fps: false,
  hideLocked: false,
  simWatts: 150,
};

/** The level Auto starts with: an iPad keeps up at full size, however warm it gets, and on a phone's small screen it's hard to tell. */
export const autoLevel = () => (isIOS() && !isPad() ? 'high' : 'ultra');

/** `graphics` and `smooth` from before saved version 5, when there was no Medium, and on iPads and iPhones the size and the smoothing were one setting. */
export function fromOldPicture<S extends { graphics?: unknown; picture?: unknown }>({ picture, ...s }: S) {
  const picked = typeof picture === 'string' && /^(sharp|smooth)(77)?$/.test(picture) ? picture : undefined;
  const size = !isIOS() ? 'ultra' : !picked ? autoLevel() : picked.endsWith('77') ? 'high' : 'ultra';
  const graphics = s.graphics === 'high' ? 'medium' : s.graphics === 'ultra' || (s.graphics === 'auto' && size !== autoLevel()) ? size : s.graphics;
  return { ...s, graphics, smooth: !picked?.startsWith('sharp') };
}

/** Saved settings with any gaps filled in. Hand-edited or imported files can hold any value: what's out of range becomes the default. */
export function cleanSettings(saved: Partial<Settings> | undefined): Settings {
  const d = DEFAULT_SETTINGS;
  const s = { ...d, ...saved };
  const feel = Number(s.climbFeel);
  const watts = Number(s.simWatts);
  return {
    ...s,
    climbFeel: Number.isFinite(feel) && feel >= 0 && feel <= 1 ? feel : d.climbFeel,
    graphics: GRAPHICS.includes(s.graphics) ? s.graphics : d.graphics,
    smooth: s.smooth !== false,
    sky: s.sky === 'day' ? 'day' : 'dusk',
    camera: (CAMERA_MODES as readonly string[]).includes(s.camera) ? s.camera : d.camera,
    ghost: typeof s.ghost === 'boolean' ? s.ghost : d.ghost,
    fps: s.fps === true,
    hideLocked: s.hideLocked === true,
    simWatts: Number.isFinite(watts) && watts >= 0 && watts <= SIM_MAX_W ? watts : d.simWatts,
  };
}
