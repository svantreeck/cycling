import { useEffect, useRef, useState } from 'react';
import { AVATAR_TIERS, unlockedKitColors } from '../game/avatarTiers';
import { useGame } from '../store/gameStore';
import { cmToFtIn, ftInToCm, kgToLb, lbToKg, speedLabel } from '../units';
import { roman } from '../game/challenges';
import { GOALS } from '../game/coach';
import { Avatar } from './Avatar';
import { speedAtFtp, UpgradeList } from './BikeUpgrades';
import { upgradesAt } from '../game/equipment';
import { PlanSetup } from './PlanSetup';
import { StatsPanel } from './StatsPanel';
import { fmtClock, ZoneDistribution } from './RideHUD';
import { RideExport } from './RideExport';

export function ProfileScreen() {
  const { profile, updateProfile, exportJson, importJson, resetProfile } = useGame();
  const [ftpInput, setFtpInput] = useState(String(profile.ftp));
  const fileRef = useRef<HTMLInputElement>(null);
  const [editingPlan, setEditingPlan] = useState(false);
  const level = profile.levels.level;
  const colors = unlockedKitColors(level);

  const download = () => {
    const blob = new Blob([exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cadence-quest-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="profile">
      <div className="card">
        <h3>Rider</h3>
        <label>
          Name
          <input value={profile.name} onChange={(e) => updateProfile({ name: e.target.value })} />
        </label>
        <label>
          FTP (watts)
          <div className="row">
            <input type="number" min={50} max={600} value={ftpInput} onChange={(e) => setFtpInput(e.target.value)} />
            <button
              className="btn"
              disabled={!(+ftpInput >= 50 && +ftpInput <= 600) || +ftpInput === profile.ftp}
              onClick={() => updateProfile({ ftp: Math.round(+ftpInput) })}
            >
              Save
            </button>
          </div>
          <span className="muted small">
            {(profile.ftp / profile.weightKg).toFixed(1)} W/kg. Don't know your FTP? Take the Ramp Test.
          </span>
        </label>
        <BodyFields />
        <div className="setting">
          Speed units
          <div className="segmented" role="radiogroup" aria-label="Speed units">
            {(['kmh', 'mph'] as const).map((u) => (
              <button
                key={u}
                role="radio"
                aria-checked={profile.settings.speedUnit === u}
                className={profile.settings.speedUnit === u ? 'active' : ''}
                onClick={() => updateProfile({ settings: { ...profile.settings, speedUnit: u } })}
              >
                {speedLabel(u)}
              </button>
            ))}
          </div>
        </div>
        <div>
          Kit colour
          <div className="swatches">
            {colors.map((c) => (
              <button
                key={c}
                className={`swatch ${profile.cosmetics.kitColor === c ? 'selected' : ''}`}
                style={{ background: c }}
                onClick={() => updateProfile({ cosmetics: { ...profile.cosmetics, kitColor: c } })}
                aria-label={`kit colour ${c}`}
              />
            ))}
          </div>
        </div>
        <div className="muted small">
          Lifetime XP {Math.floor(profile.levels.totalXp).toLocaleString()} · Rank {profile.promotions.length ? roman(profile.promotions.length) : '–'} ({profile.promotions.length} training block{profile.promotions.length === 1 ? '' : 's'} completed)
        </div>
      </div>

      <div className="card">
        <h3>Fitness stats</h3>
        <p className="muted small">Every ride adds to the systems it trains, based on your time in each power zone. Stats never go down.</p>
        <StatsPanel />
      </div>

      <div className="card">
        <h3>Training plan</h3>
        <p className="muted small">
          {profile.plan
            ? `${GOALS[profile.plan.goal].name} · ${profile.plan.minutesByDay.filter((m) => m > 0).length} riding days a week`
            : 'No plan yet. The coach uses sensible defaults until you set one.'}
        </p>
        <button className="btn" onClick={() => setEditingPlan(true)}>
          {profile.plan ? 'Edit plan' : 'Set up my plan'}
        </button>
        {editingPlan && <PlanSetup onClose={() => setEditingPlan(false)} />}
      </div>

      <div className="card">
        <h3>Avatar tiers</h3>
        <p className="muted small">
          Each tier upgrades your bike and kit, so the same watts go faster. At your FTP ({profile.ftp} W) you ride{' '}
          <strong>
            {speedAtFtp(profile, level).toFixed(1)} {speedLabel(profile.settings.speedUnit)}
          </strong>
          {level < AVATAR_TIERS[AVATAR_TIERS.length - 1].minLevel &&
            `; fully upgraded, ${speedAtFtp(profile, AVATAR_TIERS[AVATAR_TIERS.length - 1].minLevel).toFixed(1)} ${speedLabel(profile.settings.speedUnit)}`}
          .
        </p>
        <div className="tier-gallery">
          {AVATAR_TIERS.map((t) => {
            const unlocked = level >= t.minLevel;
            return (
              <div key={t.title} className={`tier-card ${unlocked ? '' : 'locked'}`}>
                <Avatar level={t.minLevel} kitColor={unlocked ? profile.cosmetics.kitColor : '#555'} width={150} />
                <div className="tier-title">
                  {unlocked ? '' : '🔒 '}
                  {t.title}
                </div>
                <div className="muted small">Level {t.minLevel}+</div>
                {t.minLevel === 1 ? (
                  <div className="muted small">Baggy kit, sitting up, a dry chain</div>
                ) : (
                  <UpgradeList upgrades={upgradesAt(t.minLevel)} />
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <h3>Ride history</h3>
        <p className="muted small">The last few rides keep a second-by-second file you can upload to Strava or other training sites.</p>
        {profile.rides.length === 0 ? (
          <p className="muted">No rides yet.</p>
        ) : (
          <table className="history">
            <thead>
              <tr>
                <th>Date</th>
                <th>Time</th>
                <th>Avg</th>
                <th>kJ</th>
                <th>XP</th>
                <th>Zones</th>
                <th>File</th>
              </tr>
            </thead>
            <tbody>
              {[...profile.rides].reverse().slice(0, 30).map((r) => (
                <tr key={r.id}>
                  <td>{new Date(r.startedAt).toLocaleDateString()}</td>
                  <td>{fmtClock(r.durationSec)}</td>
                  <td>{r.avgPower} W</td>
                  <td>{r.kj}</td>
                  <td>+{r.xpEarned}</td>
                  <td style={{ width: 160 }}>
                    <ZoneDistribution zoneSec={r.zoneSec} />
                  </td>
                  <td>
                    <RideExport ride={r} compact />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3>About</h3>
        <p className="muted small">
          Cadence Quest is a free, open-source hobby project (
          <a href="https://github.com/svantreeck/cycling" target="_blank" rel="noreferrer">
            source on GitHub
          </a>
          , BSD 3-Clause license). It is not affiliated with or endorsed by Zwift, Wahoo, Strava or any other company
          mentioned; their names are used only to say which devices and services it works with. Training guidance here is
          general information, not medical advice: check with a doctor before starting hard training.
        </p>
      </div>

      <div className="card">
        <h3>Save data</h3>
        <p className="muted small">
          Progress is saved in this browser's local storage. Clearing your browser data deletes it, so export a backup now and then.
        </p>
        <div className="row">
          <button className="btn" onClick={download}>
            Export backup
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Import backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) importJson(await f.text());
              e.target.value = '';
            }}
          />
          <button
            className="btn danger"
            onClick={() => {
              if (confirm('Reset all progress? This cannot be undone.')) resetProfile();
            }}
          >
            Reset progress
          </button>
        </div>
      </div>
    </div>
  );
}

/** Height and weight, in feet/inches and pounds or centimetres and kilograms. Saved as you type valid values. */
function BodyFields() {
  const { profile, updateProfile } = useGame();
  const metric = profile.settings.bodyUnit === 'metric';
  const { ft, inch } = cmToFtIn(profile.heightCm);
  const shown = metric
    ? { a: String(Math.round(profile.heightCm)), b: '', w: String(Math.round(profile.weightKg)) }
    : { a: String(ft), b: String(inch), w: String(Math.round(kgToLb(profile.weightKg))) };
  const [draft, setDraft] = useState(shown);
  // Re-sync when the units switch or the profile changes elsewhere (e.g. an import).
  useEffect(() => setDraft(shown), [metric, profile.heightCm, profile.weightKg]);

  const commit = (next: typeof draft) => {
    setDraft(next);
    // An empty box isn't a value yet (the rider is mid-edit): save nothing from it.
    const heightCm = next.a === '' || (!metric && next.b === '') ? NaN : metric ? +next.a : ftInToCm(+next.a, +next.b);
    const weightKg = next.w === '' ? NaN : metric ? +next.w : lbToKg(+next.w);
    const ok = (n: number, lo: number, hi: number) => Number.isFinite(n) && n >= lo && n <= hi;
    const patch: { heightCm?: number; weightKg?: number } = {};
    if (ok(heightCm, 120, 230) && (metric || ok(+next.b, 0, 11))) patch.heightCm = heightCm;
    if (ok(weightKg, 30, 200)) patch.weightKg = weightKg;
    // Only save what changed: re-deriving from rounded inputs would otherwise nudge the stored value.
    if (patch.heightCm != null && Math.abs(patch.heightCm - profile.heightCm) < (metric ? 0.5 : 1.27)) delete patch.heightCm;
    if (patch.weightKg != null && Math.abs(patch.weightKg - profile.weightKg) < (metric ? 0.5 : 0.23)) delete patch.weightKg;
    if (Object.keys(patch).length) updateProfile(patch);
  };
  const field = (key: keyof typeof draft, unit: string, min: number, max: number, label: string) => (
    <span className="body-field">
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        aria-label={label}
        value={draft[key]}
        onChange={(e) => commit({ ...draft, [key]: e.target.value })}
        onBlur={() => setDraft(shown)}
      />
      <span className="unit">{unit}</span>
    </span>
  );

  return (
    <div className="setting body">
      <div>
        Height &amp; weight
        <div className="muted small">Sets your speed: heavier riders carry more momentum, bigger riders push more air.</div>
      </div>
      <div className="body-row">
        {metric ? field('a', 'cm', 120, 230, 'Height in centimetres') : (
          <>
            {field('a', 'ft', 4, 7, 'Height, feet')}
            {field('b', 'in', 0, 11, 'Height, inches')}
          </>
        )}
        {field('w', metric ? 'kg' : 'lb', metric ? 30 : 66, metric ? 200 : 440, metric ? 'Weight in kilograms' : 'Weight in pounds')}
        <div className="segmented" role="radiogroup" aria-label="Height and weight units">
          {(['imperial', 'metric'] as const).map((u) => (
            <button
              key={u}
              role="radio"
              aria-checked={profile.settings.bodyUnit === u}
              className={profile.settings.bodyUnit === u ? 'active' : ''}
              onClick={() => updateProfile({ settings: { ...profile.settings, bodyUnit: u } })}
            >
              {u === 'imperial' ? 'ft · lb' : 'cm · kg'}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
