import { useEffect, useRef, useState } from 'react';
import type { Look, Slot } from '../game/look';
import { has3D } from '../has3d';
import { useLosses } from '../losses';
import { openPortraits } from '../portraits';
import { useNear } from './useNear';

/** on screen (CSS pixels) */
const [W, H] = [144, 100];

type Draw = (canvas: HTMLCanvasElement, look: Look, slot: Slot) => Promise<void>;
const waiting: { run: (draw: Draw) => Promise<void> }[] = [];
let busy = false;

/** Pictures are drawn one a frame, so a row of them never holds up the page. */
async function work() {
  if (busy) return;
  busy = true;
  try {
    const { drawPart } = await openPortraits();
    while (waiting.length) {
      await waiting.shift()!.run(drawPart);
    }
  } catch {
    // no pictures without 3D: the names are still there
    waiting.length = 0;
  }
  busy = false;
}

interface Part {
  look: Look;
  slot: Slot;
  swatch?: string;
}
/** A close-up of one part, as it would look on the rider's own bike or kit. Without 3D, its colors (CSS) if it has any. */
export function PartPicture(part: Part) {
  return <CloseUp key={useLosses()} {...part} />;
}
function CloseUp({ look, slot, swatch }: Part) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const near = useNear(ref);
  const drawn = useRef('');
  // looks are made fresh for each render
  const key = JSON.stringify([look, slot]);
  useEffect(() => {
    if (!near || drawn.current === key) return;
    const job = {
      run: async (draw: Draw) => {
        if (!ref.current) return;
        await draw(ref.current, look, slot);
        drawn.current = key;
        setReady(true);
      },
    };
    waiting.push(job);
    void work();
    return () => {
      const i = waiting.indexOf(job);
      if (i >= 0) waiting.splice(i, 1);
    };
  }, [near, key]);
  if (!has3D()) return swatch ? <span className="part-picture drawn" style={{ background: swatch }} /> : <span className="part-gap" />;
  const px = Math.min(2, window.devicePixelRatio || 1);
  return <canvas ref={ref} className={`part-picture ${ready ? 'drawn' : ''}`} width={W * px} height={H * px} aria-hidden="true" />;
}
