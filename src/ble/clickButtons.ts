import type { Controller, ControllerAction } from './controller';
import { ZwiftClickController, type PodInfo } from './zwiftClick';
import type { ZwiftButton } from './zwiftProtocol';

/** Which Zwift Click sides can press buttons right now. */
export interface ClickSides {
  left: boolean;
  right: boolean;
}

export const NO_SIDES: ClickSides = { left: false, right: false };

/**
 * Sides of the connected pods. Pods that are reconnecting still count (they come back on their own); lost ones don't.
 * A single pod that hasn't said which side it is yet is taken to be the right one: setup connects the right side first,
 * and the first button press or lock reply corrects it.
 */
export function clickSides(pods: readonly PodInfo[]): ClickSides {
  const live = pods.filter((p) => p.state === 'connected' || p.state === 'reconnecting');
  if (live.length >= 2) return { left: true, right: true };
  return {
    left: live.some((p) => p.side === 'left'),
    right: live.some((p) => p.side !== 'left'),
  };
}

/** The sides of whatever controller is connected (none, unless it's a Zwift one). */
export const controllerSides = (c: Controller | null) => (c instanceof ZwiftClickController ? clickSides(c.podInfo) : NO_SIDES);

const LEFT_BUTTONS: ReadonlySet<ZwiftButton> = new Set<ZwiftButton>(['left', 'up', 'right', 'down', 'shiftUpLeft', 'shiftDownLeft', 'powerUpLeft', 'onOffLeft']);

export const buttonSide = (b: ZwiftButton): 'left' | 'right' => (LEFT_BUTTONS.has(b) ? 'left' : 'right');

/** The buttons that do each action (see BUTTON_ACTIONS), best first: the one we'd show when both sides are there. */
const BUTTONS_FOR: Partial<Record<ControllerAction | 'undo', ZwiftButton[]>> = {
  shiftUp: ['shiftUpRight'],
  shiftDown: ['shiftUpLeft', 'b'],
  harder: ['y', 'up'],
  easier: ['z', 'down'],
  skip: ['right'],
  pause: ['left'],
  resume: ['left'],
  select: ['a'],
  undo: ['a'], // A undoes a skip while undo is on offer
};

/** The Click button to show next to an on-screen control, or null when no connected side has one. */
export function clickButtonFor(action: ControllerAction | 'undo', sides: ClickSides): ZwiftButton | null {
  return BUTTONS_FOR[action]?.find((b) => sides[buttonSide(b)]) ?? null;
}

/** What's printed on each button, as drawn in the on-screen hints. */
export const BUTTON_GLYPH: Partial<Record<ZwiftButton, string>> = {
  shiftUpRight: '+',
  shiftUpLeft: '−',
  a: 'A',
  b: 'B',
  y: 'Y',
  z: 'Z',
  up: '▲',
  down: '▼',
  left: '◀',
  right: '▶',
};
