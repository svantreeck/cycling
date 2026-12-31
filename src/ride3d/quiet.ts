/**
 * While the rider is on Home or another page, the app gets ready for the next ride, which nobody is waiting for yet
 * (worldAhead.ts). Everything else goes first then: whatever the rider does, and the pictures of them that are still to come.
 */
import { breathe } from './steps';

/** after a touch, a key or some scrolling the page has this long to itself (ms) */
const QUIET_MS = 400;

let touched = -Infinity;
if (typeof window !== 'undefined') for (const what of ['pointerdown', 'pointerup', 'keydown', 'wheel', 'scroll']) window.addEventListener(what, () => (touched = performance.now()), { capture: true, passive: true });

const others = new Set<() => boolean>();
/** Whoever has something to do that goes first says so whenever they're asked. */
export const goesFirst = (busy: () => boolean) => others.add(busy);

/**
 * Resolves once there's time: right after a refresh of the screen, so that what has changed on the page is always seen
 * first. With a message alone (steps.ts) Safari may not get round to that for a few tenths of a second. If someone is
 * waiting by now, there's a `hurry`.
 */
export async function quiet(hurry = () => false) {
  do await new Promise(requestAnimationFrame);
  while (!hurry() && (performance.now() - touched < QUIET_MS || [...others].some((busy) => busy())));
  await breathe();
}
