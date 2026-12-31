/**
 * The workout map: the workout profile opened up across the ride view, so a step is easy to hit. Tap a step and
 * confirm, or with a Click: ◀ / − previous, ▶ / + next, A jump, ▼ / Z close (the store routes the presses). The ride
 * carries on underneath.
 */
import { useEffect } from 'react';
import { chartColor } from '../../game/challenges';
import { WorkoutProfile } from '../WorkoutProfile';
import { ClickHint, useClickSides } from '../ClickHint';
import { useGame } from '../../store/gameStore';
import { clock } from '../../units';
import { Icon } from '../../look/Icon';

/** Close after this long without a press, so a Click rider never gets stuck in it. */
const IDLE_MS = 15_000;

export function WorkoutMap() {
  const map = useGame((s) => s.workoutMap)!;
  const run = useGame((s) => s.run);
  const snap = useGame((s) => s.runSnap);
  const close = useGame((s) => s.closeWorkoutMap);
  const pickStep = useGame((s) => s.pickStep);
  const jumpToStep = useGame((s) => s.jumpToStep);
  const sides = useClickSides();
  const pick = map.pick;

  // every press changes `map`, which restarts the idle timer
  useEffect(() => {
    const t = setTimeout(close, IDLE_MS);
    return () => clearTimeout(t);
  }, [map, close]);

  if (!run || !snap) return null;
  const steps = run.challenge.steps;
  const total = steps.reduce((a, x) => a + x.durationSec, 0);
  const startOf = (i: number) => steps.slice(0, i).reduce((a, x) => a + x.durationSec, 0);
  const elapsed = startOf(snap.stepIndex) + snap.stepElapsedSec;
  const tick = total > 3600 ? 600 : 300;
  const ticks = Array.from({ length: Math.floor(total / tick) + 1 }, (_, i) => i * tick);
  const step = pick != null ? steps[pick] : null;
  const target = (i: number) => {
    const s = steps[i];
    if (s.targetPctFtp == null) return s.kind === 'effort' ? 'all out' : 'free';
    return `${Math.round((s.targetPctFtp / 100) * run.ftp + (s.mode === 'erg' ? snap.offsetW : 0))} W`;
  };
  const verb = pick === snap.stepIndex ? '↺ Restart this step' : pick != null && pick < snap.stepIndex ? '⏮ Go back here' : '⏭ Jump ahead';
  const jump = () => {
    if (pick == null) return;
    close();
    jumpToStep(pick);
  };

  return (
    <div className="rv-backdrop" onClick={close}>
      <div className="rv-sheet" role="dialog" aria-label="Workout map" onClick={(e) => e.stopPropagation()}>
        <div className="rv-sheet-head">
          <div>
            <div className="kicker">Workout map</div>
            <div className="rv-sheet-name">{run.challenge.name}</div>
          </div>
          <div className="rv-sheet-meta">
            {clock(elapsed)} of {clock(total)} · step {snap.stepIndex + 1} of {steps.length}
          </div>
          <button className="rv-square" onClick={close} aria-label="Close the workout map">
            <Icon name="close" />
            <ClickHint action="easier" sides={sides} />
          </button>
        </div>
        <div className="rv-sheet-profile">
          <WorkoutProfile steps={steps} currentIndex={snap.stepIndex} cursorPct={(elapsed / total) * 100} pickedIndex={pick ?? undefined} onPick={pickStep} />
          <div className="rv-axis" aria-hidden="true">
            {ticks.map((t) => (
              <span key={t} style={{ left: `${(t / total) * 100}%` }}>
                {t / 60}′
              </span>
            ))}
          </div>
        </div>
        {step && pick != null ? (
          <div className="rv-pick">
            <span className="rv-pick-swatch" style={{ background: chartColor(step) }} />
            <div className="rv-pick-text">
              <b>{step.label}</b>
              <span>
                {clock(step.durationSec)} @ {target(pick)} · starts at {clock(startOf(pick))}
              </span>
            </div>
            <button className="btn primary" onClick={jump}>
              <ClickHint action="select" sides={sides} />
              {verb}
            </button>
            <button className="btn" onClick={() => pickStep(null)}>
              Cancel
            </button>
          </div>
        ) : (
          <div className="rv-sheet-hint">Tap a step to jump ahead to it, or to go back to one you skipped. Your ride keeps going while this is open.</div>
        )}
        {(sides.left || sides.right) && (
          <div className="rv-keys" aria-label="Zwift Click controls">
            <span>
              {/* ◀, which pauses outside the map */}
              {sides.left && <ClickHint action="pause" sides={sides} />}
              <ClickHint action="shiftDown" sides={sides} /> previous step
            </span>
            <span>
              <ClickHint action="skip" sides={sides} />
              <ClickHint action="shiftUp" sides={sides} /> next step
            </span>
            <span>
              <ClickHint action="select" sides={sides} /> jump
            </span>
            <span>
              <ClickHint action="easier" sides={sides} /> close
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
