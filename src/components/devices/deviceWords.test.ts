import type { PodInfo } from '../../ble/zwiftClick';
import type { GameState } from '../../store/gameStore';
import { tellClick, tellHeart, tellPod, tellTrainer } from './deviceWords';

type Seen = Pick<GameState, 'trainer' | 'conn' | 'controller' | 'controllerConn' | 'hrm' | 'hrmConn' | 'heartRate' | 'remembered' | 'autoStatus'>;
const NONE: Seen = { trainer: null, conn: 'disconnected', controller: null, controllerConn: 'disconnected', hrm: null, hrmConn: 'disconnected', heartRate: null, remembered: { shifters: [] }, autoStatus: {} };
const KNOWN: Seen = { ...NONE, remembered: { trainer: { id: 't', name: 'KICKR CORE' }, shifters: [{ id: 's', name: 'Zwift Click' }], heartRate: { id: 'h', name: 'TICKR' } } };
const trainer = (kind: 'ftms' | 'cps' | 'mock', erg = kind !== 'cps') => ({ name: 'KICKR CORE', kind, capabilities: { erg, simulation: erg } }) as GameState['trainer'];

describe("what's said of the trainer", () => {
  it('is what to do before there is one, and how to get at one from last time', () => {
    expect(tellTrainer(NONE, false)).toMatchObject({ name: 'Trainer', is: 'off', side: '' });
    expect(tellTrainer(NONE, false).say).toContain('First close Zwift');
    expect(tellTrainer(KNOWN, false)).toMatchObject({ name: 'KICKR CORE', say: 'Not connected. Switch it on and tap Connect.' });
    // while it's being looked for by itself
    expect(tellTrainer({ ...KNOWN, autoStatus: { trainer: 'Looking for KICKR CORE… switch it on or start pedaling.' } }, false).say).toMatch(/^Looking for/);
  });

  it('is what this one can do', () => {
    const on = (t: GameState['trainer']) => tellTrainer({ ...KNOWN, trainer: t, conn: 'connected' }, false);
    expect(on(trainer('ftms'))).toMatchObject({ is: 'on', side: 'Connected', say: 'It holds your watts in workouts, and gives you the hills when you shift.' });
    expect(on(trainer('ftms', false)).say).toContain('Close any other app that uses it');
    expect(on(trainer('cps')).say).toContain('It only tells your power');
  });

  it('is that the ride waits, if it dropped out of one', () => {
    const lost = { ...KNOWN, trainer: trainer('ftms'), conn: 'lost' as const };
    expect(tellTrainer(lost, true)).toMatchObject({ is: 'lost', side: 'Connection lost', say: 'Your ride is waiting for it.' });
    expect(tellTrainer(lost, false).say).toContain('connect it again');
  });
});

describe("what's said of the heart rate", () => {
  it('is the number itself once there is one', () => {
    const hrm = { name: 'TICKR' } as GameState['hrm'];
    expect(tellHeart(NONE)).toMatchObject({ name: 'Heart rate', is: 'off' });
    expect(tellHeart({ ...KNOWN, hrm, hrmConn: 'connected' }).say).toBe('Waiting for a reading…');
    expect(tellHeart({ ...KNOWN, hrm, hrmConn: 'connected', heartRate: 62 })).toMatchObject({ name: 'TICKR', say: '62 bpm right now.' });
    expect(tellHeart({ ...KNOWN, hrm, hrmConn: 'reconnecting' })).toMatchObject({ is: 'busy', say: 'It was out of reach for a moment.' });
  });
});

describe("what's said of a Click", () => {
  const pod = (side: PodInfo['side'], more: Partial<PodInfo> = {}): PodInfo => ({ id: side, name: 'Zwift Click', side, state: 'connected', lock: 'unknown', battery: null, lastButtonAt: null, ...more });
  const on = (...pods: PodInfo[]) => tellClick({ ...KNOWN, controllerConn: 'connected' }, pods).say;

  it('is to add the right side if only the left one is there', () => {
    expect(on(pod('left'))).toContain('Add the right one');
    expect(on(pod('left', { lock: 'locked' }))).toContain('stops after about a minute');
  });
  it('is that the right side does it all, and why the left one stops', () => {
    expect(on(pod('right'))).toMatch(/^The right side does everything/);
    expect(on(pod('right'))).not.toContain('locked');
    expect(on(pod('right'), pod('left', { lock: 'locked' }))).toContain('unlocks it for about a day');
  });
  it('is how each side is', () => {
    expect(tellPod(pod('right', { battery: 84 }))).toEqual({ name: 'Right side', is: 'on', say: 'connected, battery 84%' });
    expect(tellPod(pod('left', { state: 'reconnecting', lock: 'locked' }))).toEqual({ name: 'Left side', is: 'busy', say: 'connecting, locked by Zwift' });
    expect(tellPod(pod('unknown'))).toMatchObject({ name: 'Zwift Click', say: 'connected, press a button on it to see which side it is' });
  });
});
