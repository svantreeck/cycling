import { useLayoutEffect, useRef, useState } from 'react';
import type { Look } from '../../game/look';
import { WORKSHOP } from '../../ride3d/workshopView';
import { Avatar } from '../Avatar';
import './stage.css';

/** a rider's picture is this wide for its height (Avatar.tsx) */
const ASPECT = 320 / 220;

/** The rider in 3D, as tall as the box that a style sheet gives them. With wings they reach out of it, or they'd be smaller than without. */
export function Rider({ look, turned, turnable = false }: { look: Look; turned: number; turnable?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [tall, setTall] = useState(0);
  useLayoutEffect(() => {
    const measure = () => setTall(box.current!.clientHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const wide = Math.round(tall * ASPECT * (look.wings === 'off' ? 1 : WORKSHOP.wings));
  return (
    <div ref={box} className="rider" data-trail={look.trail !== 'off' || undefined} data-glow={look.glow !== 'off' || undefined} data-wings={look.wings !== 'off' || undefined}>
      {/* one that keeps still is only drawn once, and gone when the size changes */}
      {wide > 0 && <Avatar key={still ? wide : 'moving'} look={look} idleSpin turnable={turnable} turned={turned} width={wide} />}
    </div>
  );
}
