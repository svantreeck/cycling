/**
 * A ride, in 3D: the scene over the whole screen with the ride's blocks on it (RideScreen.tsx), and after it how it went, over
 * the scene where it ended. While the world is loading Home is still up in front of it (usePhase.ts).
 *
 * The scene, and three.js with it, is only fetched when it's needed. Without 3D the ride runs over a flat backdrop instead.
 */
import { lazy, Suspense, useState } from 'react';
import { useLook } from '../../store/useLook';
import { useGame } from '../../store/gameStore';
import { has3D } from '../../has3d';
import { ClickHint, useClickSides } from '../ClickHint';
import { Guard } from '../Guard';
import { FlatAvatar } from '../FlatAvatar';
import { OutcomeCard } from '../OutcomeCard';
import { RideSummaryCard } from '../RideSummary';
import { RideScreen } from './RideScreen';
import { useWorldShown } from './useWorldShown';
import { WorldLoading } from './WorldLoading';

const RideScene = lazy(() => import('../../ride3d/RideScene'));

export function RideView({ hidden }: { hidden: boolean }) {
  const ride = useGame((s) => s.ride);
  const held = useGame((s) => s.held);
  const lastRide = useGame((s) => s.lastRide);
  const [able] = useState(has3D);
  const [failed, setFailed] = useState(false);

  return (
    <div className="rideview" hidden={hidden}>
      {able && !failed ? (
        // a scene that breaks, or can't be fetched, mustn't end the ride
        <Guard fallback={<FlatStage />} onError={() => setFailed(true)}>
          <Suspense fallback={<WorldLoading share={0} doing="" done={false} />}>
            <RideScene active={!hidden} onFail={() => setFailed(true)} />
          </Suspense>
        </Guard>
      ) : (
        <FlatStage />
      )}
      {ride ? !hidden && !held && <RideScreen /> : lastRide && <FinishPanel />}
    </div>
  );
}

/** No 3D: the rider before a flat backdrop. */
function FlatStage() {
  useWorldShown(true);
  const look = useLook();
  const cadence = useGame((s) => s.sample?.cadence ?? 0);
  const kph = useGame((s) => s.virtualKph ?? 0);
  return (
    <div className="rv-flat">
      <FlatAvatar look={look} cadence={cadence} speedKph={kph} width={380} />
    </div>
  );
}

function FinishPanel() {
  const dismissSummary = useGame((s) => s.dismissSummary);
  const outcome = useGame((s) => s.outcome);
  const sides = useClickSides();
  return (
    <div className="rv-side rv-finish">
      {outcome && <OutcomeCard embedded />}
      <RideSummaryCard />
      <button className="btn primary big" onClick={dismissSummary}>
        <ClickHint action="select" sides={sides} />
        Done
      </button>
    </div>
  );
}
