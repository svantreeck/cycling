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
});
