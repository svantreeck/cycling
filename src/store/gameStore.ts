import { create } from 'zustand';
import { BluetoothTrainer } from '../ble/ftms';
import { MockTrainer } from '../ble/mockTrainer';
import { MockController, type Controller, type ControllerAction } from '../ble/controller';
import { clickButtonFor, clickSides, NO_SIDES } from '../ble/clickButtons';
import { ZwiftClickController } from '../ble/zwiftClick';
import { HeartRateMonitor, MockHeartRate, type HeartRateSource, type HrState } from '../ble/heartRate';
import {
  canAutoReconnect,
  forgetHeartRate,
  forgetShifters,
  forgetTrainer,
  loadRemembered,
  permittedDevice,
  rememberHeartRate,
  rememberShifter,
  rememberTrainer,
  waitUntilNearby,
  type RememberedDevices,
} from '../ble/remembered';
import type { Trainer, TrainerSample, Unsubscribe } from '../ble/trainer';
import { localDate } from '../dates';
import { ChallengeRun, type RunSnapshot, type TrainerCommand } from '../game/challengeEngine';
import { challengeById, isTest } from '../game/challenges';
import { suggestToday, type Feel } from '../game/coach';
import { ftpAt, rideMetrics } from '../game/rideMetrics';
import { clampGear, DEFAULT_GEAR, simGrade } from '../game/gears';
import { deleteTime, type QuestEvent } from '../game/quests';
import { DEFAULT_ROUTE, getRoute, routeAt, type RouteId, type Segment } from '../game/routes';
import { todayBonusId, todayWorkoutId, type TodayPick } from '../game/todayBonus';
import { finishRun, type RunOutcome } from './finishRun';
import { advanceRide, finishRide, newRide, roll, standstill, type Celebration, type LiveRide } from './rideSession';
import { keepScreenAwake } from '../wakeLock';
import { loadTrack, saveTrack, TrackRecorder } from '../strava/track';
import {
  defaultProfile,
  exportProfile,
  importProfile,
  readProfile,
  saveProfile,
  storageProtected,
  type Profile,
  type RideSummary,
} from './persistence';

export type Screen = 'home' | 'ride' | 'challenges' | 'profile';
export type ConnStatus = 'disconnected' | 'connecting' | 'connected' | 'lost';

const AUTOSAVE_MS = 30_000;
export const ERG_MIN_W = 50;
export const ERG_MAX_W = 1000;
/** harder / easier in ERG (free ride, or every target in a workout) */
export const ERG_STEP_W = 5;

/** User-chosen ERG target for free riding (outside workouts). */
export interface FreeErg {
  on: boolean;
  watts: number;
}

const clampErg = (w: number) => Math.round(Math.min(ERG_MAX_W, Math.max(ERG_MIN_W, w)));
const signedW = (w: number) => `${w > 0 ? '+' : w < 0 ? '−' : '±'}${Math.abs(w)} W`;
const workoutAdjustToast = (s: RunSnapshot) =>
  s.targetWatts != null ? `Target ${s.targetWatts} W (${signedW(s.offsetW)})` : `Targets ${signedW(s.offsetW)}`;

/** A quest event, numbered so the ride view can show each one once. */
export type QuestNotice = QuestEvent & { id: number; at: number };

interface GameState {
  profile: Profile;
  screen: Screen;
  trainer: Trainer | null;
  conn: ConnStatus;
  error: string | null;
  /** the last save didn't go through, so progress would be lost on closing the app */
  saveFailed: boolean;
  /** the saved profile couldn't be read when the app opened, and was kept aside */
  unreadable: boolean;
  /** the browser has promised not to clear our data by itself */
  storageSafe: boolean;
  sample: TrainerSample | null;
  ride: LiveRide | null;
  lastRide: RideSummary | null;
  run: ChallengeRun | null;
  runSnap: RunSnapshot | null;
  outcome: RunOutcome | null;
  celebrations: Celebration[];
  freeErg: FreeErg;
  /** handlebar controller (Zwift Click, or the simulated one) */
  controller: Controller | null;
  controllerConn: ConnStatus;
  /** virtual gear for free riding (1…GEAR_COUNT) */
  gear: number;
  /** brief feedback for controller/keyboard actions */
  toast: { text: string; id: number } | null;
  todayPick: TodayPick | null;
  /** bumps when the controller's own state changes (pods, battery, log) so panels re-render */
  controllerRev: number;
  /** the trainer and shifters connected last time, for one-tap or automatic reconnects */
  remembered: RememberedDevices;
  /** what an automatic reconnect is waiting for, per slot */
  autoStatus: { trainer?: string; shifters?: string; heartRate?: string };
  /** heart-rate monitor (a Bluetooth strap, or the simulated one) */
  hrm: HeartRateSource | null;
  hrmConn: 'disconnected' | HrState;
  /** latest heart rate in bpm; null when none has arrived for a few seconds */
  heartRate: number | null;
  /** road speed from power and the rider's size (game/physics.ts); null until the trainer sends data */
  virtualKph: number | null;
  /** the trainer is in free-ride simulation, so the virtual gear sets the resistance */
  shifting: boolean;
  /** the route the next ride starts on */
  routeId: RouteId;
  /** recent quest events (waystones, climbs, laps), newest last */
  questFeed: QuestNotice[];
  /**
   * The workout map (the workout profile opened up across the ride view, to jump to a step), or null when closed.
   * `pick` is the step offered for the jump. While it's open it takes every controller press.
   */
  workoutMap: { pick: number | null } | null;
  /** the Devices window (all device cards), opened from the top-bar chip or Today's device strip */
  devicesOpen: boolean;

