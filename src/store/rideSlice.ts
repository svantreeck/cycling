/** The part of the store that holds the ride: starting, advancing and finishing it, and the workout ridden in it. */
import { worldOffered } from '../beta';
import type { TrainerSample } from '../ble/trainer';
import { localDate } from '../dates';
import { ChallengeRun, type RunSnapshot, type TrainerCommand } from '../game/challengeEngine';
import { challengeById, isTest } from '../game/challenges';
import type { Feel } from '../game/coach';
import type { QuestEvent } from '../game/quests';
import { DEFAULT_ROUTE, type LandId, type RouteId } from '../game/routes';
import { routeOf, startIn, switchTurn, turnToChoose, type StartId } from '../game/world/trip';
import { todayBonusId, type TodayPick } from '../game/todayBonus';
import { saveTrack, TrackRecorder } from '../strava/track';
import { keepScreenAwake } from '../wakeLock';
import { finishRun, type RunOutcome } from './finishRun';
import type { Profile, RideSummary } from './persistence';
import type { ChangeProfile } from './profileSlice';
import { advanceRide, finishRide, newRide, roll, standstill, type Celebration, type LiveRide } from './rideSession';
import type { GetState, SetState } from './slice';
import type { TrainerLink } from './trainerLink';
import { dropUnfinished, keepUnfinished, readUnfinished } from './unfinishedRide';

export const ERG_MIN_W = 50;
export const ERG_MAX_W = 1000;
const clampErg = (w: number) => Math.round(Math.min(ERG_MAX_W, Math.max(ERG_MIN_W, w)));

/** the ride under way is saved this often */
const KEEP_MS = 30_000;

/** the pacer rides at this share of FTP until you say otherwise: in their draft that's an endurance pace for you */
const PACE_SHARE = 0.7;

/** quest events kept for the ride view */
const QUEST_FEED_MAX = 6;

/** User-chosen ERG target for free riding (outside workouts). */
export interface FreeErg {
  on: boolean;
  watts: number;
}

/** The pacer in a free ride (game/pacer.ts), and the power they ride at. */
export interface Pace {
  on: boolean;
  watts: number;
}

/** A quest event, numbered so the ride view can show each one once. */
export type QuestNotice = QuestEvent & { id: number; at: number };

export interface RideSlice {
  ride: LiveRide | null;
  /** the ride just finished, while its summary is up */
  lastRide: RideSummary | null;
  /** `lastRide` was cut short when the browser closed, and has just been put in the history */
  recovered: boolean;
  /** the workout or ramp test being ridden, and where it is */
  run: ChallengeRun | null;
  runSnap: RunSnapshot | null;
  /** what the workout just finished earned, while its card is up */
  outcome: RunOutcome | null;
  celebrations: Celebration[];
  freeErg: FreeErg;
  /** never on together with `freeErg`: a pacer is there to be followed */
  pace: Pace;
  /** road speed from power and the rider's size (game/physics.ts); null until the trainer sends data */
  virtualKph: number | null;
  /** the trainer is in free-ride simulation, so the virtual gear sets the resistance */
  shifting: boolean;
  /** the route the next ride starts on */
  routeId: RouteId;
  /** and where in the world, when that's the route */
  tripStart: StartId;
  /** recent quest events (waystones, climbs, laps), newest last */
  questFeed: QuestNotice[];
  todayPick: TodayPick | null;

