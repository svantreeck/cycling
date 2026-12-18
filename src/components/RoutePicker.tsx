import { useState } from 'react';
import { climbStats, getRoute, ROUTE_IDS, type RouteId } from '../game/routes';
import { useGame } from '../store/gameStore';
import { fmtClimb } from '../units';
import { dist } from './ride/parts';

/** One line of route facts: loop length, climbing, and the main climb. */
function facts(id: RouteId, unit: 'kmh' | 'mph') {
  const r = getRoute(id);
  const climb = r.climbs[0];
  const cs = climb ? climbStats(r, climb) : null;
  return `${dist(r.lengthM, unit)} loop · ↑ ${fmtClimb(r.ascentM, unit)}${cs && climb ? ` · ${climb.name} ${dist(cs.lengthM, unit)} at ${cs.avgGrade.toFixed(1)}%` : ''}`;
}

/**
 * Where the next ride goes: the current route on one line with a Change button, which opens the three routes to pick
 * from. Shared by Today's ride (Home and the Ride tab) and Train, so every way of starting a ride shows the same choice.
 * During a ride the route is fixed, so it shows without the button.
 */
export function RoutePicker() {
  const routeId = useGame((s) => s.routeId);
  const setRoute = useGame((s) => s.setRoute);
  const riding = useGame((s) => !!s.ride);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const [open, setOpen] = useState(false);
  const route = getRoute(routeId);

  if (!open || riding) {
    return (
      <div className="route-line">
        <span className="route-line-text">
          <span className="kicker">Route</span> <strong>{route.name}</strong> <span className="muted small">{facts(routeId, unit)}</span>
        </span>
        {!riding && (
          <button className="link small" onClick={() => setOpen(true)} aria-expanded={false}>
            Change
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="rv-routes" role="radiogroup" aria-label="Route">
      {ROUTE_IDS.map((id) => {
        const r = getRoute(id);
        return (
          <button
            key={id}
            role="radio"
            aria-checked={id === routeId}
            className={`rv-route ${id === routeId ? 'on' : ''}`}
            onClick={() => {
              setRoute(id);
              setOpen(false);
            }}
          >
            <span className="kicker">{r.region}</span>
            <strong>{r.name}</strong>
            <span className="rv-route-facts">{facts(id, unit)}</span>
            <span className="rv-route-blurb">{r.def.blurb}</span>
          </button>
        );
      })}
    </div>
  );
}
