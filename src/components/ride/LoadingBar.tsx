import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { compilerOff } from '../../compiler';
import './loading.css';
import { useLoading } from './loading';

/**
 * Is Safari's JavaScript compiler off? Every browser on an iPhone or iPad is Safari underneath, and says so. It's asked
 * rather than told by how long loading takes, which can have other reasons.
 */
function useHeldUp(building: boolean) {
  const [heldUp, setHeldUp] = useState(false);
  useEffect(() => {
    if (!building || !navigator.vendor.startsWith('Apple')) return;
    let gone = false;
    void compilerOff().then((off) => !gone && setHeldUp(off));
    return () => {
      gone = true;
      setHeldUp(false);
    };
  }, [building]);
  return heldUp;
}

/** where Safari's extensions are turned off: turning a blocker off for one site isn't always enough */
const EXTENSIONS = navigator.maxTouchPoints > 1 ? 'Settings → Apps → Safari → Extensions' : 'Safari → Settings → Extensions';

/** it takes the fill this long to get where it's to be (ms) */
const SLIDE_MS = 450;

/**
 * Slides the fill to so many percent from wherever it is by now, and what's written on it the other way: browsers keep that up
 * even while the page is busy. With a CSS transition Safari then goes by where the fill was when the page last had time, and
 * you'd see it jump back.
 */
function useSlide(pct: number) {
  const fill = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const slide = useRef<{ from: number; to: number; on?: Animation }>({ from: pct, to: pct });
  const [calm] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useLayoutEffect(() => {
    const { from, to, on } = slide.current;
    if (calm || to === pct) return;
    const ms = on?.startTime == null ? 0 : performance.now() - Number(on.startTime);
    const now = from + (to - from) * Math.min(1, ms / SLIDE_MS);
    const start = (el: HTMLElement, way: number) => el.animate([now, pct].map((x) => ({ transform: `translateX(${way * (100 - x)}%)` })), SLIDE_MS);
    slide.current = { from: now, to: pct, on: start(fill.current!, -1) };
    start(words.current!, 1);
  }, [pct]);
  return { fill, words };
}

/** The world being loaded, as a block that fills with yellow. */
export function LoadingBar({ what }: { what: string }) {
  const { share, doing } = useLoading();
  const pct = Math.round(share * 100);
  const { fill, words: onIt } = useSlide(pct);
  const words = (
    <>
      <b>Loading</b>
      <span>{doing || 'Getting started'}</span>
      <small>Starts by itself</small>
    </>
  );
  return (
    <div className="loading" role="progressbar" aria-label={`Loading ${what}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <div className="loading-words">{words}</div>
      <div ref={fill} className="loading-fill yellow" aria-hidden="true" style={{ transform: `translateX(${pct - 100}%)` }}>
        <div ref={onIt} className="loading-words" style={{ transform: `translateX(${100 - pct}%)` }}>
          {words}
        </div>
      </div>
    </div>
  );
}

/** What there is to say about it, if anything: why it's loading again, or why it takes so long. */
export function LoadingNote() {
  const { doing, done, note } = useLoading();
  // before that it's still being downloaded
  const heldUp = useHeldUp(!!doing && !done);
  if (!note && !heldUp) return null;
  return (
    <div className="loading-note white" role="status">
      {note && <p>{note}</p>}
      {heldUp && <p>Safari is running about ten times slower than it can. Turn off ad blockers in {EXTENSIONS}, then restart Safari. Lockdown Mode slows it too.</p>}
    </div>
  );
}