  /** Pick the route for the next ride. */
  setRoute(id: RouteId): void;
  /** Ride in this land next: on its own route, or from there in the world if that's what's picked. */
  goTo(land: LandId): void;
  /** Pick where in the world the next ride begins. */
  setTripStart(id: StartId): void;
  /** Go the other way at the junction ahead, or the first way after all. */
  takeTurn(): void;
  /** Start a ride, on `routeId` or the selected route. */
  startRide(routeId?: RouteId): void;
  endRide(): void;
  startChallenge(id: string, routeId?: RouteId): void;
  abortChallenge(): void;
  /** Turn free-ride ERG on/off or change its target. Ignored while a workout controls the trainer. */
  setFreeErg(patch: Partial<FreeErg>): void;
  /** Bring the pacer along or send them off, or change their power. Ignored during a workout. */
  setPace(patch: Partial<Pace>): void;
  setTodayPick(pick: TodayPick | null): void;
  /** Post-workout check-in: record how the last workout felt (the coach uses it to pick the next rung). */
  rateWorkout(feel: Feel): void;
  /** Post-ride check-in for the ride as a whole (free rides too); the coach looks for trends across rides. */
  rateRide(feel: Feel): void;
  dismissOutcome(): void;
  dismissCelebration(): void;
  /** Close the finish panel after a ride. */
  dismissSummary(): void;
}

/** On the result card mid-ride, A ends the ride after a completed workout or ramp test, and keeps riding after one cut short. */
export const endsRideOnA = (o: RunOutcome) => o.result.passed;

type Ridden = LiveRide['challenges'][number];
/** The list with `feel` noted on the last entry that matches. */
function rate(list: Ridden[], feel: Feel, matches: (c: Ridden) => boolean): Ridden[] {
  const at = list.map(matches).lastIndexOf(true);
  return at < 0 ? list : list.map((c, i) => (i === at ? { ...c, feel } : c));
}

interface Hooks {
  link: TrainerLink;
  save: (p: Profile) => boolean;
  change: ChangeProfile;
  autosave: () => void;
}

