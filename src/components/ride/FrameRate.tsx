import { useEffect, useState } from 'react';
import { frameLog, type FrameRates } from '../../ride3d/frameRate';
import { useGame } from '../../store/gameStore';

/** The frame rate of the 3D view, when it's turned on in Settings: now, and the average and 1% low of the whole ride. */
export function FrameRate({ ride }: { ride: number }) {
  const on = useGame((s) => s.profile.settings.fps);
  const [rates, setRates] = useState<FrameRates | null>(null);
  useEffect(() => {
    if (!on) return;
    const read = () => setRates(frameLog.rates(ride));
    read();
    const t = setInterval(read, 500);
    return () => clearInterval(t);
  }, [on, ride]);
  if (!on || !rates) return null;
  return (
    <div className="rv-fps" title="Frames drawn a second: now, and the average and the slowest 1% of the whole ride">
      <span>
        fps <b>{Math.round(rates.now)}</b>
      </span>
      <span>
        avg <b>{Math.round(rates.average)}</b>
      </span>
      <span>
        1% low <b>{Math.round(rates.low)}</b>
      </span>
    </div>
  );
}
