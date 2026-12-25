import { useState } from 'react';
import { worldOffered } from '../beta';
import { climbStats, getRoute, ROUTE_IDS, routeName, segmentsOf, type LandId, type RouteId } from '../game/routes';
import { START_IDS, STARTS } from '../game/world/trip';
import { useGame } from '../store/gameStore';
import { fmtClimb } from '../units';
import { dist } from './ride/parts';

/** One line of route facts: loop length, climbing, and the main climb or hardest hill. */
function facts(id: LandId, unit: 'kmh' | 'mph') {
  const r = getRoute(id);
  const climb = segmentsOf(r, 'climb')[0] ?? segmentsOf(r, 'hill').at(-1);
  const cs = climb ? climbStats(r, climb) : null;
  return `${dist(r.lengthM, unit)} loop · ↑ ${fmtClimb(r.ascentM, unit)}${cs && climb ? ` · ${climb.name} ${dist(cs.lengthM, unit)} at ${cs.avgGrade.toFixed(1)}%` : ''}`;
}

/**
 * Where the next ride goes: the routes side by side, one tap to pick, with the chosen route's facts underneath.
 * Shared by Today's ride (Home and the Ride tab, ready or done for the day) and Train, so every way of starting a ride
 * shows the same choice. During a ride the route is fixed, so only its name and facts show. The world, all of them
 * joined up, comes with a choice of where in it to start.
 */
export function RoutePicker() {
  const routeId = useGame((s) => s.routeId);
  const setRoute = useGame((s) => s.setRoute);
  const riding = useGame((s) => !!s.ride);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const [world] = useState(worldOffered);
  const ids: RouteId[] = world ? [...ROUTE_IDS, 'world'] : ROUTE_IDS;

  return (
    <div className="route-pick">
      {riding ? (
        <div>
          <span className="kicker">Route</span> <strong>{routeName(routeId)}</strong>
        </div>
      ) : (
        <div className="route-chips" role="radiogroup" aria-label="Route">
          {ids.map((id) => (
            <button
              key={id}
              role="radio"
              aria-checked={id === routeId}
              className={`route-chip ${id === routeId ? 'on' : ''} ${id === 'world' ? 'wide' : ''}`}
              title={id === 'world' ? WORLD_BLURB : getRoute(id).def.blurb}
              onClick={() => setRoute(id)}
            >
              <span className="route-chip-name">{routeName(id)}</span>
              <span className="route-chip-tag">{TERRAIN[id]}</span>
            </button>
          ))}
        </div>
      )}
      {routeId === 'world' && !riding && <StartPicker />}
      <div className="muted small">{routeId === 'world' ? WORLD_BLURB : facts(routeId, unit)}</div>
    </div>
  );
}

/** Where in the world to begin. */
function StartPicker() {
  const start = useGame((s) => s.tripStart);
  const setTripStart = useGame((s) => s.setTripStart);
  return (
    <div className="route-chips starts" role="radiogroup" aria-label="Start from">
      {START_IDS.map((id) => (
        <button key={id} role="radio" aria-checked={id === start} className={`route-chip ${id === start ? 'on' : ''}`} onClick={() => setTripStart(id)}>
          <span className="route-chip-name">{STARTS[id].name}</span>
          <span className="route-chip-tag">{STARTS[id].about}</span>
        </button>
      ))}
    </div>
  );
}

const WORLD_BLURB = 'All four routes joined up. You choose which way to go at every junction.';

/** what each route rides like, in a word or two */
const TERRAIN: Record<RouteId, string> = { valley: 'Flat', rolling: 'Rolling hills', emberwood: 'Big climb', lake: 'Short climb', world: 'Beta: all four, joined up' };