export function createRideSlice(set: SetState, get: GetState, profile: Profile, { link, save, change, autosave }: Hooks) {
  /** Second-by-second track of the current ride (kept outside the store: it grows every second). */
  let track = new TrackRecorder();
  let rolling = standstill();
  let noticeId = 0;
  /** when the ride under way was last saved */
  let keptAt = 0;

  /** Out of ERG, and away from the pacer. */
  const rideAlone = () => set((s) => ({ freeErg: { ...s.freeErg, on: false }, pace: { ...s.pace, on: false } }));
  /** an easy share of FTP, to the nearest 5 W */
  const share = (ftp: number, of: number) => clampErg(Math.round((ftp * of) / 5) * 5);

  /** In case the browser closes before the ride is over. */
  const keepRide = () => {
    keptAt = Date.now();
    const { ride } = get();
    if (ride) keepUnfinished({ ride, points: track.points, distance: track.distance });
  };

  const finish = (run: ChallengeRun) => {
    const runSnap = run.snapshot();
    const result = runSnap.result ?? { passed: false, aborted: true, reason: 'Ended.' };
    const { ride, profile, celebrations } = get();
    const done = finishRun(profile, run.challenge, result, run.bonusId === run.challenge.id);
    const { xp } = done.outcome;
    change(done.profile, {
      run: null,
      runSnap,
      workoutMap: null,
      outcome: done.outcome,
      celebrations: [...celebrations, ...done.celebrations],
      ride: ride && { ...ride, xp: ride.xp + xp, challenges: [...ride.challenges, { id: run.challenge.id, passed: result.passed, xp }] },
    });
  };

  /**
   * Do something to the workout: pass on what it has to tell the trainer, then show where it is now, or finish it.
   * Returns where it is, or null once finished.
   */
  const steer = (act: (run: ChallengeRun) => TrainerCommand[]): RunSnapshot | null => {
    const { run } = get();
    if (!run) return null;
    link.send(act(run));
    if (run.done) {
      finish(run);
      return null;
    }
    const runSnap = run.snapshot();
    set({ runSnap });
    return runSnap;
  };

  /** A reading from the trainer: move everything on by it. */
  const onSample = (sample: TrainerSample) => {
    const { ride, profile, heartRate, questFeed, celebrations, trainer, pace } = get();
    if (ride) {
      const now = Date.now();
      const a = advanceRide(ride, profile, rolling, { sample, heartRate, simulated: trainer?.kind === 'mock', pace: pace.on ? pace.watts : null, now, today: localDate() });
      rolling = a.rolling;
      track.add({ ...sample, speedKph: a.kph }, a.dtMs, a.moving, heartRate);
      if (a.worthSaving) save(a.profile);
      set({
        sample,
        ride: a.ride,
        profile: a.profile,
        virtualKph: a.kph,
        ...(a.events.length && { questFeed: [...questFeed, ...a.events.map((e) => ({ ...e, id: ++noticeId, at: now }))].slice(-QUEST_FEED_MAX) }),
        ...(a.celebrations.length && { celebrations: [...celebrations, ...a.celebrations] }),
      });
    } else {
      rolling = roll(rolling, sample, profile, null);
      set({ sample, virtualKph: rolling.mps * 3.6 });
    }
    steer((run) => run.update(sample));
    link.followRoad();
    autosave();
    if (Date.now() - keptAt > KEEP_MS) keepRide();
  };

  const slice: RideSlice = {
    ride: null,
    lastRide: null,
    recovered: false,
    run: null,
    runSnap: null,
    outcome: null,
    celebrations: [],
    freeErg: { on: false, watts: share(profile.ftp, 0.6) },
    pace: { on: false, watts: share(profile.ftp, PACE_SHARE) },
    virtualKph: null,
    shifting: false,
    routeId: profile.lastRoute === 'world' && !worldOffered() ? DEFAULT_ROUTE : profile.lastRoute ?? DEFAULT_ROUTE,
    tripStart: profile.lastStart ?? 'town',
    questFeed: [],
    todayPick: null,

    setRoute: (routeId) => {
      if (!get().ride) set({ routeId });
    },

    setTripStart: (tripStart) => {
      if (!get().ride) set({ tripStart });
    },

    goTo: (land) => (get().routeId === 'world' ? get().setTripStart(startIn(land)) : get().setRoute(land)),

    takeTurn: () => {
      const { ride, virtualKph } = get();
      const turn = ride?.trip && turnToChoose(routeOf(ride), ride.routeD, (virtualKph ?? 0) / 3.6);
      if (turn) set({ ride: { ...ride, trip: switchTurn(ride.trip!, turn.nth) } });
    },

    startRide: (picked) => {
      if (get().ride) return;
      const routeId = picked ?? get().routeId;
      keepScreenAwake(true);
      track = new TrackRecorder();
      rolling = { ...rolling, mps: 0 };
      change({ ...get().profile, lastRoute: routeId, ...(routeId === 'world' && { lastStart: get().tripStart }) }, { routeId, questFeed: [], ride: newRide(routeId, Date.now(), get().tripStart), lastRide: null, recovered: false, screen: 'ride' });
    },

    endRide: () => {
      steer((run) => run.end());
      const { ride, profile, celebrations } = get();
      if (!ride) return;
      link.send([{ type: 'free' }]);
      rideAlone();
      keepScreenAwake(false);
      const done = finishRide(ride, profile, track);
      if (done.kept && track.points.length) saveTrack({ rideId: done.summary.id, startedAt: ride.startedAt, points: track.points });
      dropUnfinished();
      const saved = change(done.profile, { ride: null, workoutMap: null, lastRide: done.summary, celebrations: [...celebrations, ...done.celebrations] });
      // a ride that couldn't be saved is worth a warning even if an earlier one was dismissed
      set({ saveFailed: !saved });
      void get().protectStorage();
    },

    startChallenge: (id, routeId) => {
      const { trainer, conn, profile, run, todayPick } = get();
      const challenge = challengeById(id);
      if (!challenge) return;
      if (run) return set({ error: 'Finish the current workout first.' });
      if (!trainer || conn !== 'connected') return set({ error: 'Connect your trainer first.' });
      if (challenge.steps.some((s) => s.mode === 'erg') && !trainer.capabilities.erg) {
        return set({
          error:
            "This trainer isn't letting the app set its resistance (ERG), which workouts need. Close any other app connected to it, update its firmware in the maker's app, then connect again. Free rides work without it.",
        });
      }
      get().startRide(routeId);
      // The workout takes over the trainer; free-ride ERG and the pacer stay off afterward.
      rideAlone();
      const next = new ChallengeRun(challenge, profile.ftp);
      next.bonusId = todayBonusId(profile, todayPick);
      link.send(next.start());
      set({ run: next, runSnap: next.snapshot(), outcome: null, workoutMap: null, screen: 'ride' });
    },

    abortChallenge: () => void steer((run) => run.abort()),

    setFreeErg: (patch) => {
      const { run, trainer, conn, freeErg } = get();
      if (run) return;
      const next: FreeErg = {
        on: (patch.on ?? freeErg.on) && !!trainer?.capabilities.erg,
        watts: clampErg(patch.watts ?? freeErg.watts),
      };
      set((s) => ({ freeErg: next, ...(next.on && { pace: { ...s.pace, on: false } }) }));
      if (conn !== 'connected') return;
      if (next.on && (!freeErg.on || next.watts !== freeErg.watts)) link.send([{ type: 'erg', watts: next.watts }]);
      else if (!next.on && freeErg.on) link.send([{ type: 'free' }]);
    },

    setPace: (patch) => {
      const { run, ride, pace } = get();
      if (run || !ride) return;
      const next: Pace = { on: patch.on ?? pace.on, watts: clampErg(patch.watts ?? pace.watts) };
      if (next.on) get().setFreeErg({ on: false });
      set({ pace: next });
    },

    setTodayPick: (todayPick) => set({ todayPick }),

    rateWorkout: (feel) => {
      const { outcome, ride, profile, lastRide } = get();
      if (!outcome) return;
      const rated = <R extends { challenges: Ridden[] }>(r: R): R => ({ ...r, challenges: rate(r.challenges, feel, (c) => c.id === outcome.challenge.id) });
      const also = { outcome: { ...outcome, feel } };
      if (ride) return set({ ...also, ride: rated(ride) });
      // The ride already ended: tag it in the saved history.
      const last = profile.rides.length - 1;
      change({ ...profile, rides: profile.rides.map((r, i) => (i === last ? rated(r) : r)) }, { ...also, lastRide: lastRide && rated(lastRide) });
    },

    rateRide: (feel) => {
      const { profile, lastRide } = get();
      if (!lastRide) return;
      const isWorkout = (id: string) => {
        const c = challengeById(id);
        return !!c && !isTest(c);
      };
      // Also tag a finished workout that wasn't rated, so its ladder steps up (or repeats) to match.
      const rated = (r: RideSummary): RideSummary => ({ ...r, feel, challenges: rate(r.challenges, feel, (c) => c.passed && !c.feel && isWorkout(c.id)) });
      change({ ...profile, rides: profile.rides.map((r) => (r.id === lastRide.id ? rated(r) : r)) }, { lastRide: rated(lastRide) });
    },

    dismissOutcome: () => set({ outcome: null, runSnap: null }),
    dismissCelebration: () => set((s) => ({ celebrations: s.celebrations.slice(1) })),
    dismissSummary: () => set({ lastRide: null, recovered: false, outcome: null }),
  };

  return {
    slice,
    onSample,
    /** The page is about to go, or may never come back: save the ride as it is now. */
    keepNow: () => {
      if (!get().ride) return;
      save(get().profile);
      keepRide();
    },
    /** A ride that was cut short when the browser closed goes into the history now. */
    recover: () => {
      const left = readUnfinished();
      if (!left) return;
      const { profile } = get();
      const known = profile.rides.some((r) => r.startedAt === left.ride.startedAt);
      const done = known ? null : finishRide(left.ride, profile, left);
      if (done?.kept) {
        if (left.points.length) saveTrack({ rideId: done.summary.id, startedAt: left.ride.startedAt, points: left.points });
        change(done.profile, { lastRide: done.summary, recovered: true });
      }
      dropUnfinished();
    },
    steer,
    /** The bike stops, and the trainer's clock starts afresh. */
    stand: () => {
      rolling = standstill();
    },
  };
}
export type Steer = ReturnType<typeof createRideSlice>['steer'];
