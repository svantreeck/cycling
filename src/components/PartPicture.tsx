import { useEffect, useRef, useState } from 'react';
import type { Look, Slot } from '../game/look';
import { hasWebGL } from '../webgl';

/** on screen (CSS pixels) */
const [W, H] = [112, 78];

type Draw = (canvas: HTMLCanvasElement, look: Look, slot: Slot) => void;
const waiting: { run: (draw: Draw) => void }[] = [];
let busy = false;

/** Pictures are drawn one a frame, so a row of them never holds up the page. */
async function work() {
  if (busy) return;
  busy = true;
  try {
    const { drawPart } = await import('../ride3d/portrait');
    while (waiting.length) {
      await new Promise(requestAnimationFrame);
      waiting.shift()?.run(drawPart);
    }
  } catch {
    // no pictures without 3D: the names are still there
    waiting.length = 0;
  }
  busy = false;
}

/** A close-up of one part, as it would look on the rider's own bike or kit. Without 3D, its colors (CSS) if it has any. */
export function PartPicture({ look, slot, swatch }: { look: Look; slot: Slot; swatch?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  // looks are made fresh for each render
  const key = JSON.stringify(look);
  useEffect(() => {
    if (!hasWebGL()) return;
    const job = {
      run: (draw: Draw) => {
        if (!ref.current) return;
        draw(ref.current, look, slot);
        setReady(true);
      },
    };
    waiting.push(job);
    void work();
    return () => {
      const i = waiting.indexOf(job);
      if (i >= 0) waiting.splice(i, 1);
    };
  }, [key, slot]);
  if (!hasWebGL()) return swatch ? <span className="part-picture drawn" style={{ background: swatch }} /> : <span className="part-gap" />;
  const px = Math.min(2, window.devicePixelRatio || 1);
  return <canvas ref={ref} className={`part-picture ${ready ? 'drawn' : ''}`} width={W * px} height={H * px} aria-hidden="true" />;
}
