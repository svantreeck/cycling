/**
 * The graphics card can be taken away while you ride: by an iPad that's short of memory, or a driver that restarts. The 3D
 * view then starts again, as it does if the picture stops for another reason (pulse.ts), and what happened is kept for Settings to show, as nothing else tells why.
 */
import type { Quality } from './ride3d/quality';

export interface Crash {
  /** when (ms) */
  at: number;
  by: 'WebGPU' | 'WebGL';
  /** what the browser said */
  why: string;
  quality: Quality;
  /** how big the scene was drawn (quality.ts) */
  share: number;
  /** about how much of the graphics card's memory it was using */
  mb: number;
  /** how long since the 3D view was there (s) */
  shownSec: number;
  /** nobody was looking at the page */
  away: boolean;
}

export const CRASH_KEY = 'cyclingquest.crash';

/** Keep the last one. */
export function saveCrash(c: Crash, storage: Storage | undefined = globalThis.localStorage) {
  try {
    storage?.setItem(CRASH_KEY, JSON.stringify(c));
  } catch {
    // storage full or blocked: it's only for looking into
  }
}

export function lastCrash(storage: Storage | undefined = globalThis.localStorage): Crash | null {
  try {
    const c = JSON.parse(storage?.getItem(CRASH_KEY) ?? 'null');
    return typeof c?.at === 'number' && typeof c.quality === 'string' ? c : null;
  } catch {
    return null;
  }
}

/** once it has stopped twice within this long, less may be the cure (ms) */
const SOON_MS = 15 * 60_000;

/**
 * What to start again with, or null to do without 3D. A tablet also takes the card from pages in the background, however
 * little they use of it. If the picture only `stopped` (pulse.ts), and for the first time in a while, it had been fine as it was.
 */
export function startAgainWith(was: Quality, away: boolean, stopped?: { now: number; before?: number }): Quality | null {
  if (away || (stopped && !(stopped.now - (stopped.before ?? -Infinity) < SOON_MS))) return was;
  return was === 'ultra' ? 'high' : was === 'high' ? 'low' : null;
}

export const LEVEL: Record<Quality, string> = { ultra: 'Ultra', high: 'High', low: 'Low' };

/** All there is to know about one, in a line. */
export function crashText({ at, by, why, quality, share, mb, shownSec, away }: Crash) {
  const when = new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const size = share < 1 ? ` ${Math.round(share * 100)}%` : '';
  return `${when}: ${LEVEL[quality]}${size}, ${by}, about ${mb} MB, after ${shownSec} s${away ? ', in the background' : ''}. “${why}”`;
}
