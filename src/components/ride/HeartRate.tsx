import { useEffect, useRef } from 'react';
import { useGame } from '../../store/gameStore';

/** Your heart rate, with a heart that beats along; nothing without a monitor. */
export function HeartRate() {
  const hrm = useGame((s) => s.hrm);
  const bpm = useGame((s) => s.heartRate);
  const heart = useRef<SVGSVGElement>(null);
  // the animation is one beat a second: speeding it up, rather than setting a new length, keeps it from jumping
  useEffect(() => {
    const beat = heart.current?.getAnimations?.()[0];
    if (beat && bpm) beat.playbackRate = bpm / 60;
  }, [hrm, bpm]);
  if (!hrm) return null;
  return (
    <div className="rv-heart" role="img" aria-label={bpm ? `Heart rate ${bpm} beats per minute` : 'Waiting for your heart rate'}>
      <svg ref={heart} className={bpm ? 'beating' : undefined} viewBox="0 0 24 22" aria-hidden="true">
        <path d="M12 21C5 15.5 1 11.5 1 6.9 1 3.6 3.5 1 6.7 1 8.9 1 10.9 2.2 12 4.1 13.1 2.2 15.1 1 17.3 1 20.5 1 23 3.6 23 6.9 23 11.5 19 15.5 12 21Z" />
      </svg>
      {bpm ?? '–'}
    </div>
  );
}
