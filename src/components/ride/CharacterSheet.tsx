import { titleFor } from '../../game/avatarTiers';
import { routeAt, type Route } from '../../game/routes';
import { levelProgress } from '../../game/xp';
import { useGame } from '../../store/gameStore';
import { clock, convertSpeed, speedLabel } from '../../units';
import { ClickHint, useClickSides } from '../ClickHint';
import { WorkoutProfile } from '../WorkoutProfile';
import { ElevationStrip, gradeLabel } from './parts';
import { useRunPosition } from './useRunPosition';

/** Who's riding and how it's going: level and XP, the ride's numbers, and the workout or the road ahead. */
export function CharacterSheet({ route }: { route: Route }) {
  const ride = useGame((s) => s.ride)!;
  const levels = useGame((s) => s.profile.levels);
  const unit = useGame((s) => s.profile.settings.speedUnit);
  const cadence = useGame((s) => (s.sample?.noCadence ? null : s.sample?.cadence ?? 0));
  const kph = useGame((s) => s.virtualKph ?? 0);
  const openWorkoutMap = useGame((s) => s.openWorkoutMap);
  const sides = useClickSides();
  const iv = useRunPosition();
  const grade = routeAt(route, ride.routeD).grade;
  const { xp, need, next } = levelProgress(levels);
  return (
    <div className="rv-panel rv-char">
      <div className="rv-char-head">
        <span className="rv-level">Lv {levels.level}</span>
        <span className="rv-title">{titleFor(levels)}</span>
        <span className="rv-xp">+{Math.floor(ride.xp)} XP</span>
      </div>
      <div className="rv-xpbar" title={`${Math.floor(xp)} / ${need} XP to ${next}`}>
        <div style={{ width: `${Math.min(100, (xp / need) * 100)}%` }} />
      </div>
      <div className="rv-stats">
        <span>
          <b>{cadence == null ? '–' : Math.round(cadence)}</b> rpm
        </span>
        <span>
          <b>{convertSpeed(kph, unit).toFixed(1)}</b> {speedLabel(unit)}
        </span>
        <span>
          <b>{clock(ride.elapsedSec)}</b>
        </span>
        <span style={{ color: grade > 2 ? '#ffd54f' : grade < -2 ? '#4fc3f7' : undefined }}>
          <b>{gradeLabel(grade)}</b>
        </span>
      </div>
      {iv?.workout ? (
        <button className="rv-mini-profile" onClick={() => openWorkoutMap()} aria-label="Open the workout map to jump to a step">
          <WorkoutProfile steps={iv.steps} currentIndex={iv.snap.stepIndex} cursorPct={iv.cursorPct} small />
          <span className="rv-expand">
            Tap <ClickHint action="select" sides={sides} /> to jump
          </span>
        </button>
      ) : (
        <ElevationStrip route={route} d={ride.routeD} unit={unit} />
      )}
    </div>
  );
}
