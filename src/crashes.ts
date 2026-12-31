/**
 * The graphics card can be taken away while you ride: by an iPad that's short of memory, or a driver that restarts. The 3D
 * view then starts again, as it does if the picture stops for another reason (pulse.ts), or if it can't be built. What
 * happened is kept for Settings to show, as nothing else tells why.
 */
import { levelName, type Quality } from './ride3d/quality';

export interface Crash {
  /** when (ms) */
  at: number;
  /** what the browser said */
  why: string;
  quality: Quality;
  /** how big the scene was drawn (quality.ts) */
  share: number;
  /** about how much of the graphics card's memory it was using, how much of that for the shapes of the scenery, and what it was a minute or two before */
  mb?: number;
  shapesMb?: number;
  beforeMb?: number;
  /** how long since it was begun (s) */
  shownSec?: number;
  /** how large the picture was (px), and in which browser */
  px?: [number, number];
  browser?: string;
  /** how far into a ride (m), and from where that began */
  rodeM?: number;
  from?: string;
  /** nobody was looking at the page */
  away: boolean;
  /** the rest of the ride did without 3D */
  flat?: boolean;
}

export const CRASH_KEY = 'cyclingquest.crash';

/** so many are kept: often one leads to the next */
const KEPT = 5;

/** Keep it, and the last few before it. */
export function saveCrash(c: Crash, storage: Storage | undefined = globalThis.localStorage) {
  try {
    storage?.setItem(CRASH_KEY, JSON.stringify([{ ...c, why: c.why.slice(0, 200) }, ...lastCrashes(storage)].slice(0, KEPT)));
  } catch {
    // storage full or blocked: it's only for looking into
  }
}

/** Those that are kept, the latest first. */
export function lastCrashes(storage: Storage | undefined = globalThis.localStorage): Crash[] {
  try {
    // it used to be one, without a list
    const all: Crash[] = [JSON.parse(storage?.getItem(CRASH_KEY) ?? '[]')].flat();
    // what Medium was called before
    return all.filter((c) => typeof c?.at === 'number' && typeof c.quality === 'string').map((c) => ((c.quality as string) === 'high' ? { ...c, quality: 'medium' } : c));
  } catch {
    return [];
  }
}

/** What an error says. */
export const whatWent = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** once it has stopped twice within this long, less may be the cure (ms) */
const SOON_MS = 15 * 60_000;

/**
 * What to start again with, or null to do without 3D. A tablet also takes the card from pages in the background, however
 * little they use of it. If the picture only `stopped` (pulse.ts), and for the first time in a while, it had been fine as it was.
 */
export function startAgainWith(was: Quality, away: boolean, stopped?: { now: number; before?: number }): Quality | null {
  if (away || (stopped && !(stopped.now - (stopped.before ?? -Infinity) < SOON_MS))) return was;
  return was === 'ultra' ? 'medium' : was === 'medium' ? 'low' : null;
}

/**
 * The world is also built behind Home, before there's a ride (worldAhead.ts). A device that can't take that would lose the
 * page every time the app is opened. So it's written down while it's going on: if that's still there the next time, it went
 * wrong, and it's left to the rides for a day, and for longer each time it happens again.
 */
interface Ahead {
  building?: boolean;
  /** how often it went wrong, and when it last did (ms) */
  failed: number;
  at: number;
}
export const AHEAD_KEY = 'cyclingquest.ahead';
const DAY_MS = 24 * 60 * 60_000;

function ahead(storage: Storage | undefined): Ahead {
  try {
    const a = JSON.parse(storage?.getItem(AHEAD_KEY) ?? 'null');
    if (typeof a?.failed === 'number' && typeof a.at === 'number') return a;
  } catch {
    // whatever it is, it isn't ours
  }
  return { failed: 0, at: 0 };
}
function keepAhead(a: Ahead, storage: Storage | undefined) {
  try {
    storage?.setItem(AHEAD_KEY, JSON.stringify(a));
  } catch {
    // storage full or blocked
  }
}

/** It's going on, or no longer. */
export function noteAhead(building: boolean, storage: Storage | undefined = globalThis.localStorage) {
  const { failed, at, building: was = false } = ahead(storage);
  if (building !== was) keepAhead({ failed, at, ...(building && { building }) }, storage);
}
/** It went wrong. */
export function aheadFailed(now = Date.now(), storage: Storage | undefined = globalThis.localStorage) {
  keepAhead({ failed: ahead(storage).failed + 1, at: now }, storage);
}
/** May it be tried? To be asked once, as the app is opened. */
export function mayBuildAhead(now = Date.now(), storage: Storage | undefined = globalThis.localStorage) {
  if (ahead(storage).building) aheadFailed(now, storage);
  const { failed, at } = ahead(storage);
  return now - at >= failed * DAY_MS;
}

/** A browser and its version, as short as it goes. All of those on an iPad or iPhone are Safari inside, and only some say which one they are. */
export function browserName(agent: string) {
  const [, app] = agent.match(/(Bluefy|WebBLE|CriOS|FxiOS|EdgiOS)/) ?? [];
  // Edge also says it's Chrome
  const [, name, version] = agent.match(/(Edg)\/(\d+)/) ?? agent.match(/(Firefox|Chrome)\/(\d+)/) ?? [];
  const [, safari] = agent.match(/Version\/([\d.]+)/) ?? agent.match(/OS (\d+_\d+)/) ?? [];
  return name ? `${name === 'Edg' ? 'Edge' : name} ${version}` : [app, safari && `Safari ${safari.replace('_', '.')}`].filter(Boolean).join(', ') || agent.slice(-40);
}

/** All there is to know about one, in a line. */
export function crashText({ at, why, quality, share, mb, shapesMb, beforeMb, px, browser, shownSec, rodeM, from, away, flat }: Crash) {
  const when = new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const size = share < 1 ? ` ${Math.round(share * 100)}%` : '';
  const parts = [shapesMb !== undefined && `${shapesMb} of it scenery`, beforeMb !== undefined && `${beforeMb} a minute before`].filter(Boolean);
  const more = [
    px && `${px.join(' × ')} px`,
    mb && `about ${mb} MB${parts.length ? ` (${parts.join(', ')})` : ''}`,
    shownSec !== undefined && `after ${shownSec} s`,
    rodeM !== undefined && `${(rodeM / 1000).toFixed(1)} km from ${from}`,
    browser,
    away && 'in the background',
    flat && 'then without 3D',
  ].filter(Boolean);
  return `${when}: ${[levelName({ quality, share }) + size, ...more].join(', ')}. “${why}”`;
}
