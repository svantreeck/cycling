import { useState } from 'react';
import { useGame } from '../../store/gameStore';
import { Icon } from './parts';
import { useRunPosition } from './useRunPosition';

/** The current step's how-to (First Spin, the ramp test's warm-up), bottom centre. Hide closes tips for the ride. */
export function StepTip() {
  const iv = useRunPosition();
  const rideId = useGame((s) => s.ride?.startedAt);
  const [hiddenFor, setHiddenFor] = useState<number | null>(null);
  const tip = iv?.snap.step.tip;
  if (!tip || hiddenFor === rideId) return null;
  return (
    <div className="rv-panel rv-tip" role="status" key={tip}>
      <span className="rv-tip-icon" aria-hidden="true">
        💡
      </span>
      <p>{tip}</p>
      <button className="rv-tip-close" onClick={() => setHiddenFor(rideId ?? null)} aria-label="Hide tips for this ride">
        <Icon name="close" size={14} />
      </button>
    </div>
  );
}
