import { tierFor } from '../../game/avatarTiers';
import { routeAt, type Route } from '../../game/routes';
import { xpToNext } from '../../game/xp';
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
  const cadence = useGame((s) => s.sample?.cadence ?? 0);
  const kph = useGame((s) => s.virtualKph ?? 0);
  const heartRate = useGame((s) => s.heartRate);
  const hrm = useGame((s) => s.hrm);
  const openWorkoutMap = useGame((s) => s.openWorkoutMap);
  const sides = useClickSides();
  const iv = useRunPosition();
  const grade = routeAt(route, ride.routeD).grade;
  const need = xpToNext(levels.level);
  return (
    <div className="rv-panel rv-char">
      <div className="rv-char-head">
        <span className="rv-level">Lv {levels.level}</span>
        <span className="rv-title">{tierFor(levels.level).title}</span>
        <span className="rv-xp">+{Math.floor(ride.xp)} XP</span>
      </div>
      <div className="rv-xpbar" title={`${Math.floor(levels.xp)} / ${need} XP to level ${levels.level + 1}`}>
        <div style={{ width: `${Math.min(100, (levels.xp / need) * 100)}%` }} />
      </div>
      <div className="rv-stats">
        {hrm && (
          <span>
            <b>{heartRate ?? '–'}</b> bpm
          </span>
        )}
        <span>
          <b>{Math.round(cadence)}</b> rpm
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
