import type { Route } from '../../game/routes';
import { legAt, turnToChoose, waysAt, type TripRoute, type Way } from '../../game/world/trip';
import { useGame } from '../../store/gameStore';
import { fmtClimb, type SpeedUnit } from '../../units';
import { ClickHint, useClickSides } from '../ClickHint';
import { dist } from './parts';

/**
 * Coming up to a junction: the two ways, the one you'll take lit. Leave it and you stay on your loop; A, or a tap on the
 * other one, takes that instead, and you can change your mind until you're there.
 */
export function JunctionCard({ route }: { route: Route }) {
  const d = useGame((s) => s.ride!.routeD);
  const kph = useGame((s) => s.virtualKph) ?? 0;
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const takeTurn = useGame((s) => s.takeTurn);
  const sides = useClickSides();
  const turn = turnToChoose(route, d, kph / 3.6);
  if (!turn) return null;
  // what the rider goes round on the way there
  const { stay, off } = waysAt(turn, legAt(route as TripRoute, turn.at - 1).round);
  // the road that carries on is one way, and the one that leaves it the other
  const [on, turning] = turn.usually ? [off, stay] : [stay, off];
  const way = (w: Way, arrow: string, goes: boolean) => (
    <button className={`rv-way ${goes ? 'on' : ''}`} aria-pressed={goes} onClick={() => !goes && takeTurn()}>
      <span className="rv-way-name">
        {!goes && <ClickHint action="select" sides={sides} />}
        <span aria-hidden="true">{arrow}</span> {w.name}
      </span>
      <span className="rv-way-facts">{facts(w, unit)}</span>
    </button>
  );
  const turnOff = way(turning, turn.exit.side > 0 ? '↱' : '↰', turn.takes);
  const carryOn = way(on, '↑', !turn.takes);
  return (
    <div className="rv-junction" role="group" aria-label="Junction ahead">
      <div className="rv-seg-name">Junction in {dist(turn.at - d, unit)}</div>
      <div className="rv-ways">{turn.exit.side > 0 ? [<span key="on">{carryOn}</span>, <span key="off">{turnOff}</span>] : [<span key="off">{turnOff}</span>, <span key="on">{carryOn}</span>]}</div>
    </div>
  );
}

const facts = (w: Way, unit: SpeedUnit) => `${dist(w.lengthM, unit)} · ↑ ${fmtClimb(w.climbM, unit)}`;
