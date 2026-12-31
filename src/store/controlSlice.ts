/** The part of the store that answers the handlebar controller and the keyboard, and the workout map they steer. */
import type { ControllerAction } from '../ble/controller';
import { suggestToday } from '../game/coach';
import { clampGear, DEFAULT_GEAR } from '../game/gears';
import { leadingFreeRide, todayWorkoutId } from '../game/todayBonus';
import { endsRideOnA, turnNow, type Steer } from './rideSlice';
import type { GetState, SetState } from './slice';
import type { TrainerLink } from './trainerLink';

/** harder / easier in ERG (free ride, or every target in a workout), and for the pacer */
export const ERG_STEP_W = 5;
const POPUP_MS = 1700;
/** held A goes past the pacer on its way back to shifting: stay for this long and they come along (ms) */
const PASSING_MS = 1500;

/** What a press has just done, for a moment: big on the ride screen, and in words on the other pages. */
export interface Popup {
  id: number;
  big: string;
  small?: string;
  /** the ride screen shows it as it is: something switched there, or a number changed */
  seen?: true;
}

export interface ControlSlice {
  /** virtual gear for free riding (1…GEAR_COUNT) */
  gear: number;
  popup: Popup | null;
  /** the last button pressed on the controller or the keyboard, and how many that makes: the one on the screen lights up */
  pressed: { action: ControllerAction; nth: number } | null;
  /**
   * The workout map (the workout profile opened up across the ride view, to jump to a step), or null when closed.
   * `pick` is the step offered for the jump. While it's open it takes every controller press.
   */
  workoutMap: { pick: number | null } | null;
  /** what's open over the ride: the menu, or the map of the world */
  menu: 'menu' | 'map' | null;

  /** Handle a controller button (or keyboard shortcut). */
  controllerAction(a: ControllerAction): void;
  /** Open the workout map (workouts only), optionally with a step already offered. */
  openWorkoutMap(pick?: number | null): void;
  /** Offer a step on the workout map for the jump (null: none). */
  pickStep(index: number | null): void;
  closeWorkoutMap(): void;
  setMenu(menu: ControlSlice['menu']): void;
  /** Workouts: jump to the start of a step (tapped on the profile). Undoable like a skip. */
  jumpToStep(index: number): void;
}

const onEvery = (w: number) => (w ? `${w > 0 ? '+' : '−'}${Math.abs(w)} W on every step` : 'as planned');

export type Say = (big: string, small?: string, seen?: true) => void;
/** Shows a few words for a moment. */
export function createSay(set: SetState): Say {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let id = 0;
  return (big, small, seen) => {
    clearTimeout(timer);
    set({ popup: { id: ++id, big, small, seen } });
    timer = setTimeout(() => set({ popup: null }), POPUP_MS);
  };
}

interface Hooks {
  link: TrainerLink;
  steer: Steer;
  say: Say;
}

