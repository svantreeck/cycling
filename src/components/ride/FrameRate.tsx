import { useEffect, useState } from 'react';
import { LEVEL } from '../../crashes';
import { frameLog, type FrameRates } from '../../ride3d/frameRate';
import { useGame } from '../../store/gameStore';

/** The frame rate of the 3D view, when it's turned on in Settings: now, and the average and 1% low of the whole ride; and the graphics it's drawn with. */
export function FrameRate({ ride }: { ride: number }) {
  const on = useGame((s) => s.profile.settings.fps);
  const paused = useGame((s) => !!s.ride?.paused);
  const [rates, setRates] = useState<FrameRates | null>(null);
  useEffect(() => {
    if (!on) return;
    const read = () => setRates(frameLog.rates(ride));
    read();
    const t = setInterval(read, 500);
    return () => clearInterval(t);
  }, [on, ride]);
  if (!on || !rates) return null;
  const { detail, by } = frameLog;
  return (
    <div className="rv-fps" title="Frames drawn a second: now, and the average and the slowest 1% of the whole ride. Then the graphics, and how big the scene is drawn if that's less than full size">
      <span>
        fps <b>{Math.round(rates.now)}</b>
        {paused && ' paused'}
      </span>
      <span>
        avg <b>{rates.average === null ? '–' : Math.round(rates.average)}</b>
      </span>
      <span>
        1% low <b>{rates.low === null ? '–' : Math.round(rates.low)}</b>
      </span>
      {detail && (
        <span>
          {LEVEL[detail.quality]}
          {detail.share < 1 && ` ${Math.round(detail.share * 100)}%`} {by}
        </span>
      )}
    </div>
  );
}
