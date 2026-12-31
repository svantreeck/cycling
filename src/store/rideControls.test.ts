import { vi } from 'vitest';
import type { TrainerSample } from '../ble/trainer';
import { WORKOUTS } from '../game/challenges';
import { suggestToday } from '../game/coach';
import { tripRoute } from '../game/world/trip';
import { levelUp } from './rideSession';

/** A trainer the test drives by hand. */
const fake = vi.hoisted(() => {
  const state = { emit: (_s: TrainerSample) => {} };
  class FakeTrainer {
    name = 'Fake';
    kind = 'mock' as const;
    capabilities = { erg: true, simulation: true };
    async connect() {}
    async disconnect() {}
    onSample(cb: (s: TrainerSample) => void) {
      state.emit = cb;
      return () => {};
    }
    onDisconnect() {
      return () => {};
    }
    async setErgPower() {}
    async setFreeRide() {}
  }
  return { state, FakeTrainer };
});
vi.mock('../ble/mockTrainer', () => ({ MockTrainer: fake.FakeTrainer }));

const { useGame } = await import('./gameStore');
const { setPresses } = await import('./pagePresses');

let t = 0;
function pedal(sec: number, power = 150) {
  for (let i = 0; i < sec; i++) {
    vi.setSystemTime(Date.now() + 1000);
    fake.state.emit({ t: (t += 1000), power, cadence: power ? 85 : 0, speedKph: 30 });
  }
}
const A = () => useGame.getState().controllerAction('select');
const step = () => useGame.getState().runSnap!.stepIndex;
/** a workout with enough steps to move around in */
const workout = WORKOUTS.find((w) => w.steps.length >= 5)!;

describe("the A button and the workout's steps", () => {
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 17, 18, 0));
    await useGame.getState().connectMock();
    useGame.getState().updateProfile({ settings: { ...useGame.getState().profile.settings, onboarded: true } });
    useGame.getState().startChallenge(workout.id);
    pedal(5);
  });

  it('opens them up with the next one offered', () => {
    A();
    expect(useGame.getState().picker).toEqual({ step: step() + 1 });
  });

  it('takes the Click buttons while open: move the pick, and the ride is untouched', () => {
    const before = useGame.getState().runSnap!.offsetW;
    useGame.getState().controllerAction('shiftUp');
    useGame.getState().controllerAction('skip');
    expect(useGame.getState().picker!.step).toBe(step() + 3);
    useGame.getState().controllerAction('pause');
    expect(useGame.getState().picker!.step).toBe(step() + 2);
    useGame.getState().controllerAction('harder');
    expect(useGame.getState().runSnap!.offsetW).toBe(before);
    expect(useGame.getState().runSnap!.manualPause).toBe(false);
    expect(step()).toBe(0);
  });

  it('A goes to the picked step and closes them', () => {
    A();
    expect(useGame.getState().picker).toBeNull();
    expect(step()).toBe(2);
  });

  it('A right after that undoes it, before it opens them again', () => {
    pedal(3);
    A();
    expect(step()).toBe(0);
    expect(useGame.getState().picker).toBeNull();
    // with nothing left to undo, A opens them again, and Z closes them
    A();
    expect(useGame.getState().picker).not.toBeNull();
    useGame.getState().controllerAction('easier');
    expect(useGame.getState().picker).toBeNull();
  });

  it('A held down pauses and carries on, and with the steps open is just a slow press', () => {
    const g = useGame.getState;
    g().controllerAction('hold');
    expect(g().runSnap!.manualPause).toBe(true);
    g().controllerAction('hold');
    expect(g().runSnap!.manualPause).toBe(false);
    expect(g().picker).toBeNull();
    A();
    g().controllerAction('hold');
    expect(g().picker).toBeNull();
    expect(g().runSnap!.manualPause).toBe(false);
    pedal(1);
    A(); // undo that
    expect(step()).toBe(0);
  });

  it('closes a card first: the workout outcome, then the finish panel', () => {
    useGame.getState().abortChallenge();
    expect(useGame.getState().outcome).not.toBeNull();
    useGame.getState().controllerAction('hold');
    expect(useGame.getState().outcome).toBeNull();
    pedal(60);
    useGame.getState().endRide();
    // the stat level-ups the ride earned come first, then the finish panel
    while (useGame.getState().celebrations.length) A();
    expect(useGame.getState().lastRide).not.toBeNull();
    A();
    expect(useGame.getState()).toMatchObject({ lastRide: null, screen: 'home' });
    // and with nothing open, A does what the page has for it
    A();
    expect(useGame.getState().run).toBeNull();
    const leave = setPresses({ select: () => useGame.getState().startChallenge('wk-z2-30') });
    A();
    leave();
    expect(useGame.getState().run).not.toBeNull();
  });
});

