/** The part of the store that answers the handlebar controller and the keyboard, and the workout map they steer. */
import { clickButtonFor, controllerSides } from '../ble/clickButtons';
import type { ControllerAction } from '../ble/controller';
import type { RunSnapshot } from '../game/challengeEngine';
import { challengeById } from '../game/challenges';
import { suggestToday } from '../game/coach';
import { clampGear, DEFAULT_GEAR } from '../game/gears';
import { routeOf, STARTS, turnToChoose } from '../game/world/trip';
import { leadingFreeRide, todayWorkoutId } from '../game/todayBonus';
import { endsRideOnA, type Steer } from './rideSlice';
import type { GetState, SetState } from './slice';
import type { TrainerLink } from './trainerLink';

/** harder / easier in ERG (free ride, or every target in a workout), and for the pacer */
export const ERG_STEP_W = 5;
const TOAST_MS = 1800;

export interface ControlSlice {
  /** virtual gear for free riding (1…GEAR_COUNT) */
  gear: number;
  /** brief feedback for controller/keyboard actions */
  toast: { text: string; id: number } | null;
  /** the last button pressed on the controller or the keyboard, and how many that makes: the one on the screen lights up */
  pressed: { action: ControllerAction; nth: number } | null;
  /**
   * The workout map (the workout profile opened up across the ride view, to jump to a step), or null when closed.
   * `pick` is the step offered for the jump. While it's open it takes every controller press.
   */
  workoutMap: { pick: number | null } | null;

  /** Handle a controller button (or keyboard shortcut). */
  controllerAction(a: ControllerAction): void;
  /** Open the workout map (workouts only), optionally with a step already offered. */
  openWorkoutMap(pick?: number | null): void;
  /** Offer a step on the workout map for the jump (null: none). */
  pickStep(index: number | null): void;
  closeWorkoutMap(): void;
  /** Workouts: jump to the start of a step (tapped on the profile). Undoable like a skip. */
  jumpToStep(index: number): void;
}

const signedW = (w: number) => `${w > 0 ? '+' : w < 0 ? '−' : '±'}${Math.abs(w)} W`;
const targetsText = (s: RunSnapshot) => (s.targetWatts != null ? `Target ${s.targetWatts} W (${signedW(s.offsetW)})` : `Targets ${signedW(s.offsetW)}`);

/** Shows a few words for a moment. */
export function createToaster(set: SetState) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (text: string) => {
    clearTimeout(timer);
    set({ toast: { text, id: Date.now() } });
    timer = setTimeout(() => set({ toast: null }), TOAST_MS);
  };
}

interface Hooks {
  link: TrainerLink;
  steer: Steer;
  toast: (text: string) => void;
}

