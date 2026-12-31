import { isWebBluetoothAvailable } from '../../ble/ftms';
import { useGame } from '../../store/gameStore';
import { tapDevice } from '../shell/useDevices';
import { goFor, type Go, type Wanted } from './offers';

/**
 * The big button for a ride: what it says now, what a press does, and whether A on the Click may press it: connecting takes a
 * tap, as the browser asks which one. Once it's been `pressed` it goes on saying the same until it's gone.
 */
export function useGo(wanted: Wanted, pressed = false) {
  const conn = useGame((s) => s.conn);
  const name = useGame((s) => s.trainer?.name ?? s.remembered.trainer?.name);
  const looking = useGame((s) => s.autoStatus.trainer);
  const ride = useGame((s) => (s.ride && !pressed ? (s.run ? 'workout' : 'free') : null));
  const { startRide, startChallenge, setDevicesOpen, setScreen } = useGame.getState();
  const { workout } = wanted;
  const go = goFor(wanted, { conn, name, looking, bluetooth: isWebBluetoothAvailable() }, ride);
  const act: Record<Go['does'], () => void> = {
    start: () => (workout ? startChallenge(workout.id) : startRide()),
    connect: () => tapDevice({ kind: 'trainer', does: 'connect' }),
    devices: () => setDevicesOpen(true, workout ? { workoutId: workout.id } : {}),
    back: () => setScreen('ride'),
  };
  return { go, press: act[go.does], byClick: go.does === 'start' };
}
