import { riddenName } from '../game/challenges';
import { saveFile } from '../saveFile';
import { buildTcx } from './tcx';
import { loadTrack } from './track';

/** Strava's manual upload page (works on free accounts). */
export const STRAVA_UPLOAD_URL = 'https://www.strava.com/upload/select';

/** What an export says about a ride. */
interface FinishedRide {
  id: string;
  startedAt: number;
  avgPower: number;
  kj: number;
  tss?: number;
  xpEarned: number;
  challenges: { id: string; passed: boolean }[];
}

/** Activity title: the main workout ridden, if any. */
export function rideTitle(r: FinishedRide): string {
  const done = r.challenges.filter((c) => c.passed).map((c) => riddenName(c.id)).filter(Boolean);
  return done.length ? `Cadence Quest: ${done.join(' + ')}` : 'Cadence Quest ride';
}

export function rideNotes(r: FinishedRide): string {
  const parts = [`${r.avgPower} W avg`, `${r.kj} kJ`];
  if (r.tss != null) parts.push(`TSS ${r.tss}`);
  parts.push(`+${r.xpEarned} XP`);
  return `${parts.join(' · ')}. Ridden in Cadence Quest.`;
}

export const rideFileName = (r: FinishedRide) => {
  const d = new Date(r.startedAt);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `cadence-quest-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.tcx`;
};

/** The ride as a TCX document, or null if its track wasn't kept (older rides, or pushed out by newer ones). */
export function rideTcx(r: FinishedRide): string | null {
  const track = loadTrack(r.id);
  if (!track || !track.points.length) return null;
  return buildTcx(track, { kj: r.kj, notes: `${rideTitle(r)}. ${rideNotes(r)}` });
}

/** Save the ride's TCX file. False when its track is no longer stored. */
export async function exportRide(r: FinishedRide): Promise<boolean> {
  const tcx = rideTcx(r);
  if (!tcx) return false;
  await saveFile(new File([tcx], rideFileName(r), { type: 'application/vnd.garmin.tcx+xml' }), rideTitle(r));
  return true;
}
