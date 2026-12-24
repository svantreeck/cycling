import { ACHIEVEMENTS, type Achievement } from '../game/achievements';
import { prizeOf } from '../game/look';
import { useGame } from '../store/gameStore';
import { convertDistance, convertHeight, distanceLabel, heightLabel, type SpeedUnit } from '../units';

/** "42 of 100 mi", in the rider's units. Rounded down, so it never says it's done before it is. */
export function progressText(a: Achievement, have: number, unit: SpeedUnit): string {
  const [n, label] =
    a.unit === 'distance' ? [(x: number) => convertDistance(x, unit), distanceLabel(unit)] : a.unit === 'height' ? [(x: number) => convertHeight(x, unit), heightLabel(unit)] : [(x: number) => x, a.unit];
  const shown = (x: number) => Math.floor(n(x) + 1e-6).toLocaleString();
  return `${shown(Math.min(have, a.need))} of ${Math.round(n(a.need)).toLocaleString()}${label === '%' ? '' : ' '}${label}`;
}

/** What an achievement brings, by name: "Gold" alone wouldn't say it's a chain. */
export function prizeName(a: Achievement): string {
  const [{ slot, option }] = prizeOf(a.id);
  const what = { paint: 'frame paint', tape: 'bar tape', chain: 'chain' }[slot as string];
  return what ? `${option.name} ${what}` : option.name;
}

/** The feats that earn something to wear, and how far along each one is. */
export function Achievements() {
  const profile = useGame((s) => s.profile);
  const now = Date.now();
  return (
    <div className="card">
      <h3>Achievements</h3>
      <p className="muted small">Each one brings something for your garage. Rides on the simulator don't count.</p>
      <div className="feats">
        {ACHIEVEMENTS.map((a) => {
          const at = profile.achievements[a.id];
          const have = a.have(profile, now);
          return (
            <div key={a.id} className={`feat ${at ? 'done' : ''}`}>
              <span className="feat-icon">{a.icon}</span>
              <div className="feat-body">
                <strong>{a.name}</strong>
                <div className="muted small">{a.how}</div>
                <div className="small feat-prize">
                  {at ? '✓ ' : ''}
                  {prizeName(a)}
                </div>
                {at ? (
                  <div className="muted small">Earned {new Date(at).toLocaleDateString()}</div>
                ) : (
                  <>
                    <div className="feat-track">
                      <div style={{ width: `${Math.min(100, (have / a.need) * 100)}%` }} />
                    </div>
                    <div className="muted small">{a.need === 1 ? 'Not yet' : progressText(a, have, profile.settings.speedUnit)}</div>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
