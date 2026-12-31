/** The keyboard does what the Click's buttons do, and Escape closes what's open over a ride. */
import { useEffect } from 'react';
import type { ControllerAction } from './ble/controller';
import { HOLD_MS } from './ble/zwiftClick';
import { useGame } from './store/gameStore';

const KEYS: Record<string, ControllerAction> = {
  '=': 'shiftUp',
  '+': 'shiftUp',
  '-': 'shiftDown',
  _: 'shiftDown',
  ']': 'harder',
  '[': 'easier',
  n: 'skip',
  p: 'pause',
  u: 'undo',
};
/** like the Click's A: a press when it's let go, and a hold when it's kept down */
const A = 'a';

const FIELDS = ['INPUT', 'SELECT', 'TEXTAREA'];
/** typed into a field, or meant for the browser */
const elsewhere = (e: KeyboardEvent) => FIELDS.includes((e.target as HTMLElement | null)?.tagName ?? '') || e.metaKey || e.ctrlKey || e.altKey;

export function listenToKeys(act: (a: ControllerAction) => void, close: () => void, on: Pick<Window, 'addEventListener' | 'removeEventListener'> = window) {
  let holding: ReturnType<typeof setTimeout> | null = null;
  const letGo = () => {
    if (!holding) return false;
    clearTimeout(holding);
    holding = null;
    return true;
  };
  const down = (e: KeyboardEvent) => {
    if (elsewhere(e)) return;
    const key = e.key.toLowerCase();
    if (key === 'escape') return close();
    if (key === A) {
      e.preventDefault();
      if (e.repeat || holding) return;
      holding = setTimeout(() => {
        holding = null;
        act('hold');
      }, HOLD_MS);
    } else if (KEYS[key]) {
      e.preventDefault();
      act(KEYS[key]);
    }
  };
  const up = (e: KeyboardEvent) => {
    if (e.key.toLowerCase() === A && letGo()) act('select');
  };
  on.addEventListener('keydown', down);
  on.addEventListener('keyup', up);
  // the key can be let go of in another window, which never says so here
  on.addEventListener('blur', letGo);
  return () => {
    letGo();
    on.removeEventListener('keydown', down);
    on.removeEventListener('keyup', up);
    on.removeEventListener('blur', letGo);
  };
}

export function useKeys() {
  useEffect(() => {
    const { controllerAction, setMenu } = useGame.getState();
    return listenToKeys(controllerAction, () => setMenu(null));
  }, []);
}
