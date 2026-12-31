import { wayOut } from './wayOut';

const AT = { rideWaiting: null, conn: 'disconnected', screen: 'home' } as const;
const WORKOUT = { workoutId: 'wk-thr-3x10' };

describe('the way out of the Devices window', () => {
  it('is back to where you came from', () => {
    expect(wayOut(AT, false)).toMatchObject({ big: 'Done', small: 'back to Home' });
    expect(wayOut({ ...AT, screen: 'settings' }, false).small).toBe('back to Settings');
    expect(wayOut({ ...AT, screen: 'ride' }, true)).toMatchObject({ big: 'Back', small: 'to your ride' });
  });

  it("is the ride that's been waiting, once there's a trainer", () => {
    const waiting = { ...AT, rideWaiting: WORKOUT };
    expect(wayOut(waiting, false)).toMatchObject({ big: 'Not now', small: 'Threshold 3×10 needs a trainer', quiet: true });
    expect(wayOut({ ...waiting, conn: 'connecting' }, false)).toMatchObject({ busy: true });
    expect(wayOut({ ...waiting, conn: 'connected' }, false)).toEqual({ big: 'Start', small: 'Threshold 3×10', does: 'start' });
    expect(wayOut({ ...waiting, conn: 'lost' }, false).big).toBe('Not now');
    expect(wayOut({ ...AT, rideWaiting: {}, conn: 'connected' }, false)).toMatchObject({ big: 'Start', small: 'your free ride' });
  });

  it("is no start while there's a ride already, but for a workout within it", () => {
    expect(wayOut({ ...AT, rideWaiting: {}, conn: 'connected' }, true).big).toBe('Back');
    expect(wayOut({ ...AT, rideWaiting: WORKOUT, conn: 'connected' }, true).big).toBe('Start');
  });
});
