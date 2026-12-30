import { useEffect, useState } from 'react';
import { frameLog, type FrameRates, type Work } from '../../ride3d/frameRate';
import { levelName } from '../../ride3d/quality';
import { useGame } from '../../store/gameStore';

/** The frame rate of the 3D view, when it's turned on in Settings: now, and the average and 1% low of the whole ride; and the graphics it's drawn with. */
export function FrameRate({ ride }: { ride: number }) {
  const on = useGame((s) => s.profile.settings.fps);
  const paused = useGame((s) => !!s.ride?.paused);
  const [rates, setRates] = useState<FrameRates | null>(null);
  const [work, setWork] = useState<Work | null>(null);
  useEffect(() => {
    if (!on) return;
    const read = () => {
      setRates(frameLog.rates(ride));
      setWork(frameLog.work(ride));
    };
    read();
    const t = setInterval(read, 500);
    return () => clearInterval(t);
  }, [on, ride]);
  if (!on || !rates) return null;
  const { detail, by, mb } = frameLog;
  return (
    <div className="rv-fps" title="Frames drawn a second: now, and the average and the slowest 1% of the whole ride. Then what a frame takes the app and the graphics card, and the graphics memory in use. Then the graphics, and how big the scene is drawn if that's less than full size">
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
      {work?.js != null && (
        <span>
          app <b>{work.js.toFixed(0)}</b> ms
        </span>
      )}
      {work?.gpu != null && (
        <span>
          gpu <b>{work.gpu.toFixed(0)}</b> ms
        </span>
      )}
      {work?.js != null && mb && <span>{mb} MB</span>}
      {detail && (
        <span>
          {levelName(detail)}
          {detail.share < 1 && ` ${Math.round(detail.share * 100)}%`} {by}
        </span>
      )}
    </div>
  );
}
