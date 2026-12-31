import { useGame } from '../../store/gameStore';
import { convertSpeed, speedLabel } from '../../units';
import { Disc, useLetter } from '../../look/Disc';

/** Lower left, as big as it can be: your watts. */
export function Watts() {
  const watts = useGame((s) => s.sample?.power ?? 0);
  return (
    <div className="watts">
      <b data-long={watts > 999 || undefined}>{watts}</b> W
    </div>
  );
}

/** Lower right in a free ride: heart, legs and speed. */
export function Numbers() {
  const bpm = useGame((s) => (s.hrm ? (s.heartRate ?? '–') : null));
  const rpm = useGame((s) => (!s.sample || s.sample.noCadence ? '–' : Math.round(s.sample.cadence)));
  const speed = useGame((s) => convertSpeed(s.virtualKph ?? 0, s.profile.settings.speedUnit).toFixed(1));
  const unit = useGame((s) => speedLabel(s.profile.settings.speedUnit));
  return (
    <div className="numbers">
      {bpm != null && <Reading value={bpm} unit="bpm" />}
      <Reading value={rpm} unit="rpm" />
      <Reading value={speed} unit={unit} />
    </div>
  );
}

const Reading = ({ value, unit }: { value: string | number; unit: string }) => (
  <span>
    <b>{value}</b> <small>{unit}</small>
  </span>
);

/** Where your watts would be, if there were any: the trainer has gone, or there never was one. */
export function NoTrainer() {
  const conn = useGame((s) => s.conn);
  const reconnect = useGame((s) => s.reconnect);
  const setDevicesOpen = useGame((s) => s.setDevicesOpen);
  const again = conn === 'connecting';
  return (
    <button className="no-trainer yellow" role="alert" disabled={again} onClick={() => (conn === 'lost' ? void reconnect() : setDevicesOpen(true))}>
      <b>{conn === 'disconnected' ? 'No trainer' : 'Trainer lost'}</b>
      {again ? 'Connecting again…' : conn === 'lost' ? 'Tap to connect it again' : 'Tap to connect one'}
    </button>
  );
}

/** You've stopped in a free ride: it waits for you, or ends here. */
export function Stopped() {
  const begun = useGame((s) => s.ride!.elapsedSec > 0);
  const endRide = useGame((s) => s.endRide);
  const letter = useLetter('select');
  return (
    <div className="paused yellow" role="status">
      <b>{begun ? 'Paused' : 'Ready'}</b>
      <p>{begun ? 'Start pedaling to carry on' : 'It begins as you start pedaling'}</p>
      <button className="paused-how" onClick={endRide}>
        <Disc action="select" />
        {letter ? 'Hold to end the ride' : 'End the ride'}
      </button>
    </div>
  );
}