export function createControlSlice(set: SetState, get: GetState, { link, steer, toast }: Hooks): ControlSlice {
  /** " · A to undo" when a connected Click side has the A button, so riders learn it. */
  const undoHint = () => (clickButtonFor('undo', controllerSides(get().controller)) ? ' · A to undo' : '');

  /** ERG: move the target (every target, in a workout) up or down. */
  const nudge = (dir: 1 | -1) => {
    const { run, freeErg } = get();
    if (!run) {
      get().setFreeErg({ watts: freeErg.watts + ERG_STEP_W * dir });
      return toast(`ERG ${get().freeErg.watts} W`);
    }
    if (!run.adjustable) return toast('Targets are fixed in the ramp test');
    const s = steer((r) => r.nudgeWatts(ERG_STEP_W * dir));
    if (s) toast(targetsText(s));
  };

  const nudgePace = (dir: 1 | -1) => {
    get().setPace({ watts: get().pace.watts + ERG_STEP_W * dir });
    toast(`Pacer ${get().pace.watts} W`);
  };

  const shift = (dir: 1 | -1) => {
    const { run, freeErg, conn } = get();
    if (run ? run.ergActive : freeErg.on) return nudge(dir);
    const gear = clampGear(get().gear + dir);
    set({ gear });
    if (conn === 'connected') link.send([{ type: 'free' }]);
    toast(`Gear ${gear}`);
  };

  // with a pacer, the gears stay on the shifters and this is for the pacer
  const harder = (dir: 1 | -1) => (get().pace.on ? nudgePace(dir) : get().run || get().freeErg.on ? nudge(dir) : shift(dir));

  const skip = () => {
    const { run } = get();
    if (!run) return;
    if (!run.adjustable) return toast("You can't skip steps in the ramp test");
    const s = steer((r) => r.skip());
    if (s) toast(`Skipped to ${s.step.label}${undoHint()}`);
  };

  const undo = () => {
    const { run } = get();
    if (!run) return;
    if (!run.canUndo) return toast('Nothing to undo');
    const s = steer((r) => r.undoJump());
    if (s) toast(`Back to ${s.step.label}`);
  };

  const pause = (on: boolean) => {
    const { run } = get();
    if (!run) return;
    if (!run.adjustable) return toast("The ramp test can't be paused");
    steer((r) => r.setPaused(on));
    toast(on ? 'Paused' : 'Resumed');
  };

  /** a junction is near enough to choose at */
  const turnAhead = () => {
    const { ride, virtualKph } = get();
    return !!ride && !!turnToChoose(routeOf(ride), ride.routeD, (virtualKph ?? 0) / 3.6);
  };

  /** A, in order: close a card, press the Devices window's button, take the other way at a junction, undo a skip, open the workout map, start today's workout. */
  const select = () => {
    const { run, conn, profile, celebrations, devicesOpen, outcome, todayPick, ride, lastRide } = get();
    if (celebrations.length) return get().dismissCelebration();
    if (devicesOpen) return get().finishDevices();
    // after the ride the result sits inside the summary, so A closes both at once
    if (!ride && lastRide) return get().dismissSummary();
    if (outcome) {
      get().dismissOutcome();
      // a completed workout or ramp test: training's done, so A ends the ride (anything else: keep riding)
      if (ride && endsRideOnA(outcome)) get().endRide();
      return;
    }
    if (turnAhead()) return get().takeTurn();
    if (run?.canUndo) return undo();
    if (run?.adjustable) return get().openWorkoutMap(Math.min(run.challenge.steps.length - 1, run.snapshot().stepIndex + 1));
    if (run || conn !== 'connected') return;
    const suggestion = suggestToday(profile);
    const free = !ride && leadingFreeRide(suggestion, todayPick);
    if (free) {
      get().startRide();
      return toast(`Riding free from ${STARTS[get().tripStart].name}`);
    }
    const id = todayWorkoutId(suggestion.workout.id, todayPick);
    get().startChallenge(id);
    toast(`Starting ${challengeById(id)?.name ?? 'ride'}`);
  };

  /** A held down pauses a workout, or carries on with it. With no workout to pause, it's a slow press. */
  const hold = () => {
    const { run, celebrations, devicesOpen, outcome } = get();
    if (run && !celebrations.length && !devicesOpen && !outcome && !turnAhead()) return pause(!run.snapshot().manualPause);
    select();
  };

  const actions: Record<ControllerAction, () => void> = {
    shiftUp: () => shift(1),
    shiftDown: () => shift(-1),
    harder: () => harder(1),
    easier: () => harder(-1),
    skip,
    undo,
    // One "pause" button toggles; an explicit "resume" always resumes.
    pause: () => pause(!get().run?.snapshot().manualPause),
    resume: () => pause(false),
    select,
    hold,
  };

  /**
   * The workout map takes every press while it's open, so nothing changes the ride by accident:
   * ◀ / − previous step, ▶ / + next step, A jump, ▼ / Z close.
   */
  const steerMap = (a: ControllerAction, pick: number | null) => {
    const { run } = get();
    if (!run?.adjustable) return get().closeWorkoutMap();
    const last = run.challenge.steps.length - 1;
    const at = run.snapshot().stepIndex;
    switch (a) {
      case 'shiftDown':
      case 'pause':
        return get().pickStep(Math.max(0, (pick ?? at) - 1));
      case 'shiftUp':
      case 'skip':
        return get().pickStep(Math.min(last, (pick ?? at) + 1));
      case 'select':
      case 'hold':
        if (pick == null) return get().pickStep(Math.min(last, at + 1));
        get().closeWorkoutMap();
        return get().jumpToStep(pick);
      case 'easier':
        return get().closeWorkoutMap();
    }
  };

  return {
    gear: DEFAULT_GEAR,
    toast: null,
    pressed: null,
    workoutMap: null,

    controllerAction: (a) => {
      set({ pressed: { action: a, nth: (get().pressed?.nth ?? 0) + 1 } });
      const { workoutMap, devicesOpen } = get();
      // the Devices window opens over the map
      if (workoutMap && !devicesOpen) steerMap(a, workoutMap.pick);
      else actions[a]();
    },
    openWorkoutMap: (pick = null) => {
      if (get().run?.adjustable) set({ workoutMap: { pick } });
    },
    pickStep: (pick) => {
      if (get().workoutMap) set({ workoutMap: { pick } });
    },
    closeWorkoutMap: () => set({ workoutMap: null }),
    jumpToStep: (index) => {
      if (!get().run?.adjustable) return;
      const s = steer((r) => r.jumpTo(index));
      if (s) toast(`Jumped to ${s.step.label}${undoHint()}`);
    },
  };
}
