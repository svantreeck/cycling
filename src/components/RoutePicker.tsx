import { useState } from 'react';
import { worldOffered } from '../beta';
import { climbStats, getRoute, ROUTE_IDS, routeName, segmentsOf, WORLD_NAME, type SoloId } from '../game/routes';
import { roundFacts, START_IDS, startIn, STARTS, type StartId } from '../game/world/trip';
import { useGame } from '../store/gameStore';
import { fmtClimb } from '../units';
import { dist } from './ride/parts';
import { StartMap } from './ride/WorldMap';

/** One line of route facts: loop length, climbing, and the main climb or hardest hill. */
function facts(id: SoloId, unit: 'kmh' | 'mph') {
  const r = getRoute(id);
  const climb = segmentsOf(r, 'climb')[0] ?? segmentsOf(r, 'hill').at(-1);
  const cs = climb ? climbStats(r, climb) : null;
  return `${dist(r.lengthM, unit)} loop · ↑ ${fmtClimb(r.ascentM, unit)}${cs && climb ? ` · ${climb.name} ${dist(cs.lengthM, unit)} at ${cs.avgGrade.toFixed(1)}%` : ''}`;
}

/**
 * Where the next ride goes: the routes side by side, one tap to pick, with the chosen route's facts underneath.
 * Shared by Today's ride (Home and the Ride tab, ready or done for the day) and Train, so every way of starting a ride
 * shows the same choice. During a ride the route is fixed, so only its name and facts show. Who's trying out the world,
 * all of them joined up, chooses that or a single route first, and then only sees where in it to start.
 */
export function RoutePicker() {
  const routeId = useGame((s) => s.routeId);
  const setRoute = useGame((s) => s.setRoute);
  const start = useGame((s) => s.tripStart);
  const setTripStart = useGame((s) => s.setTripStart);
  const riding = useGame((s) => !!s.ride);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const [offered] = useState(worldOffered);
  const world = routeId === 'world';

  if (riding)
    return (
      <div className="route-pick">
        <div>
          <span className="kicker">Route</span> <strong>{routeName(routeId)}</strong>
        </div>
        <div className="muted small">{world ? WORLD_BLURB : facts(routeId, unit)}</div>
      </div>
    );
  return (
    <div className="route-pick">
      {offered && (
        <div className="segmented" role="radiogroup" aria-label="Where to ride">
          {/* either way you're still in the same part of the world, or by the lake for a land that's only in there */}
          <button role="radio" aria-checked={world} className={world ? 'active' : ''} title={WORLD_BLURB} onClick={() => !world && (setTripStart(startIn(routeId)), setRoute('world'))}>
            {WORLD_NAME} <span className="route-beta">Beta</span>
          </button>
          <button role="radio" aria-checked={!world} className={world ? '' : 'active'} onClick={() => world && setRoute(STARTS[start].land ?? 'lake')}>
            Single routes
          </button>
        </div>
      )}
      {world ? (
        <StartPicker />
      ) : (
        <div className="route-chips" role="radiogroup" aria-label="Route">
          {ROUTE_IDS.map((id) => (
            <button key={id} role="radio" aria-checked={id === routeId} className={`route-chip ${id === routeId ? 'on' : ''}`} title={getRoute(id).def.blurb} onClick={() => setRoute(id)}>
              <span className="route-chip-name">{routeName(id)}</span>
              <span className="route-chip-tag">{STARTS[startIn(id)].about}</span>
            </button>
          ))}
        </div>
      )}
      <div className="muted small">{world ? roundLine(start, unit) : facts(routeId, unit)}</div>
    </div>
  );
}

/** Where in the world to begin: on the map, and by name. */
function StartPicker() {
  const start = useGame((s) => s.tripStart);
  const setTripStart = useGame((s) => s.setTripStart);
  return (
    <div className="start-pick">
      <StartMap start={start} onPick={setTripStart} />
      <div className="start-list" role="radiogroup" aria-labelledby="start-from">
        <div className="kicker" id="start-from">
          Start from
        </div>
        {START_IDS.map((id) => (
          <button key={id} role="radio" aria-checked={id === start} className={`route-chip ${id === start ? 'on' : ''}`} onClick={() => setTripStart(id)}>
            <span className="route-chip-name">{STARTS[id].name}</span>
            <span className="route-chip-tag">{STARTS[id].about}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** the loop you'd be on from a start, if you left every junction alone */
function roundLine(start: StartId, unit: 'kmh' | 'mph') {
  const { lengthM, climbM } = roundFacts(STARTS[start].round);
  return `${dist(lengthM, unit)} loop · ↑ ${fmtClimb(climbM, unit)} · choose your way at each junction`;
}

const WORLD_BLURB = 'All the routes joined up, with Jadewater besides. Choose your way at each junction.';
