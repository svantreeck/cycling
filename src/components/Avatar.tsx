import { useEffect, useRef, useState } from 'react';
import { hasWebGL } from '../webgl';
import { FlatAvatar, type AvatarProps } from './FlatAvatar';

/** height over width, as the flat avatar's */
const ASPECT = 220 / 320;
/** pedalling gently in the menus: rpm and km/h */
const IDLE = { cadence: 45, kph: 6 };
/** about 30 pictures a second is plenty for that (ms) */
const FRAME_MS = 30;

/**
 * The rider in the menus and popups: a picture of the same 3D model you ride with. It brings three.js with it, so it's
 * loaded after the page and fades in. The flat drawing stands in where there's no 3D.
 */
export function Avatar(props: AvatarProps) {
  const [flat, setFlat] = useState(() => !hasWebGL());
  return flat ? <FlatAvatar {...props} /> : <RiderPortrait {...props} onFail={() => setFlat(true)} />;
}

function RiderPortrait({ level, kitColor, idleSpin = false, mood = 'neutral', width = 320, onFail }: AvatarProps & { onFail: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const fail = useRef(onFail);
  fail.current = onFail;

  useEffect(() => {
    let raf = 0;
    let stop = () => {};
    let gone = false;
    import('../ride3d/portrait')
      .then(({ Portrait }) => {
        if (gone || !ref.current) return;
        const portrait = new Portrait(ref.current, { level, kitColor, mood });
        stop = () => portrait.dispose();
        portrait.draw(0, 0, 0);
        setReady(true);
        if (!idleSpin || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        let last = performance.now();
        const loop = (now: number) => {
          raf = requestAnimationFrame(loop);
          if (now - last < FRAME_MS) return;
          portrait.draw(Math.min(0.1, (now - last) / 1000), IDLE.cadence, IDLE.kph);
          last = now;
        };
        raf = requestAnimationFrame(loop);
      })
      .catch(() => !gone && fail.current());
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      stop();
    };
  }, [level, kitColor, mood, idleSpin]);

  const px = Math.min(2, window.devicePixelRatio || 1);
  return (
    <canvas
      ref={ref}
      className={`avatar ${ready ? 'ready' : ''}`}
      width={Math.round(width * px)}
      height={Math.round(width * ASPECT * px)}
      style={{ width }}
      role="img"
      aria-label={`Level ${level} rider`}
    />
  );
}
