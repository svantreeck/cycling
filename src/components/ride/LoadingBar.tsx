import { useEffect, useState } from 'react';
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

/**
 * The world being loaded, as a block that fills with yellow. The fill only ever slides, and what's written on it slides the
 * other way: browsers keep that up even while the page is busy.
 */
export function LoadingBar({ what }: { what: string }) {
  const { share, doing } = useLoading();
  const pct = Math.round(share * 100);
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
      <div className="loading-fill yellow" aria-hidden="true" style={{ transform: `translateX(${pct - 100}%)` }}>
        <div className="loading-words" style={{ transform: `translateX(${100 - pct}%)` }}>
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
