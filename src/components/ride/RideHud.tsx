/**
 * Everything drawn over the 3D scene during a ride: the power readout in the center, the quest log, the character
 * sheet with the road ahead, the minimap, the control rail and the corner menu.
 */
import { useEffect } from 'react';
import { aroundHere, routeOf } from '../../game/world/trip';
import { useLook } from '../../store/useLook';
import { useGame } from '../../store/gameStore';
import { OutcomeCard } from '../OutcomeCard';
import { nextCamera } from './camera';
import { CharacterSheet } from './CharacterSheet';
import { CornerMenu } from './CornerMenu';
import { FrameRate } from './FrameRate';
import { MiniMap } from './parts';
import { PowerCenter } from './PowerCenter';
import { QuestLog } from './QuestLog';
import { QuestToasts } from './QuestToasts';
import { Rail } from './Rail';
import { StepTip } from './StepTip';
import { useRunPosition } from './useRunPosition';
import { WorkoutMap } from './WorkoutMap';

export function RideHud() {
  const ride = useGame((s) => s.ride)!;
  const route = routeOf(ride);
  const iv = useRunPosition();
  const outcome = useGame((s) => s.outcome);
  const workoutMap = useGame((s) => s.workoutMap);
  const conn = useGame((s) => s.conn);
  const reconnect = useGame((s) => s.reconnect);
  const { kit } = useLook();
  useRideKeys();

  return (
    <div className="rv-hud">
      {iv && (
        <div className="rv-progress" aria-hidden="true">
          <div style={{ width: `${iv.cursorPct}%` }} />
        </div>
      )}
      <div className="rv-top">
        <QuestLog route={aroundHere(route, ride.routeD)} />
        <PowerCenter />
      </div>
      <CharacterSheet route={route} />
      <div className="rv-panel rv-map">
        <MiniMap route={route} d={ride.routeD} kitColor={kit} />
      </div>
      <Rail />
      <CornerMenu />
      <FrameRate ride={ride.startedAt} />
      <QuestToasts />
      <StepTip />
      {(conn === 'lost' || conn === 'disconnected') && (
        <div className="rv-banner" role="alert">
          {conn === 'lost' ? 'Trainer connection lost.' : 'No trainer connected.'}
          {conn === 'lost' && (
            <button className="btn primary" onClick={() => void reconnect()}>
              Reconnect
            </button>
          )}
        </div>
      )}
      {outcome && (
        <div className="rv-overlay">
          <OutcomeCard />
        </div>
      )}
      {workoutMap && iv?.workout && <WorkoutMap />}
    </div>
  );
}

/** Keyboard extras for the ride view: C changes camera, Escape closes the workout map. */
function useRideKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'c') nextCamera();
      else if (e.key === 'Escape') useGame.getState().closeWorkoutMap();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
