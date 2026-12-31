import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { has3D } from '../has3d';
import { useLosses } from '../losses';
import { openPortraits } from '../portraits';
import { FlatAvatar, type AvatarProps } from './FlatAvatar';
import { useNear } from './useNear';

/** height over width, as the flat avatar's */
const ASPECT = 220 / 320;
/** pedaling gently in the menus: rpm and km/h */
const IDLE = { cadence: 45, kph: 6 };
/** how far a drag across the whole picture turns the rider (radians) */
const TURN_ACROSS = Math.PI * 1.5;
/** about 30 pictures a second is plenty for that (ms) */
const FRAME_MS = 30;

/**
 * The rider in the menus and popups: a picture of the same 3D model you ride with. It brings three.js with it, so it's
 * loaded after the page and fades in, once it's in view. The flat drawing stands in where there's no 3D.
 */
export function Avatar(props: AvatarProps) {
  return <Rider key={useLosses()} {...props} />;
}
function Rider(props: AvatarProps) {
  const [flat, setFlat] = useState(() => !has3D());
  return flat ? <FlatAvatar {...props} /> : <RiderPortrait {...props} onFail={() => setFlat(true)} />;
}

function RiderPortrait({ look, idleSpin = false, turnable = false, turned = 0, mood = 'neutral', width = 320, onFail }: AvatarProps & { onFail: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const near = useNear(ref);
  const [calm] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const moves = idleSpin && !calm;
  /** who's on it, if they keep still */
  const drawn = useRef('');
  const fail = useRef(onFail);
  /** how far they've been turned (radians), kept while they change clothes */
  const turn = useRef(turned);
  const shown = useRef<{ turn: number; draw(dt: number, cadence: number, kph: number): Promise<void> } | null>(null);
  // looks are often made fresh for each render
  const key = JSON.stringify([look, mood]);
  fail.current = onFail;

  // it takes a while to come, so there's no waiting for the page to be laid out
  useEffect(() => void openPortraits().catch(() => {}), []);
  useEffect(() => {
    if (!near || drawn.current === key) return;
    let raf = 0;
    let stop = () => {};
    let gone = false;
    openPortraits()
      .then(async ({ Portrait }) => {
        if (gone || !ref.current) return;
        const portrait = new Portrait(ref.current, { look, mood, moves });
        shown.current = portrait;
        portrait.turn = turn.current;
        stop = () => portrait.dispose();
        await portrait.draw(0, 0, 0);
        if (gone) return;
        setReady(true);
        if (!moves) {
          // a turn of theirs would have to be drawn again
          if (!turnable) drawn.current = key;
          return;
        }
        let last = performance.now();
        const loop = (now: number) => {
          raf = requestAnimationFrame(loop);
          if (now - last < FRAME_MS) return;
          portrait.draw(Math.min(0.1, (now - last) / 1000), IDLE.cadence, IDLE.kph).catch(() => !gone && fail.current());
          last = now;
        };
        raf = requestAnimationFrame(loop);
      })
      .catch(() => !gone && fail.current());
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      shown.current = null;
      stop();
    };
  }, [near, key, moves, turnable]);

  const turnBy = (angle: number) => {
    turn.current += angle;
    if (!shown.current) return;
    shown.current.turn = turn.current;
    shown.current.draw(0, 0, 0).catch(() => fail.current());
  };
  const turning = turnable && {
    tabIndex: 0,
    onPointerDown: (e: PointerEvent<HTMLCanvasElement>) => e.currentTarget.setPointerCapture(e.pointerId),
    onPointerMove: (e: PointerEvent<HTMLCanvasElement>) => e.currentTarget.hasPointerCapture(e.pointerId) && turnBy((e.movementX / e.currentTarget.clientWidth) * TURN_ACROSS),
    onKeyDown: (e: KeyboardEvent) => {
      const way = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!way) return;
      e.preventDefault();
      turnBy(way * 0.3);
    },
  };

  const px = Math.min(2, window.devicePixelRatio || 1);
  return (
    <canvas
      ref={ref}
      className={`avatar ${ready ? 'ready' : ''} ${turnable ? 'turnable' : ''}`}
      width={Math.round(width * px)}
      height={Math.round(width * ASPECT * px)}
      style={{ width }}
      role="img"
      aria-label={turnable ? 'Your rider. Drag, or use the left and right arrow keys, to turn them' : 'Your rider'}
      {...turning}
    />
  );
}
