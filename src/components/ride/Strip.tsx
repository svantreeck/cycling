import { routeAt } from '../../game/routes';
import { routeOf } from '../../game/world/trip';
import { Fit } from '../../look/Fit';
import { Icon } from '../../look/Icon';
import { gradeColor, isFlat } from '../../ride3d/guide';
import { useGame } from '../../store/gameStore';
import { riddenM } from '../../store/rideSession';
import { clock } from '../../units';
import { dist } from './words';

/** from this steep the tag's color is dark, and its words are white (%) */
const DARK = 8;

/**
 * Along the top of the corner, always: how far you've ridden and for how long, and between the two how steep it is, unless
 * it's as good as flat. All three stay where they are, however wide the corner is and whatever the numbers say.
 */
export function Strip() {
  const ridden = useGame((s) => dist(riddenM(s.ride!), s.profile.settings.speedUnit));
  const time = useGame((s) => clock(s.ride!.elapsedSec));
  const grade = useGame((s) => {
    const g = routeAt(routeOf(s.ride!), s.ride!.routeD).grade;
    return isFlat(g) ? null : Math.round(g * 10) / 10;
  });
  return (
    <div className="strip black">
      <Fit className="ridden">{ridden}</Fit>
      {grade != null && (
        <span className="slope" style={{ background: gradeColor(grade), color: Math.abs(grade) >= DARK ? 'var(--white)' : 'var(--block)' }} aria-label={`${Math.abs(grade)}% ${grade > 0 ? 'up' : 'down'}`}>
          <Icon name={grade > 0 ? 'up' : 'down'} />
          {Math.abs(grade).toFixed(1)}%
        </span>
      )}
      <Fit className="time">{time}</Fit>
    </div>
  );
}