describe('the A button on a finished workout', () => {
  it('ends the ride after a completed workout, straight to the summary', () => {
    // finish whatever the tests above left running
    for (let i = 0; i < 3 && useGame.getState().run; i++) useGame.getState().abortChallenge();
    if (useGame.getState().ride) useGame.getState().endRide();
    useGame.getState().dismissSummary();
    while (useGame.getState().celebrations.length) useGame.getState().dismissCelebration();
    useGame.getState().startChallenge(workout.id);
    pedal(5);
    useGame.getState().goToStep(workout.steps.length - 1);
    pedal(workout.steps.at(-1)!.durationSec + 5);
    const o = useGame.getState().outcome;
    expect(o?.result.passed).toBe(true);
    expect(useGame.getState().ride).not.toBeNull();
    A();
    expect(useGame.getState().ride).toBeNull();
    expect(useGame.getState().lastRide).not.toBeNull();
  });
});

describe('the outcome of a workout, while the ride goes on', () => {
  const g = useGame.getState;
  const over = (passed: boolean) => {
    clear();
    g().startChallenge(workout.id);
    pedal(5);
    if (passed) {
      g().goToStep(workout.steps.length - 1);
      pedal(workout.steps.at(-1)!.durationSec + 5);
    } else g().abortChallenge();
    expect(g().outcome?.result.passed).toBe(passed);
    // nowhere near a junction
    useGame.setState((s) => ({ ride: { ...s.ride!, routeD: 2000 } }));
  };

  it('closes with Z, whichever it was, and the ride goes on', () => {
    for (const passed of [true, false]) {
      over(passed);
      const { gear } = g();
      g().controllerAction('easier');
      expect(g()).toMatchObject({ outcome: null, gear });
      expect(g().ride).not.toBeNull();
    }
  });

  it('leaves + and B to the gears', () => {
    over(true);
    const { gear } = g();
    g().controllerAction('shiftUp');
    expect(g().gear).toBe(gear + 1);
    g().controllerAction('shiftDown');
    expect(g().outcome).not.toBeNull();
  });

  it('waits at a junction: there, A is for the turn', () => {
    over(true);
    const junction = tripRoute(g().ride!.trip!).turns[0];
    useGame.setState((s) => ({ ride: { ...s.ride!, routeD: junction.parts - 60 } }));
    A();
    expect(g().ride!.trip!.switched).toEqual([junction.nth]);
    expect(g().outcome).not.toBeNull();
    g().controllerAction('easier');
    expect(g().outcome).not.toBeNull();
    useGame.setState((s) => ({ ride: { ...s.ride!, routeD: 2000 } }));
    A();
    expect(g().ride).toBeNull();
  });
});

describe('with another page open during a ride', () => {
  const g = useGame.getState;
  it('A only comes back to it: nothing there is changed unseen', () => {
    clear();
    g().startChallenge(workout.id);
    pedal(5);
    for (const press of ['select', 'hold'] as const) {
      g().setScreen('garage');
      g().controllerAction(press);
      expect(g()).toMatchObject({ screen: 'ride', picker: null });
      expect(g().runSnap!.manualPause).toBe(false);
    }
    A();
    expect(g().picker).not.toBeNull();
    clear();
  });
});

