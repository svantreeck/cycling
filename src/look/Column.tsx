import type { ReactNode } from 'react';
import type { ControllerAction } from '../ble/controller';
import { useGame } from '../store/gameStore';
import { Disc, type Mark } from './Disc';

export interface Way {
  /** under the button: two words at most */
  say: string;
  /** for who can't see what it's about */
  label: string;
  /** what's on it without a Click */
  mark: Mark;
  onPress(): void;
  /** it's the one to press now */
  want?: boolean;
  off?: boolean;
}

/**
 * The column down the right side: + on top, B below, and between them the one thing you're in charge of, be it your gear,
 * your watts or which workout. It's laid out like the Click, whose presses light the same buttons.
 */
export function Column({ label, value, unit, up, down, letters = true }: { label: string; value: ReactNode; unit: string; up: Way; down: Way; /** do the Click's buttons work it now? */ letters?: boolean }) {
  // four digits, or letters, which are wider
  const long = String(value).length > (Number.isNaN(Number(value)) ? 2 : 3);
  return (
    <div className="column black" role="group" aria-label={label}>
      <End way={up} action="shiftUp" letters={letters} />
      <div className="column-value">
        <b className={long ? 'long' : undefined}>{value}</b>
        <small>{unit}</small>
      </div>
      <End way={down} action="shiftDown" letters={letters} />
    </div>
  );
}

function End({ way, action, letters }: { way: Way; action: ControllerAction; letters: boolean }) {
  // the number of the last press of its button on the Click, for it to light up again at each
  const nth = useGame((s) => (letters && s.pressed?.action === action ? s.pressed.nth : 0));
  return (
    <button onClick={way.onPress} aria-label={way.label} disabled={way.off} className={way.want ? 'want' : undefined} data-lit={nth ? (nth % 2) + 1 : undefined}>
      <Disc action={letters ? action : undefined} mark={way.mark} />
      <small>{way.say}</small>
    </button>
  );
}
