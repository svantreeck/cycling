import { useGame } from '../../store/gameStore';
import './coach.css';

/** The answers to the coach's news that your FTP has gone up. It only ever changes on a tap: it may not have been you riding. */
export function RaiseFtp({ to }: { to: number }) {
  const { raiseFtp, dismissFtpNudge } = useGame.getState();
  return (
    <div className="raise-ftp">
      <button className="press yellow" onClick={() => raiseFtp(to)}>
        Raise it to {to} W
      </button>
      <button className="press" onClick={dismissFtpNudge}>
        Not now
      </button>
    </div>
  );
}
