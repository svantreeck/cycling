import { WORLD_NAME } from '../game/routes';
import { roundFacts, START_IDS, STARTS, type StartId } from '../game/world/trip';
import { useGame } from '../store/gameStore';
import { fmtClimb } from '../units';
import { dist } from './ride/parts';
import { StartMap } from './ride/WorldMap';

/**
 * Where in the world the next ride begins: on the map, and by name, with the loop from there underneath. Shared by
 * Today's ride (Home and the Ride tab, ready or done for the day) and Train, so every way of starting a ride shows the
 * same choice. During a ride it's too late to choose.
 */
export function RoutePicker() {
  const start = useGame((s) => s.tripStart);
  const setTripStart = useGame((s) => s.setTripStart);
  const riding = useGame((s) => !!s.ride);
  const unit = useGame((s) => s.profile.settings.speedUnit);

  if (riding)
    return (
      <div className="route-pick">
        <div>
          <span className="kicker">Riding</span> <strong>{WORLD_NAME}</strong>
        </div>
        <div className="muted small">Five lands joined up. Choose your way at each junction.</div>
      </div>
    );
  return (
    <div className="route-pick">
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
      <div className="muted small">{roundLine(start, unit)}</div>
    </div>
  );
}

/** the loop you'd be on from a start, if you left every junction alone */
function roundLine(start: StartId, unit: 'kmh' | 'mph') {
  const { lengthM, climbM } = roundFacts(STARTS[start].round);
  return `${dist(lengthM, unit)} loop · ↑ ${fmtClimb(climbM, unit)} · choose your way at each junction`;
}
