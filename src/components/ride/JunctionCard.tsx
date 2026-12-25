import type { Route } from '../../game/routes';
import { legAt, turnToChoose, waysAt, type TripRoute, type Way } from '../../game/world/trip';
import { useGame } from '../../store/gameStore';
import { convertDistance, convertHeight, distanceLabel, fmtClimb, type SpeedUnit } from '../../units';
import { ClickHint, useClickSides } from '../ClickHint';
import { useNotice } from './QuestToasts';

/**
 * Coming up to a junction: the two ways, the one you'll take lit. Leave it and you stay on your loop; A, or a tap on the
 * other one, takes that instead, and you can change your mind until you're there.
 *
 * There's one big thing on the screen at a time: while something else is, a climb or a sprint being timed or how you did
 * on one, this is a single line about the road that goes off. It's that in a workout as well (`compact`), whose readout comes first.
 */
export function JunctionCard({ route, compact }: { route: Route; compact: boolean }) {
  const d = useGame((s) => s.ride!.routeD);
  const kph = useGame((s) => s.virtualKph) ?? 0;
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const takeTurn = useGame((s) => s.takeTurn);
  const sides = useClickSides();
  const timed = useGame((s) => !!s.ride!.quests.attempt);
  const notice = useNotice();
  const turn = turnToChoose(route, d, kph / 3.6);
  if (!turn) return null;
  // what the rider goes round on the way there
  const { stay, off } = waysAt(turn, legAt(route as TripRoute, turn.at - 1).round);
  // the road that carries on is one way, and the one that leaves it the other
  const [on, turning] = turn.usually ? [off, stay] : [stay, off];
  const way = (w: Way, side: number, goes: boolean) => (
    <button className={`rv-way ${goes ? 'on' : ''}`} aria-pressed={goes} onClick={() => !goes && takeTurn()}>
      <Arrow side={side} />
      <span className="rv-way-name">{w.name}</span>
      <span className="rv-way-facts">{facts(w, unit)}</span>
      <span className="rv-way-do">
        {goes ? 'Going this way' : (
          <>
            <ClickHint action="select" sides={sides} /> Tap to go here
          </>
        )}
      </span>
    </button>
  );
  if (compact || timed || notice)
    return (
      <button className={`rv-turn ${turn.takes ? 'on' : ''}`} aria-pressed={turn.takes} onClick={takeTurn}>
        <Arrow side={turn.exit.side} />
        <span>
          <strong>{turning.name}</strong> in {near(turn.at - d, unit)}
        </span>
        <span className="rv-turn-do">
          <ClickHint action="select" sides={sides} /> {turn.takes ? 'Turning · tap to stay' : 'Tap to turn'}
        </span>
      </button>
    );
  const turnOff = way(turning, turn.exit.side, turn.takes);
  const carryOn = way(on, 0, !turn.takes);
  return (
    <div className="rv-junction" role="group" aria-label="Junction ahead">
      <div className="rv-junction-in">Junction in {near(turn.at - d, unit)}</div>
      <div className="rv-ways">{turn.exit.side > 0 ? [<span key="on">{carryOn}</span>, <span key="off">{turnOff}</span>] : [<span key="off">{turnOff}</span>, <span key="on">{carryOn}</span>]}</div>
    </div>
  );
}

/** The way the road goes: straight on (0), or off to the right (1) or the left (-1). */
function Arrow({ side }: { side: number }) {
  return (
    <svg className="rv-way-arrow" viewBox="0 0 48 48" aria-hidden="true" style={side < 0 ? { transform: 'scaleX(-1)' } : undefined}>
      <path d={side ? 'M12 43 V28 Q12 18 22 18 H38 M28 7 L39 18 L28 29' : 'M24 43 V8 M12 20 L24 7 L36 20'} fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** short distances, in steps you can read as they count down */
const near = (m: number, unit: SpeedUnit) => (unit === 'mph' ? `${Math.max(0, Math.round(convertHeight(m, unit) / 50) * 50)} ft` : `${Math.max(0, Math.round(m / 10) * 10)} m`);
const facts = (w: Way, unit: SpeedUnit) => `${convertDistance(w.lengthM, unit).toFixed(1)} ${distanceLabel(unit)} · ↑ ${fmtClimb(w.climbM, unit)}`;
