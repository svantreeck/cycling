import { bikeSetupFor, type Upgrade } from '../game/equipment';
import { steadySpeed } from '../game/physics';
import type { Profile } from '../store/persistence';
import { convertSpeed, speedLabel } from '../units';

/** Steady flat-road speed at the rider's FTP on the bike and kit of `level`, in the rider's speed unit. */
export function speedAtFtp(profile: Profile, level: number): number {
  return convertSpeed(steadySpeed(profile.ftp, profile, bikeSetupFor(level)) * 3.6, profile.settings.speedUnit);
}

/** e.g. "+0.8 mph at your FTP (200 W)": what going from level `from` to `to` is worth, same watts. */
export function speedGainText(profile: Profile, from: number, to: number): string {
  const gain = speedAtFtp(profile, to) - speedAtFtp(profile, from);
  return `+${gain.toFixed(1)} ${speedLabel(profile.settings.speedUnit)} at your FTP (${profile.ftp} W)`;
}

export function UpgradeList({ upgrades, detail }: { upgrades: Upgrade[]; detail?: boolean }) {
  if (!upgrades.length) return null;
  return (
    <ul className="upgrades">
      {upgrades.map((u) => (
        <li key={u.name}>
          <span className="upgrade-icon">{u.icon}</span>
          <span>
            <strong>{u.name}</strong>
            {detail && <span className="muted"> · {u.blurb}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
