import type { CSSProperties } from 'react';
import { barHeight, chartColor, type Step } from '../game/challenges';
import type { StepState } from '../game/stepList';

const styleOf = (s: Step, frac?: number) => ({ flexGrow: s.durationSec, '--c': chartColor(s), '--h': `${(barHeight(s) * 100).toFixed(0)}%`, ...(frac != null && { '--p': `${(frac * 100).toFixed(1)}%` }) }) as CSSProperties;

interface Props {
  steps: readonly Step[];
  /** during the workout: what has become of each, and how far through the one you're in (0 to 1) */
  states?: readonly StepState[];
  frac?: number;
}

/** with more steps than this there's next to no room between them */
const MANY = 40;
const classFor = (steps: readonly Step[]) => (steps.length > MANY ? 'bars many' : 'bars');

/** A workout as bars: width is time, height is how hard, color is the power zone. What's done is faded, and what was skipped hollow. */
export function Bars({ steps, states, frac }: Props) {
  return (
    <span className={classFor(steps)} aria-hidden="true">
      {steps.map((s, i) => (
        <i key={i} data-st={states?.[i]} style={styleOf(s, states?.[i] === 'now' ? frac : undefined)} />
      ))}
    </span>
  );
}

/** The same with bars to press, to pick a step by. */
export function BarPicker({ steps, states, frac, picked, nameOf, onPick }: Required<Props> & { picked: number | null; nameOf(i: number): string; onPick(i: number): void }) {
  return (
    <div className={classFor(steps)} role="listbox" aria-label="Steps">
      {steps.map((s, i) => (
        <button key={i} role="option" aria-selected={i === picked} aria-label={nameOf(i)} data-st={states[i]} style={styleOf(s, states[i] === 'now' ? frac : undefined)} onClick={() => onPick(i)} />
      ))}
    </div>
  );
}