describe('something to celebrate', () => {
  const g = useGame.getState;
  it('is shown in passing during a ride, takes no press from it, and comes again after it', () => {
    clear();
    g().startRide();
    pedal(70, 200);
    useGame.setState((s) => ({ ride: { ...s.ride!, routeD: 2000 }, celebrations: [levelUp(3, 4)], cheered: [] }));
    A();
    expect(g().celebrations).toHaveLength(1);
    // its time is up
    g().dismissCelebration();
    expect(g()).toMatchObject({ celebrations: [], cheered: [{ kind: 'levelUp', levels: [4] }] });
    useGame.setState({ celebrations: [levelUp(4, 5)] });
    g().endRide();
    expect(g().celebrations[0]).toMatchObject({ kind: 'levelUp', levels: [4, 5] });
    expect(g().cheered).toEqual([]);
    A();
    expect(g().celebrations.some((c) => c.kind === 'levelUp')).toBe(false);
    expect(g().cheered).toEqual([]);
    clear();
  });
});

/** Close every card and end whatever the tests above left running. */
function clear() {
  const g = useGame.getState;
  for (let i = 0; i < 3 && g().run; i++) g().abortChallenge();
  g().endRide();
  g().dismissOutcome();
  g().dismissSummary();
  while (g().celebrations.length) g().dismissCelebration();
}

describe("today's ride bonus", () => {
  it('is paid once a day, for the workout that was offered', () => {
    clear();
    vi.setSystemTime(new Date(2026, 11, 19, 18, 0));
    // today's ride, swapped for this workout
    useGame.getState().setTodayPick({ suggestionId: suggestToday(useGame.getState().profile).workout.id, workoutId: workout.id });
    useGame.getState().startChallenge(workout.id);
    const { challenge } = useGame.getState().run!;
    expect(challenge.id).toBe(workout.id);
    const finish = () => {
      useGame.getState().goToStep(challenge.steps.length - 1);
      pedal(challenge.steps.at(-1)!.durationSec + 5);
      return useGame.getState().outcome!.xp;
    };
    expect(finish()).toBe(Math.round(challenge.xpReward * 1.5));
    expect(useGame.getState().profile.bonusClaimedOn).toBe('2026-12-19');
    expect(useGame.getState().ride!.challenges.at(-1)!.xp).toBe(Math.round(challenge.xpReward * 1.5));
    useGame.getState().startChallenge(challenge.id);
    expect(finish()).toBe(challenge.xpReward);
  });
});

describe('ending the ride during a ramp test', () => {
  const ramp = (sec: number) => {
    clear();
    useGame.getState().updateProfile({ ftp: 200 });
    useGame.getState().startChallenge('ramp-test');
    pedal(sec, 250);
  };

  it('finishes the test too: the FTP counts, the ride lists it, and the next workout can start', () => {
    ramp(1200);
    expect(useGame.getState().runSnap!.status).toBe('running');
    useGame.getState().endRide();
    const s = useGame.getState();
    expect(s).toMatchObject({ ride: null, run: null, outcome: { result: { passed: true } } });
    expect(s.profile.ftp).toBe(188); // 75% of the best minute
    expect(s.lastRide!.challenges).toMatchObject([{ id: 'ramp-test', passed: true }]);
    expect(s.lastRide!.challenges[0].xp).toBeGreaterThan(0);
    s.startChallenge(workout.id);
    expect(useGame.getState()).toMatchObject({ error: null, run: { challenge: { id: workout.id } } });
  });

  it('leaves the FTP alone when it was too early to set one', () => {
    ramp(30);
    useGame.getState().endRide();
    expect(useGame.getState()).toMatchObject({ run: null, profile: { ftp: 200 }, outcome: { xp: 0, result: { passed: false } } });
  });

  it("\"I'm done\" on its own still rolls into the cool-down", () => {
    ramp(1200);
    useGame.getState().abortChallenge();
    expect(useGame.getState().runSnap!.status).toBe('cooldown');
    expect(useGame.getState().ride).not.toBeNull();
    clear();
  });
});

