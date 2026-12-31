import { BUTTON_GLYPH, clickButtonFor, controllerSides, type ClickSides } from '../ble/clickButtons';
import type { ControllerAction } from '../ble/controller';
import { useGame } from '../store/gameStore';
import { Icon, type IconName } from './Icon';

/** Which Zwift Click sides are connected; renders again when they come, go or tell which side they are. */
export function useClickSides(): ClickSides {
  useGame((s) => s.controllerRev);
  return controllerSides(useGame((s) => s.controller));
}

/** The letter on the Click's button that does this, if there's a Click with that button. */
export function useLetter(action: ControllerAction | undefined): string | null {
  const sides = useClickSides();
  const button = action && clickButtonFor(action, sides);
  return button ? (BUTTON_GLYPH[button] ?? null) : null;
}

/** without a Click: + and − as they are, or a sign */
export type Mark = '+' | '−' | IconName;
const MarkOf = ({ mark }: { mark: Mark }) => (mark === '+' || mark === '−' ? <>{mark}</> : <Icon name={mark} />);

/**
 * The button on the Click that does what's beside it. Without a Click it's only the `mark`, if there's one: what a tap does.
 * It's for the eye: what it stands in has the words.
 */
export function Disc({ action, mark }: { action?: ControllerAction; mark?: Mark }) {
  const letter = useLetter(action);
  if (!letter && !mark) return null;
  return (
    <span className={letter ? 'disc' : 'disc bare'} aria-hidden="true">
      {letter ?? <MarkOf mark={mark!} />}
    </span>
  );
}