  setScreen(s: Screen): void;
  setDevicesOpen(open: boolean): void;
  /** Connect a Bluetooth trainer. With `name`, the picker lists only that device (one-tap reconnect). */
  connectBluetooth(name?: string): Promise<void>;
  connectMock(): Promise<void>;
  reconnect(): Promise<void>;
  disconnect(): Promise<void>;
  /** Start a ride, on `routeId` or the selected route. */
  startRide(routeId?: RouteId): void;
  /** Pick the route for the next ride. */
  setRoute(id: RouteId): void;
  endRide(): void;
  startChallenge(id: string, routeId?: RouteId): void;
  abortChallenge(): void;
  dismissOutcome(): void;
  /** Post-workout check-in: record how the last workout felt (the coach uses it to pick the next rung). */
  rateWorkout(feel: Feel): void;
  /** Post-ride check-in for the ride as a whole (free rides too); the coach looks for trends across rides. */
  rateRide(feel: Feel): void;
  /** Accept the coach's suggestion to raise FTP without a retest. */
  raiseFtp(ftp: number): void;
  /** "Not now" to the coach's FTP suggestion. */
  dismissFtpNudge(): void;
  dismissCelebration(): void;
  /** Turn free-ride ERG on/off or change its target. Ignored while a workout controls the trainer. */
  setFreeErg(patch: Partial<FreeErg>): void;
  updateProfile(patch: Partial<Pick<Profile, 'name' | 'ftp' | 'cosmetics' | 'settings' | 'plan' | 'heightCm' | 'weightKg'>>): void;
  /** Delete one of your fastest times on a climb or sprint (0 = the best). XP and past rides stay. */
  deleteSegmentTime(kind: Segment['kind'], id: string, index: number): void;
  importJson(json: string): void;
  exportJson(): string;
  resetProfile(): void;
  clearError(): void;
  dismissStorageNotice(): void;
  /** Ask the browser not to clear our data by itself, once there are rides to lose. */
  protectStorage(): Promise<void>;
  connectMockController(): Promise<void>;
  /** Connect a Zwift Click/Ride/Play directly. If one is already connected, adds another side. */
  connectZwiftClick(name?: string): Promise<void>;
  /** On page load: reconnect remembered devices without prompting, where the browser allows it. */
  autoConnect(): Promise<void>;
  forgetDevices(kind: 'trainer' | 'shifters' | 'heartRate'): void;
  /** Connect a heart-rate monitor. With `name`, the picker lists only that device. */
  connectHeartRate(name?: string): Promise<void>;
  connectMockHeartRate(): Promise<void>;
  disconnectHeartRate(): Promise<void>;
  disconnectController(): Promise<void>;
  /** Handle a controller button (or keyboard shortcut). */
  controllerAction(a: ControllerAction): void;
  /** Workouts: jump to the start of a step (tapped on the profile). Undoable like a skip. */
  jumpToStep(index: number): void;
  setTodayPick(pick: TodayPick | null): void;
  /** Open the workout map (workouts only), optionally with a step already offered. */
  openWorkoutMap(pick?: number | null): void;
  /** Offer a step on the workout map for the jump (null: none). */
  pickStep(index: number | null): void;
  closeWorkoutMap(): void;
  /** Close the finish panel after a ride. */
  dismissSummary(): void;
}

/** On the result card mid-ride, A ends the ride after a completed workout or ramp test, and keeps riding after one cut short. */
export const endsRideOnA = (o: RunOutcome) => o.result.passed;

