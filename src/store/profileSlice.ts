/** The part of the store that holds the rider's profile, and keeps it saved. */
import { award } from '../game/achievements';
import { ftpAt, rideMetrics } from '../game/rideMetrics';
import { guessedFtp } from '../game/zones';
import { deleteTime } from '../game/segments';
import { loadTrack } from '../strava/track';
import { exportProfile, importProfile, newProfile, readProfile, saveProfile, storageProtected, type Profile } from './persistence';
import { levelUp, type Celebration } from './rideSession';
import { errorMessage, type GetState, type SetState } from './slice';
import type { GameState } from './gameStore';

const AUTOSAVE_MS = 30_000;
/** a new FTP so soon after the last one corrects it, as while it's being set in Settings (ms) */
const CORRECTS_MS = 60_000;

export interface ProfileSlice {
  profile: Profile;
  /** the last save didn't go through, so progress would be lost on closing the app */
  saveFailed: boolean;
  /** the saved profile couldn't be read when the app opened, and was kept aside */
  unreadable: boolean;
  /** the browser has promised not to clear our data by itself */
  storageSafe: boolean;

  updateProfile(patch: Partial<Pick<Profile, 'name' | 'ftp' | 'cosmetics' | 'settings' | 'plan' | 'heightCm' | 'weightKg'>>): void;
  /** For a rider who doesn't know their FTP: something to set the first rides by until the ramp test, going by their weight. */
  guessFtp(): void;
  /** Accept the coach's suggestion to raise FTP without a retest. */
  raiseFtp(ftp: number): void;
  /** "Not now" to the coach's FTP suggestion. */
  dismissFtpNudge(): void;
  /** Delete one of your fastest times on a climb or sprint (0 = the best). XP and past rides stay. */
  deleteSegmentTime(id: string, index: number): void;
  /** Put a backup in place of what's here. False if it isn't one, which is in `error` then. */
  importJson(json: string): boolean;
  exportJson(): string;
  resetProfile(): void;
  /** Celebrate what past rides achieved before there were achievements, and levels gained when those got cheaper. */
  awardPast(): void;
  dismissStorageNotice(): void;
  /** Ask the browser not to clear our data by itself, once there are rides to lose. */
  protectStorage(): Promise<void>;
}

/**
 * The one way to change the profile: save it, then show it, along with anything else that changes with it. Anything
 * the rider achieved by it is noted and celebrated, and so are levels an older profile gained on being read.
 */
export type ChangeProfile = (next: Profile, also?: Partial<GameState>) => boolean;

/** A new FTP goes into the history, or in the place of one it corrects. */
function withFtp(history: Profile['ftpHistory'], ftp: number, now = Date.now()): Profile['ftpHistory'] {
  const last = history.at(-1);
  const kept = last && now - last.at < CORRECTS_MS ? history.slice(0, -1) : history;
  return kept.at(-1)?.ftp === ftp ? kept : [...kept, { at: now, ftp }];
}

/** Work out trend metrics for saved rides that predate them but still have a stored track (the last few rides). */
function backfillMetrics(profile: Profile): Profile {
  let changed = false;
  const rides = profile.rides.map((r) => {
    if (r.metrics) return r;
    const t = loadTrack(r.id);
    if (!t) return r;
    const m = rideMetrics(t.points, ftpAt(profile.ftpHistory, r.startedAt, profile.ftp));
    if (!m.cadence && !m.aerobic) return r;
    changed = true;
    return { ...r, metrics: m };
  });
  if (!changed) return profile;
  const next = { ...profile, rides };
  saveProfile(next);
  return next;
}

export function createProfileSlice(set: SetState, get: GetState) {
  let lastSave = 0;
  let lastSaveOk = true;

  /** Save a profile. False when it couldn't be. */
  const save = (profile: Profile) => {
    const ok = saveProfile(profile);
    lastSave = Date.now();
    // tell the rider when it changes, not on every try, so a dismissed warning stays away
    if (ok !== lastSaveOk) set({ saveFailed: !ok });
    lastSaveOk = ok;
    return ok;
  };
  const change: ChangeProfile = ({ movedUpFrom, ...next }, also) => {
    const { profile, earned } = award(next);
    const ok = save(profile);
    const more: Celebration[] = [];
    if (movedUpFrom != null) more.push({ ...levelUp(movedUpFrom, profile.levels.level), cheaper: true });
    if (earned.length) more.push({ kind: 'earned', ids: earned });
    set({ ...also, profile, ...(more.length && { celebrations: [...(also?.celebrations ?? get().celebrations), ...more] }) });
    return ok;
  };
  /** During a ride the profile changes every second, so it's saved only every so often. */
  const autosave = () => {
    if (Date.now() - lastSave > AUTOSAVE_MS) save(get().profile);
  };

  const loaded = readProfile();
  const slice: ProfileSlice = {
    profile: backfillMetrics(loaded.profile),
    saveFailed: false,
    unreadable: loaded.unreadable,
    storageSafe: false,

    updateProfile: (patch) => {
      const { profile } = get();
      const next = { ...profile, ...patch };
      // or a first one entered by hand, even if it matches the 200 W default
      if (patch.ftp != null && (patch.ftp !== profile.ftp || profile.ftpHistory.length === 0)) next.ftpHistory = withFtp(profile.ftpHistory, patch.ftp);
      change(next);
    },
    guessFtp: () => {
      const { profile } = get();
      // not in the history: the coach still wants it tested
      if (!profile.ftpHistory.length) change({ ...profile, ftp: guessedFtp(profile.weightKg) });
    },
    raiseFtp: (ftp) => get().updateProfile({ ftp }),
    dismissFtpNudge: () => {
      const { profile } = get();
      change({ ...profile, coach: { ...profile.coach, ftpNudgeDismissedAt: Date.now() } });
    },
    deleteSegmentTime: (id, index) => {
      const { profile } = get();
      const rec = profile.segments[id];
      if (rec) change({ ...profile, segments: { ...profile.segments, [id]: deleteTime(rec, index) } });
    },

    importJson: (json) => {
      try {
        change(importProfile(json), { error: null });
        return true;
      } catch (e) {
        set({ error: errorMessage(e) });
        return false;
      }
    },
    exportJson: () => exportProfile(get().profile),
    resetProfile: () => void change(newProfile(), { celebrations: [] }),

    awardPast: () => {
      const { profile } = get();
      if (profile.movedUpFrom != null || award(profile).earned.length) change(profile);
    },
    dismissStorageNotice: () => set((s) => (s.saveFailed ? { saveFailed: false } : { unreadable: false })),
    protectStorage: async () => set({ storageSafe: await storageProtected(get().profile.rides.length > 0) }),
  };
  return { slice, save, change, autosave };
}
