import type { Controller, ControllerAction } from './controller';
import { ZwiftClickController, type PodInfo } from './zwiftClick';
import type { ZwiftButton } from './zwiftProtocol';

/** Which Zwift Click sides to press: the ones whose buttons the on-screen hints show. */
export interface ClickSides {
  left: boolean;
  right: boolean;
}

export const NO_SIDES: ClickSides = { left: false, right: false };

/**
 * Sides of the connected pods. Pods that are reconnecting still count (they come back on their own); lost ones don't.
 * A single pod that hasn't said which side it is yet is taken to be the right one: setup connects the right side first,
 * and the first button press or lock reply corrects it.
 * With both there, a left side that Zwift has locked doesn't count: it stops after a minute, and the right does it all.
 */
export function clickSides(pods: readonly PodInfo[]): ClickSides {
  const live = pods.filter((p) => p.state === 'connected' || p.state === 'reconnecting');
  if (live.length >= 2) return { left: !live.some(leftLocked), right: true };
  return {
    left: live.some((p) => p.side === 'left'),
    right: live.some((p) => p.side !== 'left'),
  };
}

/** Zwift has locked this left side: it stops about a minute after connecting. */
export const leftLocked = (p: PodInfo) => p.lock === 'locked' && p.side !== 'right';

/** The sides of whatever controller is connected (none, unless it's a Zwift one). */
export const controllerSides = (c: Controller | null) => (c instanceof ZwiftClickController ? clickSides(c.podInfo) : NO_SIDES);

const LEFT_BUTTONS: ReadonlySet<ZwiftButton> = new Set<ZwiftButton>(['left', 'up', 'right', 'down', 'shiftUpLeft', 'shiftDownLeft', 'powerUpLeft', 'onOffLeft']);

export const buttonSide = (b: ZwiftButton): 'left' | 'right' => (LEFT_BUTTONS.has(b) ? 'left' : 'right');

/** The buttons that do each action (see BUTTON_ACTIONS), best first: the one we'd show when both sides are there. */
const BUTTONS_FOR: Partial<Record<ControllerAction | 'undo', ZwiftButton[]>> = {
  shiftUp: ['shiftUpRight'],
  shiftDown: ['b', 'shiftUpLeft'], // B is there for the whole ride: the left side may lock
  harder: ['y', 'up'],
  easier: ['z', 'down'],
  skip: ['right'],
  pause: ['left', 'a'], // A held down
  resume: ['left', 'a'],
  select: ['a'],
  undo: ['a'], // A undoes a skip while undo is on offer
};

/** The Click button to show next to an on-screen control, or null when no connected side has one. */
export function clickButtonFor(action: ControllerAction | 'undo', sides: ClickSides): ZwiftButton | null {
  return BUTTONS_FOR[action]?.find((b) => sides[buttonSide(b)]) ?? null;
}

/** Whether that button has to be held down to do it: A does something else when it's only pressed. */
export const mustHold = (action: ControllerAction | 'undo', button: ZwiftButton) => button === 'a' && (action === 'pause' || action === 'resume');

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
