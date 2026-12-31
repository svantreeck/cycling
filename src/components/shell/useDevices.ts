/** The devices a ride uses, the way the top of every page has them: what each is called, how it is, and what a tap on it does. */
import { useShallow } from 'zustand/react/shallow';
import { isWebBluetoothAvailable } from '../../ble/ftms';
import { useGame, type GameState } from '../../store/gameStore';

export interface Device {
  kind: 'trainer' | 'shifters' | 'heart';
  name: string;
  is: 'on' | 'busy' | 'lost' | 'off';
  /** for who can't see how it is */
  say: string;
  /** connects one that's known from last time; for anything else there's the Devices window */
  does: 'connect' | 'open';
}

export const IS: Record<GameState['conn'] | 'reconnecting', Device['is']> = { connected: 'on', connecting: 'busy', reconnecting: 'busy', lost: 'lost', disconnected: 'off' };
const HOW: Record<Device['is'], string> = { on: 'connected', busy: 'connecting', lost: 'connection lost', off: 'not connected' };

type Seen = Pick<GameState, 'trainer' | 'conn' | 'remembered' | 'controller' | 'controllerConn' | 'hrm' | 'hrmConn' | 'heartRate'>;

export function devicesOf({ trainer, conn, remembered, controller, controllerConn, hrm, hrmConn, heartRate }: Seen, bluetooth: boolean): Device[] {
  const make = (kind: Device['kind'], name: string, conn: keyof typeof IS, known: boolean): Device => {
    const is = IS[conn];
    const does = known && bluetooth && (is === 'off' || is === 'lost') ? 'connect' : 'open';
    return { kind, name, is, does, say: does === 'connect' ? `Connect ${name}` : `${name}, ${HOW[is]}` };
  };
  const [bike, click, strap] = [trainer ?? remembered.trainer, remembered.shifters.at(-1), remembered.heartRate];
  const list = [make('trainer', bike?.name ?? 'No trainer', conn, !!bike)];
  // what a ride can do without is only there once you've had it
  if (controller || click) list.push(make('shifters', 'Click', controllerConn, !!click));
  if (hrm || strap) list.push(make('heart', hrmConn === 'connected' && heartRate ? `${heartRate} bpm` : 'Heart rate', hrmConn, !!strap));
  return list;
}

/** A tap on one. The browser wants it to be a tap, as it opens a window of its own. */
export function tapDevice({ kind, does }: Pick<Device, 'kind' | 'does'>) {
  const { setDevicesOpen, remembered, trainer, reconnect, connectBluetooth, connectZwiftClick, connectHeartRate } = useGame.getState();
  if (does === 'open') return setDevicesOpen(true);
  if (kind === 'trainer') return void (trainer ? reconnect() : connectBluetooth(remembered.trainer?.name));
  if (kind === 'shifters') return void connectZwiftClick(remembered.shifters.at(-1)?.name);
  void connectHeartRate(remembered.heartRate?.name);
}

export const useDevices = () =>
  devicesOf(
    useGame(useShallow(({ trainer, conn, remembered, controller, controllerConn, hrm, hrmConn, heartRate }): Seen => ({ trainer, conn, remembered, controller, controllerConn, hrm, hrmConn, heartRate }))),
    isWebBluetoothAvailable(),
  );
