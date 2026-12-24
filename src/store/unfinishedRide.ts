/**
 * The ride under way, saved every so often: if the browser closes or crashes in the middle of it, the ride so far is put
 * in the history the next time the app opens.
 */
import { packPoints, unpackPoints, type TrackPoint } from '../strava/track';
import type { LiveRide } from './rideSession';

const KEY = 'cyclingquest.unfinished';

export interface UnfinishedRide {
  ride: LiveRide;
  points: TrackPoint[];
  distance: number;
}

export function keepUnfinished({ ride, points, distance }: UnfinishedRide, storage: Storage | undefined = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify({ ride, distance, p: packPoints(points) }));
  } catch {
    // storage is full or off: the rider hears about it when the profile can't be saved either
  }
}

export function dropUnfinished(storage: Storage | undefined = globalThis.localStorage) {
  try {
    storage?.removeItem(KEY);
  } catch {
    // storage is off
  }
}

/** The ride that was cut short, if there is one. */
export function readUnfinished(storage: Storage | undefined = globalThis.localStorage): UnfinishedRide | null {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return null;
    const { ride, distance, p } = JSON.parse(raw);
    if (typeof ride?.startedAt !== 'number' || !Array.isArray(ride.zoneSec) || !Array.isArray(p)) return null;
    return { ride, distance: Number(distance) || 0, points: unpackPoints(p) };
  } catch {
    return null;
  }
}
