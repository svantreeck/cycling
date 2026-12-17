import { BUTTON_GLYPH, buttonSide, clickButtonFor, clickSides, NO_SIDES, type ClickSides } from '../ble/clickButtons';
import type { ControllerAction } from '../ble/controller';
import { ZwiftClickController } from '../ble/zwiftClick';
import { useGame } from '../store/gameStore';

/** Which Zwift Click sides are connected; re-renders when pods come, go or identify their side. */
export function useClickSides(): ClickSides {
  useGame((s) => s.controllerRev);
  const controller = useGame((s) => s.controller);
  return controller instanceof ZwiftClickController ? clickSides(controller.podInfo) : NO_SIDES;
}

/** True when nothing but the screen can drive the ride, so its controls should be big enough to tap mid-effort. */
export function useTouchOnly(): boolean {
  return useGame((s) => s.controllerConn !== 'connected');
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