/** Work out trend metrics for saved rides that predate them but still have a stored track (the last few rides). */
export function backfillMetrics(profile: Profile, storage: Storage | undefined = globalThis.localStorage): Profile {
  let changed = false;
  const rides = profile.rides.map((r) => {
    if (r.metrics) return r;
    const t = loadTrack(r.id, storage);
    if (!t) return r;
    const m = rideMetrics(t.points, ftpAt(profile.ftpHistory, r.startedAt, profile.ftp));
    if (!m.cadence && !m.aerobic) return r;
    changed = true;
    return { ...r, metrics: m };
  });
  if (!changed) return profile;
  const next = { ...profile, rides };
  saveProfile(next, storage);
  return next;
}

let unsubs: Unsubscribe[] = [];
let lastSave = 0;
let lastSaveOk = true;
/** Second-by-second track of the current ride (kept outside the store: it grows every second). */
let track = new TrackRecorder();
/** a reading older than this is treated as no heart rate (strap off, or out of range) */
const HR_STALE_MS = 5000;
let lastHrAt = 0;
/** what the trainer was last told: ERG target or free ride (sim grade), and when the grade was last sent */
let trainerMode: 'erg' | 'free' = 'free';
let rolling = standstill();
let lastGrade: number | null = null;
let questSeq = 0;
/** quest events kept for the ride view */
const QUEST_FEED_MAX = 6;
let lastGradeAt = 0;
/** re-send the gear's grade at most this often as speed changes */
const GRADE_REFRESH_MS = 1000;