export function createControlSlice(set: SetState, get: GetState, { link, steer, say }: Hooks): ControlSlice {
  /** ERG: move the target (every target, in a workout) up or down. */
  const nudge = (dir: 1 | -1) => {
    const { run, freeErg } = get();
    if (!run) {
      get().setFreeErg({ watts: freeErg.watts + ERG_STEP_W * dir });
      return say(`${get().freeErg.watts} W`, 'ERG target');
    }
    if (!run.adjustable) return say("The test's watts are fixed");
    const s = steer((r) => r.nudgeWatts(ERG_STEP_W * dir));
    if (s) say(s.targetWatts != null ? `${s.targetWatts} W` : `${s.offsetW > 0 ? '+' : ''}${s.offsetW} W`, onEvery(s.offsetW));
  };

  const nudgePace = (dir: 1 | -1) => {
    get().setPace({ watts: get().pace.watts + ERG_STEP_W * dir });
    say(`${get().pace.watts} W`, "the pacer's", true);
  };

  const shift = (dir: 1 | -1) => {
    const { run, freeErg, conn } = get();
    if (run ? run.ergActive : freeErg.on) return nudge(dir);
    const gear = clampGear(get().gear + dir);
    set({ gear });
    if (conn === 'connected') link.send([{ type: 'free' }]);
    say(String(gear), 'gear');
  };

  // with a pacer, the gears stay on the shifters and this is for the pacer
  const harder = (dir: 1 | -1) => (get().pace.on ? nudgePace(dir) : get().run || get().freeErg.on ? nudge(dir) : shift(dir));

  const skip = () => {
    const { run } = get();
    if (!run) return;
    if (!run.adjustable) return say("The test's steps can't be skipped");
    const s = steer((r) => r.skip());
    if (s) say(s.step.label, 'skipped ahead');
  };

  const undo = () => {
    const { run } = get();
    if (!run) return;
    if (!run.canUndo) return say('Nothing to undo');
    const s = steer((r) => r.undoJump());
    if (s) say(s.step.label, 'where you were');
  };

  const pause = (on: boolean) => {
    const { run } = get();
    if (!run) return;
    if (!run.adjustable) return say("The test can't be paused");
    steer((r) => r.setPaused(on));
    say(on ? 'Paused' : 'On you go', undefined, true);
  };

  /** Riding free, from one way to ride to the next: shifting, ERG if the trainer can, the pacer, and round again. */
  const nextWay = () => {
    const { trainer, freeErg, pace } = get();
    if (pace.on) {
      get().setPace({ on: false });
      return say('Shift', `in gear ${get().gear}`, true);
    }
    if (trainer?.capabilities.erg && !freeErg.on) {
      get().setFreeErg({ on: true });
      return say('ERG', `holds ${get().freeErg.watts} W`, true);
    }
    // someone on their way round to shifting again doesn't want a tow
    get().setPace({ on: true, from: Date.now() + PASSING_MS });
    say('Pacer', `at ${get().pace.watts} W`, true);
  };

  /**
   * A, in order: close a card, press the Devices window's button, take the other way at a junction, close the menu, undo a
   * skip, open the workout map. With no ride on it starts today's.
   */
  const select = () => {
    const { run, conn, profile, celebrations, devicesOpen, outcome, todayPick, ride, lastRide, menu } = get();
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
    if (menu === 'map') return set({ menu: null });
    // a press that comes a moment too late for the turn does nothing else instead
    const near = turnNow(get());
    if (near) return near.open ? get().takeTurn() : undefined;
    if (menu) return set({ menu: null });
    if (run?.canUndo) return undo();
    if (run?.adjustable) return get().openWorkoutMap(Math.min(run.challenge.steps.length - 1, run.snapshot().stepIndex + 1));
    if (ride || conn !== 'connected') return;
    const suggestion = suggestToday(profile);
    if (leadingFreeRide(suggestion, todayPick)) return get().startRide();
    get().startChallenge(todayWorkoutId(suggestion.workout.id, todayPick));
  };

  /**
   * A held down: in a workout it pauses, or carries on. Riding free it goes on to the next way to ride or, once you've
   * stopped, ends the ride. With a card open it's a slow press, and at a junction too, unless the ride waits there.
   */
  const hold = () => {
    const { run, ride, celebrations, devicesOpen, outcome, menu } = get();
    const waits = run ? run.snapshot().manualPause : ride?.paused;
    if (celebrations.length || devicesOpen || outcome || !ride || menu || (turnNow(get())?.open && !waits)) return select();
    if (run) return pause(!waits);
    if (waits) return get().endRide();
    nextWay();
  };

  const actions: Record<ControllerAction, () => void> = {
    shiftUp: () => shift(1),
    shiftDown: () => shift(-1),
    harder: () => harder(1),
    easier: () => (get().menu ? set({ menu: null }) : harder(-1)),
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
    popup: null,
    pressed: null,
    workoutMap: null,
    menu: null,

    controllerAction: (a) => {
      set({ pressed: { action: a, nth: (get().pressed?.nth ?? 0) + 1 } });
      const { workoutMap, devicesOpen } = get();
      // the Devices window opens over the map
      if (workoutMap && !devicesOpen) steerMap(a, workoutMap.pick);
      else actions[a]();
    },
    openWorkoutMap: (pick = null) => {
      if (get().run?.adjustable) set({ workoutMap: { pick }, menu: null });
    },
    pickStep: (pick) => {
      if (get().workoutMap) set({ workoutMap: { pick } });
    },
    closeWorkoutMap: () => set({ workoutMap: null }),
    setMenu: (menu) => set({ menu, workoutMap: null }),
    jumpToStep: (index) => {
      if (!get().run?.adjustable) return;
      const s = steer((r) => r.jumpTo(index));
      if (s) say(s.step.label, 'jumped there');
    },
  };
}
