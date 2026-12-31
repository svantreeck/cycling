/** The part of the store that answers the handlebar controller and the keyboard, and the workout's steps they pick from. */
import type { ControllerAction } from '../ble/controller';
import { isTest } from '../game/challenges';
import { clampGear, DEFAULT_GEAR } from '../game/gears';
import { stepTitle, type Change } from '../game/stepList';
import { pressOnPage } from './pagePresses';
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
  /** The workout's steps opened up, with the one that A would go to now. While they are, every press is for them. */
  picker: { step: number } | null;
  /** what's open over the ride: the menu, or the map of the world */
  menu: 'menu' | 'map' | null;

  /** Handle a controller button (or keyboard shortcut). */
  controllerAction(a: ControllerAction): void;
  /** Open up a workout's steps, at the next one unless you say which. Not where the junction ahead asks something first. */
  openPicker(step?: number): void;
  pickStep(step: number): void;
  closePicker(): void;
  /** Go to a step: skip ahead to it, start it over, go back to it or ride it once more (game/stepList.ts). It can be undone. */
  goToStep(step: number): void;
  setMenu(menu: ControlSlice['menu']): void;
}

/** what's said of each change, under the step it leads to */
const DID: Record<Change, string> = { skip: 'skipped ahead', over: 'from the top', back: 'back to it', again: 'once more', finish: 'done' };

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
    if (s) say(stepTitle(s.step), DID.skip);
  };

  const undo = () => {
    const { run } = get();
    if (!run) return;
    if (!run.canUndo) return say('Nothing to undo');
    const s = steer((r) => r.undo());
    if (s) say(stepTitle(s.step), 'where you were');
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

  /** With no ride on, the buttons are the page's, unless something is open over it or it's the last ride's summary. */
  const onPage = (a: ControllerAction) => {
    const { ride, celebrations, devicesOpen, lastRide, screen } = get();
    if (ride || celebrations.length || devicesOpen || (lastRide && screen === 'ride')) return false;
    // nothing there is held down: it's a slow press
    return pressOnPage(a === 'hold' ? 'select' : a);
  };

  /** A with no ride on and none for the page: press the Devices window's button, or close what's up. */
  const selectOnPage = () => {
    const { celebrations, devicesOpen, lastRide, screen } = get();
    if (devicesOpen) return get().finishDevices();
    if (celebrations.length) return get().dismissCelebration();
    // with the workout's outcome, which is part of it
    if (lastRide && screen === 'ride') get().dismissSummary();
  };

  /**
   * A, in order: take the other way at a junction, close the menu, end the ride after a workout or a test that's been
   * completed (or ride on after one that wasn't), undo the last change of step, open up the steps.
   */
  const select = () => {
    const { run, devicesOpen, outcome, ride, menu, screen } = get();
    if (!ride) return selectOnPage();
    if (devicesOpen) return get().finishDevices();
    // back to the ride before anything there is changed unseen
    if (screen !== 'ride') return get().setScreen('ride');
    if (menu === 'map') return set({ menu: null });
    // a press that comes a moment too late for the turn does nothing else instead
    const near = turnNow(get());
    if (near) return near.open ? get().takeTurn() : undefined;
    if (menu) return set({ menu: null });
    if (outcome) {
      get().dismissOutcome();
      if (endsRideOnA(outcome)) get().endRide();
      return;
    }
    if (run?.canUndo) return undo();
    if (run?.adjustable) get().openPicker();
  };

  /** Z closes what's open, and is for easier otherwise. */
  const close = () => {
    const { menu, outcome } = get();
    if (menu) return set({ menu: null });
    if (outcome && !turnNow(get())) return get().dismissOutcome();
    harder(-1);
  };

  /**
   * A held down: in a workout it pauses, or carries on, and in a test it says you're done. Riding free it goes on to the next
   * way to ride or, once you've stopped, ends the ride. With a card open it's a slow press, and at a junction too, unless
   * the ride waits there.
   */
  const hold = () => {
    const { run, ride, devicesOpen, outcome, menu, screen } = get();
    const waits = run ? run.snapshot().manualPause : ride?.paused;
    if (!ride || devicesOpen || screen !== 'ride' || outcome || menu || (turnNow(get())?.open && !waits)) return select();
    if (run && isTest(run.challenge)) return run.currentStep.kind === 'warmup' ? say("The test can't be paused") : get().abortChallenge();
    if (run) return pause(!waits);
    if (waits) return get().endRide();
    nextWay();
  };

  const actions: Record<ControllerAction, () => void> = {
    shiftUp: () => shift(1),
    shiftDown: () => shift(-1),
    harder: () => harder(1),
    easier: close,
    skip,
    undo,
    // One "pause" button toggles; an explicit "resume" always resumes.
    pause: () => pause(!get().run?.snapshot().manualPause),
    resume: () => pause(false),
    select,
    hold,
  };

  /**
   * The steps take every press while they're open, so nothing changes the ride by accident: B or ◀ for the one before, + or ▶
   * for the next, A to go there, Z to close them.
   */
  const pickWith = (a: ControllerAction, step: number) => {
    switch (a) {
      case 'shiftDown':
      case 'pause':
        return get().pickStep(step - 1);
      case 'shiftUp':
      case 'skip':
        return get().pickStep(step + 1);
      case 'select':
      case 'hold':
        return get().goToStep(step);
      case 'easier':
        return get().closePicker();
    }
  };

  return {
    gear: DEFAULT_GEAR,
    popup: null,
    pressed: null,
    picker: null,
    menu: null,

    controllerAction: (a) => {
      set({ pressed: { action: a, nth: (get().pressed?.nth ?? 0) + 1 } });
      const { picker, devicesOpen } = get();
      // the Devices window opens over the steps, and a junction comes before them
      if (picker && !devicesOpen && !turnNow(get())) pickWith(a, picker.step);
      else if (!onPage(a)) actions[a]();
    },
    openPicker: (step) => {
      const { run } = get();
      if (run?.adjustable && !turnNow(get())) set({ picker: { step: Math.min(run.lastPick, step ?? run.snapshot().stepIndex + 1) }, menu: null });
    },
    pickStep: (step) => {
      const { picker, run } = get();
      if (picker && run) set({ picker: { step: Math.max(0, Math.min(run.lastPick, step)) } });
    },
    closePicker: () => set({ picker: null }),
    goToStep: (step) => {
      set({ picker: null });
      const change = get().run?.changeAt(step);
      const s = change && steer((r) => r.goTo(step));
      if (s) say(stepTitle(s.step), DID[change]);
    },
    setMenu: (menu) => set({ menu, picker: null }),
  };
}