export const useGame = create<GameState>((set, get) => {
  const persist = (profile: Profile) => {
    const ok = saveProfile(profile);
    lastSave = Date.now();
    // tell the rider when it changes, not on every try, so a dismissed warning stays away
    if (ok !== lastSaveOk) set({ saveFailed: !ok });
    lastSaveOk = ok;
    return ok;
  };

  const sendCommands = (cmds: TrainerCommand[]) => {
    const t = get().trainer;
    if (!t) return;
    for (const c of cmds) {
      trainerMode = c.type;
      if (c.type === 'erg') {
        t.setErgPower(c.watts).catch((e) => console.warn('Trainer command failed', c, e));
        set({ shifting: false });
      } else {
        set({ shifting: !!t.capabilities.simulation });
        sendGrade(true);
      }
    }
  };

  /**
   * Free ride: send the grade that makes the trainer feel like the current virtual gear at the current speed.
   * Called on shifts (`force`) and on every sample, throttled, since the right grade changes with speed.
   */
  const sendGrade = (force = false) => {
    const { trainer: t, sample, gear, ride, profile } = get();
    if (!t || trainerMode !== 'free') return;
    // On a route, the road's gradient (softened by Climb feel) comes through the gear; off a ride, the road is flat.
    const road = ride ? routeAt(getRoute(ride.routeId), ride.routeD).grade : 0;
    const grade = simGrade(gear, sample?.speedKph ?? 0, road, profile.settings.climbFeel);
    const now = Date.now();
    if (!force && (grade === lastGrade || now - lastGradeAt < GRADE_REFRESH_MS)) return;
    lastGrade = grade;
    lastGradeAt = now;
    t.setFreeRide(grade).catch((e) => console.warn('Trainer command failed', 'free', e));
  };

  const finalizeRun = (run: ChallengeRun) => {
    const snap = run.snapshot();
    const result = snap.result ?? { passed: false, aborted: true, reason: 'Ended.' };
    const { profile, outcome, celebrations } = finishRun(get().profile, run.challenge, result, run.bonusId === run.challenge.id);
    persist(profile);
    set(({ ride, ...s }) => ({
      profile,
      run: null,
      runSnap: snap,
      workoutMap: null,
      outcome,
      celebrations: [...s.celebrations, ...celebrations],
      ride: ride && { ...ride, xp: ride.xp + outcome.xp, challenges: [...ride.challenges, { id: run.challenge.id, passed: result.passed, xp: outcome.xp }] },
    }));
  };

  const handleSample = (sample: TrainerSample) => {
    const { ride, profile, heartRate } = get();
    const now = Date.now();
    const patch: Partial<GameState> = { sample };
    if (ride) {
      const a = advanceRide(ride, profile, rolling, { sample, heartRate, now, today: localDate() });
      rolling = a.rolling;
      track.add({ ...sample, speedKph: a.kph }, a.dtMs, a.moving, heartRate);
      const notices = a.events.map((e) => ({ ...e, id: ++questSeq, at: now }));
      Object.assign(patch, { ride: a.ride, profile: a.profile, virtualKph: a.kph });
      if (notices.length) patch.questFeed = [...get().questFeed, ...notices].slice(-QUEST_FEED_MAX);
      if (a.celebrations.length) patch.celebrations = [...get().celebrations, ...a.celebrations];
      if (a.worthSaving) persist(a.profile);
    } else {
      rolling = roll(rolling, sample, profile, null);
      patch.virtualKph = rolling.mps * 3.6;
    }
    if (heartRate != null && now - lastHrAt > HR_STALE_MS) patch.heartRate = null;
    set(patch);

    const run = get().run;
    if (run) {
      sendCommands(run.update(sample));
      if (run.done) finalizeRun(run);
      else set({ runSnap: run.snapshot() });
    }
    sendGrade();

    if (now - lastSave > AUTOSAVE_MS) persist(get().profile);
  };

  const ergOff = () => set((s) => ({ freeErg: { ...s.freeErg, on: false } }));

  const attach = async (trainer: Trainer, quiet = false) => {
    unsubs.forEach((u) => u());
    unsubs = [];
    rolling = standstill();
    set((s) => ({ trainer, conn: 'connecting', error: null, freeErg: { ...s.freeErg, on: false } }));
    unsubs.push(trainer.onSample(handleSample));
    unsubs.push(
      trainer.onDisconnect(() => {
        set({ conn: 'lost' });
      }),
    );
    try {
      await trainer.connect();
      set({ conn: 'connected', shifting: trainerMode === 'free' && !!trainer.capabilities.simulation });
      if (trainer instanceof BluetoothTrainer && trainer.identity) {
        rememberTrainer(trainer.identity);
        set({ remembered: loadRemembered() });
      }
    } catch (e) {
      unsubs.forEach((u) => u());
      unsubs = [];
      set({ trainer: null, conn: 'disconnected', error: quiet ? get().error : errorMessage(e) });
    }
  };

  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  /** " · A to undo" when a connected Click side has the A button, so riders learn it. */
  const undoHint = () => {
    const c = get().controller;
    const sides = c instanceof ZwiftClickController ? clickSides(c.podInfo) : NO_SIDES;
    return clickButtonFor('undo', sides) ? ' · A to undo' : '';
  };

  const toast = (text: string) => {
    if (toastTimer) clearTimeout(toastTimer);
    set({ toast: { text, id: Date.now() } });
    toastTimer = setTimeout(() => set({ toast: null }), 1800);
  };

  let hrUnsubs: Unsubscribe[] = [];
  const attachHeartRate = async (m: HeartRateSource, quiet = false) => {
    hrUnsubs.forEach((u) => u());
    hrUnsubs = [
      m.onHeartRate((bpm) => {
        lastHrAt = Date.now();
        set({ heartRate: bpm });
      }),
      m.onState((s) => set({ hrmConn: s, ...(s === 'connected' ? {} : { heartRate: null }) })),
    ];
    set({ hrm: m, hrmConn: 'connecting', error: null });
    try {
      await m.connect();
      set({ hrmConn: 'connected' });
      if (m instanceof HeartRateMonitor && m.identity) {
        rememberHeartRate(m.identity);
        set({ remembered: loadRemembered() });
      }
    } catch (e) {
      hrUnsubs.forEach((u) => u());
      hrUnsubs = [];
      set({ hrm: null, hrmConn: 'disconnected', error: quiet ? get().error : errorMessage(e) });
    }
  };

  let controllerUnsubs: Unsubscribe[] = [];
  const rememberPods = (c: Controller) => {
    if (!(c instanceof ZwiftClickController)) return;
    for (const p of c.podInfo) rememberShifter({ id: p.id, name: p.name });
    set({ remembered: loadRemembered() });
  };

  const attachController = async (c: Controller, source: { device?: BluetoothDevice; name?: string } = {}, quiet = false) => {
    controllerUnsubs.forEach((u) => u());
    controllerUnsubs = [c.onAction((a) => get().controllerAction(a)), c.onDisconnect(() => set({ controllerConn: 'lost' }))];
    if (c instanceof ZwiftClickController) controllerUnsubs.push(c.onChange(() => set((s) => ({ controllerRev: s.controllerRev + 1 }))));
    set({ controller: c, controllerConn: 'connecting', error: null });
    try {
      await (c instanceof ZwiftClickController ? c.connect(source) : c.connect());
      set({ controllerConn: 'connected' });
      toast(`${c.name} connected`);
      rememberPods(c);
    } catch (e) {
      controllerUnsubs.forEach((u) => u());
      controllerUnsubs = [];
      set({ controller: null, controllerConn: 'disconnected', error: quiet ? get().error : errorMessage(e) });
    }
  };

  const loaded = readProfile();
  const initialProfile = backfillMetrics(loaded.profile);

  return {
    profile: initialProfile,
    screen: 'home',
    trainer: null,
    conn: 'disconnected',
    error: null,
    saveFailed: false,
    unreadable: loaded.unreadable,
    storageSafe: false,
    sample: null,
    ride: null,
    lastRide: null,
    run: null,
    runSnap: null,
    outcome: null,
    celebrations: [],
    freeErg: { on: false, watts: clampErg(Math.round((initialProfile.ftp * 0.6) / 5) * 5) },
    controller: null,
    controllerConn: 'disconnected',
    gear: DEFAULT_GEAR,
    toast: null,
    todayPick: null,
    controllerRev: 0,
    remembered: loadRemembered(),
    autoStatus: {},
    hrm: null,
    hrmConn: 'disconnected',
    heartRate: null,
    virtualKph: null,
    shifting: false,
    routeId: initialProfile.lastRoute ?? DEFAULT_ROUTE,
    questFeed: [],
    workoutMap: null,
    devicesOpen: false,

    setScreen: (screen) => set({ screen }),
    setDevicesOpen: (devicesOpen) => set({ devicesOpen }),

    connectBluetooth: (name) => attach(new BluetoothTrainer(name ? { name } : {})),
    connectMock: () => attach(new MockTrainer()),

    reconnect: async () => {
      const { trainer, run, ride, freeErg } = get();
      if (!trainer) return;
      set({ conn: 'connecting', error: null });
      try {
        await trainer.connect();
        set({ conn: 'connected', ride: ride ? { ...ride, lastT: null } : ride });
        if (run) sendCommands(run.resume());
        else if (freeErg.on) sendCommands([{ type: 'erg', watts: freeErg.watts }]);
      } catch (e) {
        set({ conn: 'lost', error: errorMessage(e) });
      }
    },

    disconnect: async () => {
      const { trainer, run } = get();
      if (run) get().abortChallenge();
      if (get().ride) get().endRide();
      unsubs.forEach((u) => u());
      unsubs = [];
      await trainer?.disconnect().catch(() => undefined);
      ergOff();
      set({ trainer: null, conn: 'disconnected', sample: null });
    },

    setRoute: (routeId) => {
      if (!get().ride) set({ routeId });
    },

    startRide: (routeId) => {
      if (get().ride) return;
      const id = routeId ?? get().routeId;
      keepScreenAwake(true);
      track = new TrackRecorder();
      rolling = { ...rolling, mps: 0 };
      const profile = { ...get().profile, lastRoute: id };
      persist(profile);
      set({
        profile,
        routeId: id,
        questFeed: [],
        ride: newRide(id, Date.now()),
        lastRide: null,
        screen: 'ride',
      });
    },

    endRide: () => {
      if (get().run) get().abortChallenge();
      const { ride, profile } = get();
      if (!ride) return;
      sendCommands([{ type: 'free' }]);
      ergOff();
      keepScreenAwake(false);
      const { summary, profile: next, celebrations, kept } = finishRide(ride, profile, track);
      if (kept && track.points.length) saveTrack({ rideId: summary.id, startedAt: ride.startedAt, points: track.points });
      // a ride that couldn't be saved is worth a warning even if an earlier one was dismissed
      const saveFailed = !persist(next);
      set((s) => ({ ride: null, saveFailed, workoutMap: null, profile: next, lastRide: summary, celebrations: [...s.celebrations, ...celebrations] }));
      void get().protectStorage();
    },

    startChallenge: (id, routeId) => {
      const { trainer, conn, profile, run } = get();
      const c = challengeById(id);
      if (!c) return;
      if (run) return set({ error: 'Finish the current workout first.' });
      if (!trainer || conn !== 'connected') return set({ error: 'Connect your trainer first.' });
      const needsErg = c.steps.some((s) => s.mode === 'erg');
      if (needsErg && !trainer.capabilities.erg) {
        return set({
          error:
            "This trainer doesn't accept ERG control (FTMS). Update the KICKR firmware in the Wahoo app, and close any other app that is connected to it.",
        });
      }
      if (!get().ride) get().startRide(routeId);
      // The workout takes over the trainer; free-ride ERG stays off afterwards.
      ergOff();
      const newRun = new ChallengeRun(c, profile.ftp);
      newRun.bonusId = todayBonusId(profile, get().todayPick);
      sendCommands(newRun.start());
      set({ run: newRun, runSnap: newRun.snapshot(), outcome: null, workoutMap: null, screen: 'ride' });
    },

    abortChallenge: () => {
      const run = get().run;
      if (!run) return;
      sendCommands(run.abort());
      if (run.done) finalizeRun(run);
      else set({ runSnap: run.snapshot() });
    },

    dismissOutcome: () => set({ outcome: null, runSnap: null }),

    rateWorkout: (feel) => {
      const { outcome, ride, profile, lastRide } = get();
      if (!outcome) return;
      const id = outcome.challenge.id;
      const tag = <T extends { id: string; feel?: Feel }>(list: T[]): T[] => {
        const i = list.map((c) => c.id).lastIndexOf(id);
        return i < 0 ? list : list.map((c, j) => (j === i ? { ...c, feel } : c));
      };
      if (ride) {
        set({ outcome: { ...outcome, feel }, ride: { ...ride, challenges: tag(ride.challenges) } });
        return;
      }
      // The ride already ended: tag it in the saved history.
      const rides = [...profile.rides];
      const last = rides[rides.length - 1];
      if (last) rides[rides.length - 1] = { ...last, challenges: tag(last.challenges) };
      const next = { ...profile, rides };
      persist(next);
      set({
        outcome: { ...outcome, feel },
        profile: next,
        lastRide: lastRide ? { ...lastRide, challenges: tag(lastRide.challenges) } : lastRide,
      });
    },
    rateRide: (feel) => {
      const { profile, lastRide } = get();
      if (!lastRide) return;
      // Also tag a finished workout that wasn't rated, so its ladder steps up (or repeats) to match.
      const tag = (r: RideSummary): RideSummary => {
        const ratable = (id: string) => {
          const w = challengeById(id);
          return !!w && !isTest(w);
        };
        const i = r.challenges.map((c) => c.passed && !c.feel && ratable(c.id)).lastIndexOf(true);
        return { ...r, feel, challenges: i < 0 ? r.challenges : r.challenges.map((c, j) => (j === i ? { ...c, feel } : c)) };
      };
      const rides = profile.rides.map((r) => (r.id === lastRide.id ? tag(r) : r));
      const next = { ...profile, rides };
      persist(next);
      set({ profile: next, lastRide: tag(lastRide) });
    },

    raiseFtp: (ftp) => get().updateProfile({ ftp }),

    dismissFtpNudge: () => {
      const { profile } = get();
      const next = { ...profile, coach: { ...profile.coach, ftpNudgeDismissedAt: Date.now() } };
      persist(next);
      set({ profile: next });
    },

    dismissCelebration: () => set((s) => ({ celebrations: s.celebrations.slice(1) })),

    setFreeErg: (patch) => {
      const { run, trainer, conn, freeErg } = get();
      if (run) return;
      const next: FreeErg = {
        on: (patch.on ?? freeErg.on) && !!trainer?.capabilities.erg,
        watts: clampErg(patch.watts ?? freeErg.watts),
      };
      set({ freeErg: next });
      if (conn !== 'connected') return;
      if (next.on && (!freeErg.on || next.watts !== freeErg.watts)) sendCommands([{ type: 'erg', watts: next.watts }]);
      else if (!next.on && freeErg.on) sendCommands([{ type: 'free' }]);
    },

    updateProfile: (patch) => {
      const next = { ...get().profile, ...patch };
      // a new FTP, or a first one entered by hand (even if it matches the 200 W default), goes into the history
      if (patch.ftp != null && (patch.ftp !== get().profile.ftp || get().profile.ftpHistory.length === 0)) {
        next.ftpHistory = [...next.ftpHistory, { at: Date.now(), ftp: patch.ftp }];
      }
      persist(next);
      set({ profile: next });
    },

    deleteSegmentTime: (kind, id, index) => {
      const { profile } = get();
      const book = kind === 'climb' ? 'climbs' : 'sprints';
      const rec = profile[book][id];
      if (!rec) return;
      const next = { ...profile, [book]: { ...profile[book], [id]: deleteTime(rec, index) } };
      persist(next);
      set({ profile: next });
    },

    importJson: (json) => {
      try {
        const p = importProfile(json);
        persist(p);
        set({ profile: p, error: null });
      } catch (e) {
        set({ error: errorMessage(e) });
      }
    },

    exportJson: () => exportProfile(get().profile),

    resetProfile: () => {
      const p = defaultProfile();
      persist(p);
      set({ profile: p, celebrations: [] });
    },

    clearError: () => set({ error: null }),

    dismissStorageNotice: () => set((s) => (s.saveFailed ? { saveFailed: false } : { unreadable: false })),

    protectStorage: async () => set({ storageSafe: await storageProtected(get().profile.rides.length > 0) }),

    connectMockController: () => attachController(new MockController()),

    connectZwiftClick: async (name) => {
      const c = get().controller;
      if (c instanceof ZwiftClickController && get().controllerConn === 'connected') {
        try {
          await c.connect(name ? { name } : {}); // add the other side
          toast('Zwift controller added');
          rememberPods(c);
        } catch (e) {
          set({ error: errorMessage(e) });
        }
        return;
      }
      await attachController(new ZwiftClickController(), name ? { name } : {});
    },

    autoConnect: async () => {
      if (!canAutoReconnect()) return;
      const rem = loadRemembered();
      const status = (patch: GameState['autoStatus']) => set((st) => ({ autoStatus: { ...st.autoStatus, ...patch } }));

      const trainerTask = (async () => {
        if (!rem.trainer || get().trainer) return;
        const dev = await permittedDevice(rem.trainer.id);
        if (!dev) return;
        status({ trainer: `Looking for ${dev.name ?? rem.trainer.name}… switch it on or start pedalling.` });
        const near = await waitUntilNearby(dev, 60_000);
        status({ trainer: undefined });
        if (near && !get().trainer) await attach(new BluetoothTrainer({ device: dev }), true);
      })();

      const hrTask = (async () => {
        if (!rem.heartRate || get().hrm) return;
        const dev = await permittedDevice(rem.heartRate.id);
        if (!dev) return;
        status({ heartRate: `Looking for ${dev.name ?? rem.heartRate.name}… put it on to wake it.` });
        const near = await waitUntilNearby(dev, 120_000);
        status({ heartRate: undefined });
        if (near && !get().hrm) await attachHeartRate(new HeartRateMonitor({ device: dev }), true);
      })();

      // Pods connect one at a time: the first creates the controller, later ones join it.
      let chain = Promise.resolve();
      const podTasks = rem.shifters.map(async (r) => {
        const dev = await permittedDevice(r.id);
        if (!dev) return;
        status({ shifters: 'Press a button on your Zwift Click to connect it.' });
        const near = await waitUntilNearby(dev, 120_000);
        if (!near) return;
        chain = chain.then(async () => {
          const c = get().controller;
          if (c instanceof ZwiftClickController && get().controllerConn === 'connected') {
            if (c.podInfo.some((p) => p.id === dev.id && p.state === 'connected')) return;
            await c.connect({ device: dev }).then(() => rememberPods(c)).catch(() => undefined);
          } else if (!c) {
            await attachController(new ZwiftClickController(), { device: dev }, true);
          }
        });
        await chain;
      });
      await Promise.all([trainerTask, hrTask, Promise.all(podTasks).finally(() => status({ shifters: undefined }))]);
    },

    connectHeartRate: (name) => attachHeartRate(new HeartRateMonitor(name ? { name } : {})),
    connectMockHeartRate: () => attachHeartRate(new MockHeartRate(() => get().sample?.power ?? 0)),
    disconnectHeartRate: async () => {
      const m = get().hrm;
      hrUnsubs.forEach((u) => u());
      hrUnsubs = [];
      await m?.disconnect().catch(() => undefined);
      set({ hrm: null, hrmConn: 'disconnected', heartRate: null });
    },

    forgetDevices: (kind) => {
      if (kind === 'trainer') forgetTrainer();
      else if (kind === 'heartRate') forgetHeartRate();
      else forgetShifters();
      set({ remembered: loadRemembered() });
    },

    disconnectController: async () => {
      const c = get().controller;
      controllerUnsubs.forEach((u) => u());
      controllerUnsubs = [];
      await c?.disconnect().catch(() => undefined);
      set({ controller: null, controllerConn: 'disconnected' });
    },

    setTodayPick: (todayPick) => set({ todayPick }),

    openWorkoutMap: (pick = null) => {
      const { run } = get();
      if (!run?.adjustable) return;
      set({ workoutMap: { pick } });
    },
    pickStep: (pick) => {
      if (get().workoutMap) set({ workoutMap: { pick } });
    },
    closeWorkoutMap: () => set({ workoutMap: null }),
    dismissSummary: () => set({ lastRide: null, outcome: null }),

    jumpToStep: (index) => {
      const { run } = get();
      if (!run?.adjustable) return;
      sendCommands(run.jumpTo(index));
      if (run.done) return finalizeRun(run);
      set({ runSnap: run.snapshot() });
      toast(`Jumped to ${run.snapshot().step.label}${undoHint()}`);
    },

    controllerAction: (a) => {
      const { run, freeErg, conn, profile, celebrations, outcome, todayPick, workoutMap, ride, lastRide } = get();
      const refresh = () => set({ runSnap: run!.snapshot() });

      // The workout map takes every press while it's open, so nothing changes the ride by accident:
      // ◀ / − previous step, ▶ / + next step, A jump, ▼ / Z close.
      if (workoutMap) {
        if (!run?.adjustable) return set({ workoutMap: null });
        const last = run.challenge.steps.length - 1;
        const at = run.snapshot().stepIndex;
        const from = workoutMap.pick ?? at;
        switch (a) {
          case 'shiftDown':
          case 'pause':
            return set({ workoutMap: { pick: Math.max(0, from - 1) } });
          case 'shiftUp':
          case 'skip':
            return set({ workoutMap: { pick: Math.min(last, workoutMap.pick == null ? at + 1 : from + 1) } });
          case 'select':
            if (workoutMap.pick == null) return set({ workoutMap: { pick: Math.min(last, at + 1) } });
            set({ workoutMap: null });
            return get().jumpToStep(workoutMap.pick);
          case 'easier':
            return set({ workoutMap: null });
          default:
            return;
        }
      }

      switch (a) {
        case 'shiftUp':
        case 'shiftDown': {
          const dir = a === 'shiftUp' ? 1 : -1;
          if (run?.ergActive) {
            if (!run.adjustable) return toast('Targets are fixed in the ramp test');
            sendCommands(run.nudgeWatts(ERG_STEP_W * dir));
            refresh();
            return toast(workoutAdjustToast(run.snapshot()));
          }
          if (!run && freeErg.on) {
            get().setFreeErg({ watts: freeErg.watts + ERG_STEP_W * dir });
            return toast(`ERG ${get().freeErg.watts} W`);
          }
          const gear = clampGear(get().gear + dir);
          set({ gear });
          if (conn === 'connected') sendCommands([{ type: 'free' }]);
          return toast(`Gear ${gear}`);
        }
        case 'harder':
        case 'easier': {
          const dir = a === 'harder' ? 1 : -1;
          if (run) {
            if (!run.adjustable) return toast('Targets are fixed in the ramp test');
            sendCommands(run.nudgeWatts(ERG_STEP_W * dir));
            refresh();
            return toast(workoutAdjustToast(run.snapshot()));
          }
          if (freeErg.on) {
            get().setFreeErg({ watts: freeErg.watts + ERG_STEP_W * dir });
            return toast(`ERG ${get().freeErg.watts} W`);
          }
          return get().controllerAction(dir > 0 ? 'shiftUp' : 'shiftDown');
        }
        case 'skip': {
          if (!run) return;
          if (!run.adjustable) return toast("You can't skip steps in the ramp test");
          sendCommands(run.skip());
          if (run.done) return finalizeRun(run);
          refresh();
          return toast(`Skipped to ${run.snapshot().step.label}${undoHint()}`);
        }
        case 'undo': {
          if (!run) return;
          if (!run.canUndo) return toast('Nothing to undo');
          sendCommands(run.undoJump());
          refresh();
          return toast(`Back to ${run.snapshot().step.label}`);
        }
        case 'pause':
        case 'resume': {
          if (!run) return;
          if (!run.adjustable) return toast("The ramp test can't be paused");
          // One "pause" button toggles; an explicit "resume" always resumes.
          const pause = a === 'pause' && !run.snapshot().manualPause;
          sendCommands(run.setPaused(pause));
          refresh();
          return toast(pause ? 'Paused' : 'Resumed');
        }
        // A, in order: close a card, undo a skip, open the workout map, start today's workout.
        case 'select': {
          if (celebrations.length) return get().dismissCelebration();
          // after the ride the result sits inside the summary, so A closes both at once
          if (!ride && lastRide) return get().dismissSummary();
          if (outcome) {
            get().dismissOutcome();
            // a completed workout or ramp test: training's done, so A ends the ride (anything else: keep riding)
            if (ride && endsRideOnA(outcome)) get().endRide();
            return;
          }
          if (run?.canUndo) return get().controllerAction('undo');
          if (run?.adjustable) return get().openWorkoutMap(Math.min(run.challenge.steps.length - 1, run.snapshot().stepIndex + 1));
          if (run || conn !== 'connected') return;
          const id = todayWorkoutId(suggestToday(profile).workout.id, todayPick);
          get().startChallenge(id);
          return toast(`Starting ${challengeById(id)?.name ?? 'ride'}`);
        }
      }
    },
  };
});

function errorMessage(e: unknown): string {
  if (e instanceof DOMException && e.name === 'NotFoundError') return 'No device selected.';
  if (e instanceof Error) return e.message;
  // Some browsers (e.g. Bluefy on iOS) reject with bare codes; say where it came from.
  console.warn('Bluetooth error', e);
  return `Bluetooth error: ${typeof e === 'object' ? JSON.stringify(e) : String(e)}`;
}

// Dev-only handle for debugging in the console: `game.getState()`.
if (import.meta.env.DEV) (globalThis as unknown as { game: typeof useGame }).game = useGame;