describe('A in a free ride', () => {
  const g = useGame.getState;
  const hold = () => g().controllerAction('hold');
  const way = () => (g().pace.on ? 'pacer' : g().freeErg.on ? 'erg' : 'shift');
  /** where nothing asks for A */
  const quiet = () => useGame.setState((s) => ({ ride: { ...s.ride!, routeD: 2000 } }));

  beforeAll(() => {
    clear();
    g().startRide();
    pedal(30, 200);
  });
  beforeEach(() => {
    if (!g().ride) g().startRide();
    g().setPace({ on: false });
    g().setFreeErg({ on: false });
    quiet();
    pedal(12, 200);
  });

  it('pressed, does nothing where nothing asks for it: not even start a workout', () => {
    const { ride } = g();
    A();
    expect(g()).toMatchObject({ run: null, menu: null, picker: null });
    expect(g().ride).toBe(ride);
    expect(way()).toBe('shift');
  });

  it('held, goes from one way to ride to the next, and round again', () => {
    for (const next of ['erg', 'pacer', 'shift', 'erg']) {
      hold();
      expect(way()).toBe(next);
    }
    // the ride screen shows that by itself: nothing pops up over the road
    expect(g().popup?.seen).toBe(true);
  });

  it("brings the pacer along only once you've stayed with them for a moment", () => {
    hold();
    hold();
    expect(way()).toBe('pacer');
    pedal(1, 200);
    expect(g().ride!.pacer).toBeFalsy();
    pedal(2, 200);
    expect(g().ride!.pacer).toBeTruthy();
    // sent on their way in time, they never came: no draft on a climb that's being timed
    hold();
    pedal(2, 200);
    hold();
    hold();
    pedal(1, 200);
    hold();
    pedal(3, 200);
    expect(way()).toBe('shift');
    expect(g().ride!.pacer).toBeFalsy();
  });

  it('chosen by a tap on the screen, they come at once', () => {
    g().setPace({ on: true });
    pedal(1, 200);
    expect(g().ride!.pacer).toBeTruthy();
  });

  it('skips ERG with a trainer that has none', () => {
    const { trainer } = g();
    useGame.setState({ trainer: { ...trainer!, capabilities: { erg: false, simulation: true } } as typeof trainer });
    hold();
    expect(way()).toBe('pacer');
    useGame.setState({ trainer });
  });

  it('closes the menu and the map of the world, and so does Z', () => {
    for (const [open, press] of [['menu', 'select'], ['map', 'select'], ['menu', 'hold'], ['menu', 'easier'], ['map', 'easier']] as const) {
      g().setMenu(open);
      const was = g().pace.watts;
      g().controllerAction(press);
      expect(g().menu, `${press} with the ${open} open`).toBeNull();
      expect(way()).toBe('shift');
      expect(g().pace.watts).toBe(was);
    }
    // the gears go on working behind it
    g().setMenu('menu');
    const { gear } = g();
    g().controllerAction('shiftUp');
    expect(g()).toMatchObject({ menu: 'menu', gear: gear + 1 });
    g().controllerAction('shiftDown');
    g().setMenu(null);
  });

  it("held once you've stopped, ends the ride; a tap still does nothing", () => {
    // it rolls on for a while
    for (let i = 0; i < 300 && !g().ride!.paused; i++) pedal(1, 0);
    expect(g().ride!.paused).toBe(true);
    A();
    expect(g().ride).not.toBeNull();
    hold();
    expect(g().ride).toBeNull();
    expect(g().lastRide).not.toBeNull();
  });

  it('with Y and Z for the pacer, whose watts show where they are', () => {
    g().dismissSummary();
    while (g().celebrations.length) g().dismissCelebration();
    g().setPace({ on: true, watts: 200 });
    g().controllerAction('harder');
    expect(g().pace.watts).toBe(205);
    g().controllerAction('easier');
    g().controllerAction('easier');
    expect(g().pace.watts).toBe(195);
    expect(g().popup).toMatchObject({ big: '195 W', seen: true });
    clear();
  });
});
