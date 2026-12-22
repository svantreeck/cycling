import { BUTTON_GLYPH, buttonSide, clickButtonFor, controllerSides, mustHold, type ClickSides } from '../ble/clickButtons';
import type { ControllerAction } from '../ble/controller';
import { useGame } from '../store/gameStore';

/** Which Zwift Click sides are connected; re-renders when pods come, go or identify their side. */
export function useClickSides(): ClickSides {
  useGame((s) => s.controllerRev);
  return controllerSides(useGame((s) => s.controller));
}

/**
 * A small drawing of the Click button that does `action`, for putting next to the on-screen control.
 * Renders nothing when no connected side has such a button.
 */
export function ClickHint({ action, sides }: { action: ControllerAction | 'undo'; sides: ClickSides }) {
  const button = clickButtonFor(action, sides);
  if (!button) return null;
  const side = buttonSide(button);
  const glyph = BUTTON_GLYPH[button] ?? '?';
  const hold = mustHold(action, button);
  const shift = button === 'shiftUpRight' || button === 'shiftUpLeft';
  return (
    <span
      className={`click-hint side-${side} ${shift ? 'shift' : ''} ${hold ? 'hold' : ''}`}
      title={`Zwift Click: ${hold ? 'hold the ' : ''}${glyph} ${shift ? 'shift ' : ''}button on the ${side} side`}
      aria-label={`Click ${side} ${hold ? 'hold ' : ''}${glyph}`}
    >
      {hold && <span className="click-hint-hold">hold</span>}
      <span className="click-hint-glyph">{glyph}</span>
    </span>
  );
}
