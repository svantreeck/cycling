import { useState } from 'react';
import { useGame } from '../../store/gameStore';

/** How to ride the step you're in, below its bars: First Spin has a tip for every step, the ramp test for its warm-up. Hidden, they stay so for the ride. */
export function StepTip() {
  const tip = useGame((s) => s.runSnap?.step.tip);
  const rideId = useGame((s) => s.ride?.startedAt);
  const [hiddenFor, setHiddenFor] = useState<number | null>(null);
  if (!tip || hiddenFor === rideId) return null;
  return (
    <div className="tip black" role="status">
      <p>{tip}</p>
      <button className="link" onClick={() => setHiddenFor(rideId ?? null)} aria-label="Hide the tips for this ride">
        Hide
      </button>
    </div>
  );
}
