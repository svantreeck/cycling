/** What the bike upgrades that come with a level are worth: the same watts go faster. */
import { bikeSetupFor } from '../../game/equipment';
import { steadySpeed } from '../../game/physics';
import type { Profile } from '../../store/persistence';
import { convertSpeed, speedLabel } from '../../units';

/** Steady speed on a flat road at the rider's FTP, on the bike and in the kit of `level`, in their unit. */
export function speedAtFtp(p: Profile, level: number): number {
  return convertSpeed(steadySpeed(p.ftp, p, bikeSetupFor(level)) * 3.6, p.settings.speedUnit);
}

/** the bearings are worth a few hundredths: not nothing */
const gained = (by: number) => by.toFixed(by < 0.095 ? 2 : 1);

/** "+0.8 mph at your FTP (200 W)": what going from one level to another is worth. */
export const speedGain = (p: Profile, from: number, to: number) => `+${gained(speedAtFtp(p, to) - speedAtFtp(p, from))} ${speedLabel(p.settings.speedUnit)} at your FTP (${p.ftp} W)`;

/** How fast the rider is at a level, against now: "21.5", "mph at your FTP", "+0.4 for the same 220 W". */
export function speedWords(p: Profile, level: number): [speed: string, unit: string, against: string] {
  const own = p.levels.level;
  const [now, then] = [speedAtFtp(p, own), speedAtFtp(p, level)];
  const more = then - now;
  const against =
    level === own ? 'where you are now' : Math.abs(more) < 0.005 ? 'no more than now' : more > 0 ? `+${gained(more)} for the same ${p.ftp} W` : `you've gained ${gained(-more)} since`;
  return [then.toFixed(1), `${speedLabel(p.settings.speedUnit)} at your FTP`, against];
}
