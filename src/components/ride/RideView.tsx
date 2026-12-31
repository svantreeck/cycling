/**
 * The Ride tab: every ride is on a route, in 3D.
 *
 * - Before a ride: the start line of the chosen route, with the same Today's ride card as Home.
 * - During a ride: the scene full screen with the HUD over it (the top bar hides; the corner menu leads back).
 * - After a ride: the finish panel over the scene, frozen where the ride ended.
 *
 * The 3D scene (and three.js) loads lazily. Without 3D the ride runs over the flat dusk backdrop instead, and before one it says what would bring it.
 */
import { lazy, Suspense, useState } from 'react';
import { useLook } from '../../store/useLook';
import { useGame } from '../../store/gameStore';
import { has3D } from '../../has3d';
import { ClickHint, useClickSides } from '../ClickHint';
import { Guard } from '../Guard';
import { FlatAvatar } from '../FlatAvatar';
import { TodayCard } from '../TodayCard';
import { OutcomeCard } from '../OutcomeCard';
import { RideSummaryCard } from '../RideSummary';
import { RideScreen } from './RideScreen';
import { useWorldShown } from './useWorldShown';
import { WorldLoading } from './WorldLoading';

const RideScene = lazy(() => import('../../ride3d/RideScene'));

export function RideView({ hidden }: { hidden: boolean }) {
  const ride = useGame((s) => s.ride);
  const lastRide = useGame((s) => s.lastRide);
  const [able] = useState(has3D);
  const [failed, setFailed] = useState(false);

  return (
    <div className={`rideview ${ride ? 'riding' : ''}`} hidden={hidden}>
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
      {ride ? !hidden && <RideScreen /> : lastRide ? <FinishPanel /> : <StartPanel />}
    </div>
  );
}

/** No 3D: the rider on the dusk backdrop, as before routes. */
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

/**
 * Before a ride: the same Today's ride card as Home (today's workout first, then free ride, the route, and other
 * workouts), over the start line of the chosen route.
 */
function StartPanel() {
  return (
    <div className="rv-side rv-startside">
      <div className="kicker rv-startline">Start line</div>
      {!has3D() && <div className="muted small">This browser can't draw the 3D world, as that takes WebGPU: iOS 26 or later on an iPhone or iPad, or an up-to-date Chrome or Edge. The rest works as usual.</div>}
      <TodayCard />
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
