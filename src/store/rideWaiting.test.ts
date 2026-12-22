import { afterEach, describe, expect, it } from 'vitest';
import { WORKOUTS } from '../game/challenges';
import { useGame } from './gameStore';

const g = useGame.getState;

describe('a ride picked before the trainer is connected', () => {
  afterEach(async () => {
    g().setDevicesOpen(false);
    await g().disconnect();
    g().setScreen('home');
  });

  it('starts when the Devices window is done with', async () => {
    g().setDevicesOpen(true, {});
    await g().connectMock();
    expect(g().ride).toBeNull(); // there may be a heart-rate strap or Clicks to connect too
    g().finishDevices();
    expect(g()).toMatchObject({ devicesOpen: false, rideWaiting: null, screen: 'ride', run: null });
    expect(g().ride).not.toBeNull();
  });

  it('starts the workout, if that was the one', async () => {
    const { id } = WORKOUTS[0];
    g().setDevicesOpen(true, { workoutId: id });
    await g().connectMock();
    g().finishDevices();
    expect(g().run?.challenge.id).toBe(id);
  });

  it('is forgotten without a trainer, when dismissed, and when the window is opened for its own sake', async () => {
    g().setDevicesOpen(true, {});
    g().finishDevices();
    expect(g().ride).toBeNull();
    g().setDevicesOpen(true, {});
    await g().connectMock();
    g().setDevicesOpen(false);
    g().setDevicesOpen(true);
    g().finishDevices();
    expect(g()).toMatchObject({ ride: null, screen: 'home', devicesOpen: false });
  });

  it('A on the Click presses the window\'s button, and never starts a ride behind it', async () => {
    const press = (a: 'select' | 'hold') => g().controllerAction(a);
    await g().connectMock();
    for (const a of ['select', 'hold'] as const) {
      g().setDevicesOpen(true);
      press(a);
      expect(g()).toMatchObject({ devicesOpen: false, ride: null, run: null });
    }
    g().setDevicesOpen(true, {});
    press('select');
    expect(g()).toMatchObject({ devicesOpen: false, screen: 'ride', run: null });
    expect(g().ride).not.toBeNull();
  });

  it('in a workout, A closes the window and leaves the workout alone', async () => {
    await g().connectMock();
    g().startChallenge(WORKOUTS[0].id);
    g().openWorkoutMap(1);
    g().setDevicesOpen(true);
    g().controllerAction('hold');
    expect(g().devicesOpen).toBe(false);
    expect(g().workoutMap).toEqual({ pick: 1 });
    expect(g().run!.snapshot().manualPause).toBe(false);
  });

  it('waits while the trainer is still connecting', () => {
    g().setDevicesOpen(true, {});
    useGame.setState({ conn: 'connecting' });
    g().controllerAction('select');
    expect(g()).toMatchObject({ devicesOpen: true, rideWaiting: {} });
    useGame.setState({ conn: 'disconnected' });
  });
});
