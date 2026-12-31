import type { Feel } from '../../game/coach';
import './coach.css';

const FEELS: [Feel, string][] = [
  ['easy', 'Easy'],
  ['right', 'Just right'],
  ['hard', 'Really hard'],
];

/** Asks how something felt, for the coach: `why`, and what they make of the answer. */
export function FeelChoice({ ask, why, felt, heard, onPick }: { ask: string; why: string; felt?: Feel; heard: string; onPick(f: Feel): void }) {
  return (
    <div className="feel" role="group" aria-label={ask}>
      <p>{ask}</p>
      <div>
        {FEELS.map(([f, say]) => (
          <button key={f} aria-pressed={felt === f} onClick={() => onPick(f)}>
            {say}
          </button>
        ))}
      </div>
      <p role="status">{felt ? heard : why}</p>
    </div>
  );
}
