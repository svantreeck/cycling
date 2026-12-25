import type { ReactNode } from 'react';
import { CRACK_SEC } from '../../game/challengeEngine';
import { routeAt } from '../../game/routes';
import { routeOf } from '../../game/world/trip';
import { zoneFor } from '../../game/zones';
import { useGame } from '../../store/gameStore';
import { clock } from '../../units';
import { gradeLabel } from './parts';
import { JunctionCard } from './JunctionCard';
import { SegmentCue } from './SegmentCue';
import { HeartRate } from './HeartRate';
import { PacerCue } from './PacerCue';
import { QuestToasts } from './QuestToasts';
import { useRunPosition } from './useRunPosition';

const RING_R = 46;
const RING_C = 2 * Math.PI * RING_R;

/** Big power in the center, with your heart rate beside it; in a workout, the step's clock in a ring above it and how you're doing against the target. */
export function PowerCenter() {
  const iv = useRunPosition();
  const power = useGame((s) => s.sample?.power ?? 0);
  const ftp = useGame((s) => s.run?.ftp ?? s.profile.ftp);
  const freeErg = useGame((s) => s.freeErg);
  const pacing = useGame((s) => s.pace.on) && !iv;
  const gear = useGame((s) => s.gear);
  const ride = useGame((s) => s.ride)!;
  const zone = zoneFor(power, ftp);
  const grade = routeAt(routeOf(ride), ride.routeD).grade;
  const target = iv?.snap.targetWatts ?? null;
  const onTarget = target != null && Math.abs(power - target) / target < 0.05;
  const snap = iv?.snap;

  let line: ReactNode;
  if (iv && target != null) line = <>{onTarget ? 'locked in' : power < target ? 'push a little' : 'ease off'} · target {target} W</>;
  else if (iv) line = iv.snap.step.kind === 'effort' ? <>go go go!{iv.snap.step.targetPctFtp != null && <> · aim ≥ {Math.round((iv.snap.step.targetPctFtp / 100) * ftp)} W</>}</> : <>ride freely · gear {gear} · {gradeLabel(grade)}</>;
  else if (freeErg.on) line = <>free ride · ERG holds {freeErg.watts} W</>;
  else line = <>free ride · gear {gear} · {gradeLabel(grade)}</>;

  return (
    <div className="rv-center">
      {iv && (
        <div className={`rv-lock ${onTarget ? 'on' : ''}`}>
          <svg width={120} height={120} viewBox="0 0 120 120" className="rv-ring" aria-hidden="true">
            <circle cx={60} cy={60} r={RING_R} stroke="rgba(255,255,255,0.15)" strokeWidth={6} fill="none" />
            <circle cx={60} cy={60} r={RING_R} stroke={zone.color} strokeWidth={6} fill="none" strokeDasharray={RING_C} strokeDashoffset={RING_C * iv.frac} strokeLinecap="round" transform="rotate(-90 60 60)" />
          </svg>
          <div className="rv-time">{clock(Math.ceil(iv.left))}</div>
        </div>
      )}
      <div className="rv-now">
        <div className="rv-watts" style={{ color: zone.color }}>
          {power}
          <span>W</span>
        </div>
        <HeartRate />
      </div>
      {pacing ? (
        <PacerCue />
      ) : (
        <>
          <div className="rv-target">{line}</div>
          <div className="rv-step">{iv ? iv.snap.step.label : 'hills show in color'}</div>
        </>
      )}
      {iv && !iv.workout && (
        <div className="rv-rule">
          <div className="rv-rule-label">{iv.snap.ruleLabel}</div>
          <div className="rv-rule-track">
            <div style={{ width: `${iv.snap.ruleProgress * 100}%` }} />
          </div>
        </div>
      )}
      {snap && snap.crackSec > 0 && snap.status === 'running' && (
        <div className="rv-crack">Keep pedaling! Cracking in {Math.max(0, CRACK_SEC - snap.crackSec).toFixed(0)}s</div>
      )}
      {snap?.paused && <div className="rv-paused">{snap.manualPause ? '⏸ Paused' : '⏸ Paused: start pedaling to continue'}</div>}
      {!iv && ride.paused && <div className="rv-paused">⏸ Paused: start pedaling to continue</div>}
      {/* last in the column, so they sit under whatever the readout shows (a workout's is taller), and never on each other */}
      <SegmentCue route={routeOf(ride)} compact={!!iv} />
      <QuestToasts />
      <JunctionCard route={routeOf(ride)} compact={!!iv} />
    </div>
  );
}
