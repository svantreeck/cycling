import { devicesOf } from './useDevices';

type Seen = Parameters<typeof devicesOf>[0];
const NONE: Seen = { trainer: null, conn: 'disconnected', remembered: { shifters: [] }, controller: null, controllerConn: 'disconnected', hrm: null, hrmConn: 'disconnected', heartRate: null };
const KNOWN: Seen = { ...NONE, remembered: { trainer: { id: 't', name: 'KICKR CORE' }, shifters: [{ id: 's', name: 'Zwift Click' }], heartRate: { id: 'h', name: 'TICKR' } } };

describe('the devices at the top', () => {
  it('are only a trainer to begin with', () => {
    expect(devicesOf(NONE, true)).toEqual([{ kind: 'trainer', name: 'No trainer', is: 'off', does: 'open', say: 'No trainer, not connected' }]);
  });

  it('are the ones from last time, which a tap connects', () => {
    const list = devicesOf(KNOWN, true);
    expect(list.map((d) => d.name)).toEqual(['KICKR CORE', 'Click', 'Heart rate']);
    expect(list.every((d) => d.does === 'connect')).toBe(true);
    expect(list[0].say).toBe('Connect KICKR CORE');
    // the window says what to do without Bluetooth
    expect(devicesOf(KNOWN, false).every((d) => d.does === 'open')).toBe(true);
  });

  it('say how they are, and a heart rate itself', () => {
    const trainer = { name: 'KICKR CORE' } as Seen['trainer'];
    const list = devicesOf({ ...KNOWN, trainer, conn: 'connected', hrm: {} as Seen['hrm'], hrmConn: 'connected', heartRate: 62 }, true);
    expect(list.map((d) => [d.name, d.is, d.does])).toEqual([
      ['KICKR CORE', 'on', 'open'],
      ['Click', 'off', 'connect'],
      ['62 bpm', 'on', 'open'],
    ]);
    expect(devicesOf({ ...KNOWN, trainer, conn: 'lost' }, true)[0]).toMatchObject({ is: 'lost', does: 'connect' });
    expect(devicesOf({ ...KNOWN, conn: 'connecting' }, true)[0]).toMatchObject({ is: 'busy', does: 'open' });
  });
});
