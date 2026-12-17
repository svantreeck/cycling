import { isWebBluetoothAvailable } from '../ble/ftms';
import { useGame } from '../store/gameStore';

/**
 * "Ready to ride": one line on Today's ride showing the devices a ride uses. Connected devices show as a tick; a
 * remembered one that isn't connected yet gets a one-tap Reconnect (Bluefy and Safari need a tap per device). The
 * full device cards are a tap away in the Devices window.
 */
export function ReadyStrip() {
  const s = useGame();
  const { conn, trainer, remembered, autoStatus, controller, controllerConn, hrm, hrmConn, heartRate, setDevicesOpen } = s;
  const bt = isWebBluetoothAvailable();
  const lastTrainer = remembered.trainer;
  const lastClick = remembered.shifters.at(-1);
  const lastHr = remembered.heartRate;
  const trainerOk = conn === 'connected' && !!trainer;
  const clickOk = !!controller && controllerConn === 'connected';
  const hrOk = !!hrm && hrmConn === 'connected';
  const status = autoStatus.trainer ?? autoStatus.shifters ?? autoStatus.heartRate;

  return (
    <div className={`ready ${trainerOk ? 'ok' : ''}`}>
      <div className="ready-items">
        {trainerOk ? (
          <span className="ready-dev ok">✓ {trainer!.name}</span>
        ) : conn === 'lost' ? (
          <button className="btn primary small" onClick={() => void s.reconnect()}>
            Reconnect {trainer?.name ?? 'trainer'}
          </button>
        ) : bt ? (
          <button className="btn primary small" disabled={conn === 'connecting'} onClick={() => void s.connectBluetooth(lastTrainer?.name)}>
            {conn === 'connecting' ? 'Connecting…' : lastTrainer ? `Reconnect ${lastTrainer.name}` : 'Connect your trainer'}
          </button>
        ) : (
          <span className="ready-dev warn">No Bluetooth here: open the app in Bluefy (iPad) or Chrome</span>
        )}

        {clickOk ? (
          <span className="ready-dev ok">✓ {controller!.name}</span>
        ) : (
          lastClick &&
          bt && (
            <button className="btn small" disabled={controllerConn === 'connecting'} onClick={() => void s.connectZwiftClick(lastClick.name)}>
              {controllerConn === 'connecting' ? 'Connecting…' : `Reconnect ${lastClick.name}`}
            </button>
          )
        )}

        {hrOk ? (
          <span className="ready-dev ok">♥ {heartRate ?? '–'} bpm</span>
        ) : (
          lastHr &&
          bt && (
            <button className="btn small" disabled={hrmConn === 'connecting'} onClick={() => void s.connectHeartRate(lastHr.name)}>
              {hrmConn === 'connecting' ? 'Connecting…' : `Reconnect ${lastHr.name}`}
            </button>
          )
        )}

        <button className="link small ready-more" onClick={() => setDevicesOpen(true)}>
          Devices…
        </button>
      </div>
      {status && <div className="muted small">{status}</div>}
    </div>
  );
}
