/**
 * The Ride tab: every ride is on a route, in 3D.
 *
 * - Before a ride: the start line of the chosen route, with the same Today's ride card as Home.
 * - During a ride: the scene full screen with the HUD over it (the top bar hides; the corner menu leads back).
 * - After a ride: the finish panel over the scene, frozen where the ride ended.
 *
 * The 3D scene (and three.js) loads lazily. Without WebGL the ride runs over the flat dusk backdrop instead.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { useGame } from '../../store/gameStore';
import { hasWebGL } from '../../webgl';
import { ClickHint, useClickSides } from '../ClickHint';
import { Guard } from '../Guard';
import { FlatAvatar } from '../FlatAvatar';
import { SimControls } from '../ConnectPanel';
import { TodayCard } from '../TodayCard';
import { OutcomeCard } from '../OutcomeCard';
import { RideSummaryCard } from '../RideSummary';
import { RideHud } from './RideHud';
import { WorldLoading } from './WorldLoading';

const loadScene = () => import('../../ride3d/RideScene');
const RideScene = lazy(loadScene);

/** Fetch the 3D view once the page has nothing better to do, so the Ride tab needn't wait for it. */
export function useSceneSoon() {
  useEffect(() => {
    // if it fails, opening the tab tries again
    const get = () => void (hasWebGL() && loadScene().catch(() => {}));
    // Safari has no idle callback
    if (!window.requestIdleCallback) {
      const t = setTimeout(get, 1500);
      return () => clearTimeout(t);
    }
    const id = requestIdleCallback(get, { timeout: 4000 });
    return () => cancelIdleCallback(id);
  }, []);
}

export function RideView({ hidden }: { hidden: boolean }) {
  const ride = useGame((s) => s.ride);
  const lastRide = useGame((s) => s.lastRide);
  const routeId = useGame((s) => s.routeId);
  const [webgl] = useState(hasWebGL);
  const [failed, setFailed] = useState(false);
  const shown = ride?.routeId ?? (lastRide?.route?.id && !ride ? lastRide.route.id : routeId);

  return (
    <div className={`rideview ${ride ? 'riding' : ''}`} hidden={hidden}>
      {webgl && !failed ? (
        // a scene that breaks, or can't be fetched, mustn't end the ride
        <Guard fallback={<FlatStage />} onError={() => setFailed(true)}>
          <Suspense fallback={<WorldLoading routeId={shown} share={0} doing="" done={false} />}>
            <RideScene routeId={shown} active={!hidden} onFail={() => setFailed(true)} />
          </Suspense>
        </Guard>
      ) : (
        <FlatStage />
      )}
      {ride ? <RideHud /> : lastRide ? <FinishPanel /> : <StartPanel />}
    </div>
  );
}

/** No WebGL: the rider on the dusk backdrop, as before routes. */
function FlatStage() {
  const profile = useGame((s) => s.profile);
  const cadence = useGame((s) => s.sample?.cadence ?? 0);
  const kph = useGame((s) => s.virtualKph ?? 0);
  return (
    <div className="rv-flat">
      <FlatAvatar level={profile.levels.level} kitColor={profile.cosmetics.kitColor} cadence={cadence} speedKph={kph} width={380} />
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
      <TodayCard />
      <SimControls />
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
