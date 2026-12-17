/**
 * The Ride tab: every ride is on a route, in 3D.
 *
 * - Before a ride: the start line, with the route picker, devices and Start buttons.
 * - During a ride: the scene full screen with the HUD over it (the top bar hides; the corner menu leads back).
 * - After a ride: the finish panel over the scene, frozen where the ride ended.
 *
 * The 3D scene (and three.js) loads lazily. Without WebGL the ride runs over the flat dusk backdrop instead.
 */
import { lazy, Suspense, useMemo, useState } from 'react';
import { challengeById } from '../../game/challenges';
import { suggestToday } from '../../game/coach';
import { climbStats, getRoute, ROUTE_IDS } from '../../game/routes';
import { useGame } from '../../store/gameStore';
import { Avatar } from '../Avatar';
import { ClickHint, useClickSides } from '../ClickHint';
import { ConnectPanel, SimControls } from '../ConnectPanel';
import { OutcomeCard } from '../OutcomeCard';
import { RideSummaryCard } from '../RideSummary';
import { dist } from './parts';
import { RideHud } from './RideHud';

const RideScene = lazy(() => import('../../ride3d/RideScene'));

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') ?? c.getContext('webgl'));
  } catch {
    return false;
  }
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
        <Suspense fallback={<div className="rv-loading">Building the world…</div>}>
          <RideScene routeId={shown} active={!hidden} onFail={() => setFailed(true)} />
        </Suspense>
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
      <Avatar level={profile.levels.level} kitColor={profile.cosmetics.kitColor} cadence={cadence} speedKph={kph} width={380} />
    </div>
  );
}

function StartPanel() {
  const { routeId, setRoute, conn, trainer, startRide, startChallenge, setScreen, todayPick, run } = useGame();
  const profile = useGame((s) => s.profile);
  const unit = profile.settings.speedUnit;
  const sides = useClickSides();
  const suggestion = useMemo(() => suggestToday(profile), [profile]);
  const todayId = todayPick?.suggestionId === suggestion.workout.id ? todayPick.workoutId : suggestion.workout.id;
  const today = suggestion.kind === 'rest' ? null : todayId;
  const todayName = today ? challengeById(today)?.name : null;
  const connected = conn === 'connected';
  const route = getRoute(routeId);

  return (
    <div className="rv-side">
      <div className="rv-panel rv-start">
        <div className="kicker">Start line</div>
        <h2 className="rv-start-title">{route.name}</h2>
        <div className="rv-routes" role="radiogroup" aria-label="Route">
          {ROUTE_IDS.map((id) => {
            const r = getRoute(id);
            const climb = r.climbs[0];
            const cs = climb ? climbStats(r, climb) : null;
            return (
              <button key={id} role="radio" aria-checked={id === routeId} className={`rv-route ${id === routeId ? 'on' : ''}`} onClick={() => setRoute(id)}>
                <span className="kicker">{r.region}</span>
                <strong>{r.name}</strong>
                <span className="rv-route-facts">
                  {dist(r.lengthM, unit)} loop · ↑ {Math.round(r.ascentM)} m
                  {cs && climb && (
                    <>
                      {' '}
                      · {climb.name} {dist(cs.lengthM, unit)} at {cs.avgGrade.toFixed(1)}%
                    </>
                  )}
                </span>
                {id === routeId && <span className="rv-route-blurb">{r.def.blurb}</span>}
              </button>
            );
          })}
        </div>

        {!connected && <div className="muted small">Connect your trainer to ride.</div>}
        <div className="rv-start-actions">
          {/* following a plan, today's workout leads; on a rest day the route ride does */}
          {today && (
            <button className="btn primary big" disabled={!connected || !!run} onClick={() => startChallenge(today)}>
              <ClickHint action="select" sides={sides} />⚡ Today's workout{todayName ? `: ${todayName}` : ''}
            </button>
          )}
          <button className={`btn big ${today ? '' : 'primary'}`} disabled={!connected} onClick={() => startRide()}>
            ▶ Free ride on {route.name}
          </button>
          <button className="btn" onClick={() => setScreen('challenges')}>
            Choose a workout or challenge
          </button>
        </div>
        {connected && trainer && <div className="muted small">Trainer: {trainer.name}. Workouts ride on the route you pick here.</div>}
      </div>
      {!connected && <ConnectPanel />}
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
