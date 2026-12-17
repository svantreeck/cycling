import type { MouseEvent } from 'react';
import type { Step } from '../game/challenges';

/** Bar colour for a step, matching the power-zone colours in game/zones.ts. */
export const stepColor = (s: Step) => {
  if (s.kind === 'effort') return '#9b59b6';
  const p = s.targetPctFtp ?? 50;
  if (p >= 121) return '#e74c3c';
  if (p >= 106) return '#e67e22';
  if (p >= 91) return '#f1c40f';
  if (p >= 76) return '#2ecc71';
  if (p >= 56) return '#3498db';
  return '#7f8c8d';
};

interface Props {
  steps: Step[];
  currentIndex?: number;
  cursorPct?: number;
  small?: boolean;
  /** Makes the profile tappable: called with the step under the tap. */
  onPick?: (index: number) => void;
  /** Outlines a step (the one offered by onPick). */
  pickedIndex?: number;
}

/** Bar chart of a workout's steps: width = duration, height = intensity. Pass `cursorPct` to show progress. */
export function WorkoutProfile({ steps, currentIndex, cursorPct, small, onPick, pickedIndex }: Props) {
  // Map the tap's x position to a step, rather than relying on hitting a bar: short steps are only slivers wide,
  // and the space above a low bar should count too.
  const pickAt = (e: MouseEvent<HTMLDivElement>) => {
    if (!onPick) return;
    const r = e.currentTarget.getBoundingClientRect();
    const total = steps.reduce((a, s) => a + s.durationSec, 0);
    const at = ((e.clientX - r.left) / Math.max(1, r.width)) * total;
    let acc = 0;
    const i = steps.findIndex((s) => (acc += s.durationSec) > at);
    onPick(i === -1 ? steps.length - 1 : i);
  };
  return (
    <div
      className={`timeline ${small ? 'small' : ''} ${onPick ? 'pickable' : ''}`}
      title={onPick ? 'Tap a step to jump to it' : 'Workout profile'}
      onClick={onPick ? pickAt : undefined}
    >
      {steps.map((s, i) => (
        <div
          key={i}
          className={`tl-step ${currentIndex == null || i === currentIndex ? 'current' : ''} ${i === pickedIndex ? 'picked' : ''}`}
          style={{ flex: s.durationSec, height: `${Math.min(100, (s.kind === 'effort' ? 150 : s.targetPctFtp ?? 50) / 1.6)}%`, background: stepColor(s) }}
        />
      ))}
      {cursorPct != null && <div className="tl-cursor" style={{ left: `${cursorPct}%` }} />}
    </div>
  );
}
