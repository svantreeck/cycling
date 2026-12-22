import { climbStats, getRoute, ROUTE_IDS, segmentsOf, type RouteId } from '../game/routes';
import { useGame } from '../store/gameStore';
import { fmtClimb } from '../units';
import { dist } from './ride/parts';

/** One line of route facts: loop length, climbing, and the main climb or hardest hill. */
function facts(id: RouteId, unit: 'kmh' | 'mph') {
  const r = getRoute(id);
  const climb = segmentsOf(r, 'climb')[0] ?? segmentsOf(r, 'hill').at(-1);
  const cs = climb ? climbStats(r, climb) : null;
  return `${dist(r.lengthM, unit)} loop · ↑ ${fmtClimb(r.ascentM, unit)}${cs && climb ? ` · ${climb.name} ${dist(cs.lengthM, unit)} at ${cs.avgGrade.toFixed(1)}%` : ''}`;
}

/**
 * Where the next ride goes: the routes side by side, one tap to pick, with the chosen route's facts underneath.
 * Shared by Today's ride (Home and the Ride tab, ready or done for the day) and Train, so every way of starting a ride
 * shows the same choice. During a ride the route is fixed, so only its name and facts show.
 */
export function RoutePicker() {
  const routeId = useGame((s) => s.routeId);
  const setRoute = useGame((s) => s.setRoute);
  const riding = useGame((s) => !!s.ride);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const route = getRoute(routeId);

  return (
    <div className="route-pick">
      {riding ? (
        <div>
          <span className="kicker">Route</span> <strong>{route.name}</strong>
        </div>
      ) : (
        <div className="route-chips" role="radiogroup" aria-label="Route">
          {ROUTE_IDS.map((id) => {
            const r = getRoute(id);
            return (
              <button key={id} role="radio" aria-checked={id === routeId} className={`route-chip ${id === routeId ? 'on' : ''}`} title={r.def.blurb} onClick={() => setRoute(id)}>
                <span className="route-chip-name">{r.name}</span>
                <span className="route-chip-tag">{TERRAIN[id]}</span>
              </button>
            );
          })}
        </div>
      )}
      <div className="muted small">{facts(routeId, unit)}</div>
    </div>
  );
}

/** what each route rides like, in a word or two */
const TERRAIN: Record<RouteId, string> = { valley: 'Flat', rolling: 'Rolling hills', emberwood: 'Big climb', lake: 'Short climb' };
