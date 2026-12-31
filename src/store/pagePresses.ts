/**
 * What the Click's buttons do on the page that's open. The page says so itself while it's there. They're for something else
 * during a ride, wherever in the app the rider is, and with a window open over the page (controlSlice.ts).
 */
import { useEffect } from 'react';
import type { ControllerAction } from '../ble/controller';

export type Presses = Partial<Record<ControllerAction, () => void>>;

let page: Presses = {};

/** Do what the page has for it. False if it has nothing. */
export function pressOnPage(a: ControllerAction): boolean {
  const act = page[a];
  act?.();
  return !!act;
}

/** A page's buttons, for as long as it's there. */
export function setPresses(presses: Presses): () => void {
  page = presses;
  return () => {
    // the next page may have its own already
    if (page === presses) page = {};
  };
}

export function usePresses(presses: Presses) {
  // after every render: what they do depends on what the page shows
  useEffect(() => setPresses(presses));
}
