/**
 * A ride, in 3D: the scene over the whole screen with the ride's blocks on it (RideScreen.tsx). While the world is loading
 * Home is still up in front of it (usePhase.ts), and once the ride is over there's how it went (summary/Summary.tsx).
 *
 * It's also there before a ride, `hidden`, so that the world can be built (worldAhead.ts). Without 3D the ride runs over a flat
 * backdrop instead.
 */
import { Suspense, useState } from 'react';
import { saveCrash, whatWent } from '../../crashes';
import { useLook } from '../../store/useLook';
import { useGame } from '../../store/gameStore';
import { has3D } from '../../has3d';
import { RideScene } from '../../pages';
import { levelFor } from '../../ride3d/quality';
import { giveUpAhead } from '../../worldAhead';
import { Guard } from '../Guard';
import { FlatAvatar } from '../FlatAvatar';
import { RideScreen } from './RideScreen';
import { useWorldShown } from './useWorldShown';
import { WorldLoading } from './WorldLoading';

export function RideView({ hidden }: { hidden: boolean }) {
  const ride = useGame((s) => !!s.ride);
  const held = useGame((s) => s.held);
  const [able] = useState(has3D);
  const [failed, setFailed] = useState(false);
  /** The rest of this ride does without. Nothing is built ahead of the next one any more, which tries again. */
  const fail = () => {
    setFailed(true);
    giveUpAhead();
  };
  const broke = (e: unknown) => {
    const { graphics } = useGame.getState().profile.settings;
    saveCrash({ at: Date.now(), why: `It broke: ${whatWent(e)}`, quality: levelFor(graphics), share: 1, away: document.hidden, flat: true });
    fail();
  };

  return (
    <div className="rideview" data-hidden={hidden || undefined}>
      {able && !failed ? (
        // a scene that breaks, or can't be fetched, mustn't end the ride
        <Guard fallback={<FlatStage />} onError={broke}>
          <Suspense fallback={<WorldLoading share={0} doing="" done={false} />}>
            <RideScene active={!hidden} onFail={fail} />
          </Suspense>
        </Guard>
      ) : (
        <FlatStage />
      )}
      {ride && !hidden && !held && <RideScreen />}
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
