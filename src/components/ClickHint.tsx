import { BUTTON_GLYPH, buttonSide, clickButtonFor, controllerSides, type ClickSides } from '../ble/clickButtons';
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
  const shift = button === 'shiftUpRight' || button === 'shiftUpLeft';
  return (
    <span
      className={`click-hint side-${side} ${shift ? 'shift' : ''}`}
      title={`Zwift Click: ${glyph} ${shift ? 'shift ' : ''}button on the ${side} side`}
      aria-label={`Click ${side} ${glyph}`}
    >
      <span className="click-hint-glyph">{glyph}</span>
    </span>
  );
}
