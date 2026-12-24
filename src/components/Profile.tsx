import { useEffect, useRef, useState } from 'react';
import { AVATAR_TIERS, unlockedKitColors } from '../game/avatarTiers';
import { MAX_LEVEL, STAR_XP } from '../game/xp';
import { saveBackup, saveUnreadable } from '../saveFile';
import { useGame } from '../store/gameStore';
import { CLIMB_FEEL_STEPS, GRAPHICS, type Settings } from '../settings';
import { unreadableCopy } from '../store/persistence';
import { clock, cmToFtIn, ftInToCm, kgToLb, lbToKg, speedLabel } from '../units';
import { roman } from '../game/challenges';
import { GOALS } from '../game/coach';
import { Avatar } from './Avatar';
import { speedAtFtp, UpgradeLadder } from './BikeUpgrades';
import { FULLY_UPGRADED } from '../game/equipment';
import { PlanSetup } from './PlanSetup';
import { StatsPanel } from './StatsPanel';
import { ZoneDistribution } from './RideSummary';
import { RideExport } from './RideExport';
import { dist, segClock } from './ride/parts';
import { getRoute, ROUTE_IDS } from '../game/routes';
import { SEGMENT_KINDS, segmentTimes, type Segment } from '../game/segments';

type ProfileTab = 'rider' | 'training' | 'rides' | 'settings';
const PROFILE_TABS: { id: ProfileTab; label: string }[] = [
  { id: 'rider', label: 'Rider' },
  { id: 'training', label: 'Training' },
  { id: 'rides', label: 'Rides' },
  { id: 'settings', label: 'Settings' },
];
/** the last title that changes how the rider looks; the ones after it are shown without a picture */
const LAST_LOOK = Math.max(...AVATAR_TIERS.filter((t) => t.unlocks.length).map((t) => t.minLevel));
/** the tab last shown, so coming back to Profile in the same session lands where you were */
let lastTab: ProfileTab = 'rider';

export function ProfileScreen() {
  const { profile, updateProfile, exportJson, importJson, resetProfile, storageSafe } = useGame();
  const [tab, setTab] = useState<ProfileTab>(lastTab);
  const pickTab = (t: ProfileTab) => {
    lastTab = t;
    setTab(t);
  };
  const [ftpInput, setFtpInput] = useState(String(profile.ftp));
  // it changes elsewhere too: a backup imported, or progress reset
  useEffect(() => setFtpInput(String(profile.ftp)), [profile.ftp]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [editingPlan, setEditingPlan] = useState(false);
  const level = profile.levels.level;
  const colors = unlockedKitColors(level);
  const oldData = tab === 'settings' ? unreadableCopy() : null;

  return (
    <div className="profile">
      <div className="profile-tabs segmented" role="tablist" aria-label="Profile sections">
        {PROFILE_TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'active' : ''} onClick={() => pickTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'rider' && (
        <>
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
            <div>
              Kit color
              <div className="swatches">
                {colors.map((c) => (
                  <button
                    key={c}
                    className={`swatch ${profile.cosmetics.kitColor === c ? 'selected' : ''}`}
                    style={{ background: c }}
                    onClick={() => updateProfile({ cosmetics: { ...profile.cosmetics, kitColor: c } })}
                    aria-label={`kit color ${c}`}
                  />
                ))}
              </div>
            </div>
            <div className="muted small">
              Lifetime XP {Math.floor(profile.levels.totalXp).toLocaleString()} · Rank {profile.promotions.length ? roman(profile.promotions.length) : '–'} ({profile.promotions.length} training block{profile.promotions.length === 1 ? '' : 's'} completed)
            </div>
          </div>

          <div className="card">
            <h3>Bike upgrades</h3>
            <p className="muted small">
              Each upgrade makes the same watts go faster. At your FTP ({profile.ftp} W) you ride{' '}
              <strong>
                {speedAtFtp(profile, level).toFixed(1)} {speedLabel(profile.settings.speedUnit)}
              </strong>
              {level < FULLY_UPGRADED && `; fully upgraded, ${speedAtFtp(profile, FULLY_UPGRADED).toFixed(1)} ${speedLabel(profile.settings.speedUnit)}`}.
            </p>
            <UpgradeLadder level={level} />
          </div>

          <div className="card">
            <h3>Titles</h3>
            <div className="tier-gallery">
              {AVATAR_TIERS.filter((t) => t.minLevel <= LAST_LOOK).map((t) => {
                const unlocked = level >= t.minLevel;
                return (
                  <div key={t.title} className={`tier-card ${unlocked ? '' : 'locked'}`}>
                    <Avatar level={t.minLevel} kitColor={unlocked ? profile.cosmetics.kitColor : '#555'} width={150} />
                    <div className="tier-title">
                      {unlocked ? '' : '🔒 '}
                      {t.title}
                    </div>
                    <div className="muted small">Level {t.minLevel}+</div>
                  </div>
                );
              })}
            </div>
            <p className="muted small">And for the long haul:</p>
            <div className="tier-gallery">
              {AVATAR_TIERS.filter((t) => t.minLevel > LAST_LOOK).map((t) => (
                <div key={t.title} className="tier-card">
                  <div className="tier-title">
                    {level >= t.minLevel ? '' : '🔒 '}
                    {t.title}
                  </div>
                  <div className="muted small">{t.minLevel === MAX_LEVEL ? `Level ${t.minLevel}, then a star every ${STAR_XP.toLocaleString()} XP` : `Level ${t.minLevel}+`}</div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {tab === 'training' && (
        <>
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
            <h3>Fitness stats</h3>
            <p className="muted small">Every ride adds to the systems it trains, based on your time in each power zone. Stats never go down.</p>
            <StatsPanel />
          </div>
        </>
      )}

      {tab === 'rides' && (
        <>
          <BestTimes />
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
                      <td>{clock(r.durationSec)}</td>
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
        </>
      )}

      {tab === 'settings' && (
        <>
          <RideSettings />

          <div className="card">
            <h3>Save data</h3>
            <p className="muted small">
              Progress is saved in this browser's local storage. Clearing your browser data deletes it, so export a backup now and then.{' '}
              {storageSafe ? 'The browser has agreed not to clear it by itself.' : 'The browser may also clear it by itself, for example when the device runs low on space.'}
            </p>
            <div className="row">
              <button className="btn" onClick={() => void saveBackup(exportJson())}>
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
              {oldData && (
                <button className="btn" onClick={() => void saveUnreadable(oldData)}>
                  Save unreadable old data
                </button>
              )}
            </div>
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
        </>
      )}
    </div>
  );
}

/** Height and weight, in feet/inches and pounds or centimeters and kilograms. Saved as you type valid values. */
export function BodyFields() {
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
        {metric ? field('a', 'cm', 120, 230, 'Height in centimeters') : (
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

/** A row of choices where one is picked, styled as a gold segmented control. */
export function Segmented<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: { value: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} role="radio" aria-checked={value === o.value} className={value === o.value ? 'active' : ''} onClick={() => onPick(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** How riding looks and feels: units, how steep climbs feel on the trainer, 3D quality and sky. */
function RideSettings() {
  const { profile, updateProfile } = useGame();
  const set = (patch: Partial<Settings>) => updateProfile({ settings: { ...profile.settings, ...patch } });
  const { speedUnit, climbFeel, graphics, sky, ghost, fps } = profile.settings;
  return (
    <div className="card ride-settings">
      <h3>Ride settings</h3>
      <div className="setting">
        Speed units
        <div>
          <Segmented label="Speed units" value={speedUnit} options={(['kmh', 'mph'] as const).map((u) => ({ value: u, label: speedLabel(u) }))} onPick={(u) => set({ speedUnit: u })} />
        </div>
      </div>
      <div className="setting">
        Climb feel
        <div className="muted small">
          How much of a road's gradient your trainer gives you when you're shifting (Sim mode). At {Math.round(climbFeel * 100)}%, a 10% climb feels like {+(climbFeel * 10).toFixed(1)}%.
          ERG workouts hold your target watts on any hill.
        </div>
        <div>
          <Segmented label="Climb feel" value={climbFeel} options={CLIMB_FEEL_STEPS.map((f) => ({ value: f, label: `${f * 100}%` }))} onPick={(f) => set({ climbFeel: f })} />
        </div>
      </div>
      <div className="setting">
        Ghost rider
        <div className="muted small">A see-through rider sets the pace of your best time: on climbs and sprints, and around the lap between them.</div>
        <div>
          <Segmented label="Ghost rider" value={ghost ? 'on' : 'off'} options={[{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} onPick={(g) => set({ ghost: g === 'on' })} />
        </div>
      </div>
      <div className="setting">
        Graphics
        <div className="muted small">Auto starts on Ultra and eases off if your device can't keep up. The others stay as you set them: Low saves battery on older tablets, High adds shadows, grass and moving clouds, and Ultra adds glowing lights, softer shade and mirrored water.</div>
        <div>
          <Segmented label="Graphics" value={graphics} options={GRAPHICS.map((g) => ({ value: g, label: g[0].toUpperCase() + g.slice(1) }))} onPick={(g) => set({ graphics: g })} />
        </div>
      </div>
      <div className="setting">
        Frame rate
        <div className="muted small">Shows how many frames a second the 3D view is drawing as you ride, with the average and the slowest 1% for the whole ride. It never draws more than 100, to save power: full speed is 60 on a 60 or 120 Hz screen, and 72 on a 144 Hz one.</div>
        <div>
          <Segmented label="Frame rate" value={fps ? 'on' : 'off'} options={[{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} onPick={(f) => set({ fps: f === 'on' })} />
        </div>
      </div>
      <div className="setting">
        Sky
        <div>
          <Segmented label="Sky" value={sky} options={[{ value: 'dusk', label: 'Dusk' }, { value: 'day', label: 'Day' }]} onPick={(k) => set({ sky: k })} />
        </div>
      </div>
    </div>
  );
}

/** Your best time on every climb and sprint, and for a whole lap, route by route. */
function BestTimes() {
  return (
    <div className="card best-times">
      <h3>Best times</h3>
      <p className="muted small">Climbs and hills count from the start arch to the top, sprints from the green banner to the line, and laps from the start line around to it again, stops included. Beat a best for bonus XP. Your three fastest times are kept.</p>
      {ROUTE_IDS.map((id) => {
        const route = getRoute(id);
        return (
          <div key={id} className="best-route">
            <div className="best-route-name">
              <span className="kicker">{route.region}</span> <strong>{route.name}</strong>
            </div>
            <table className="history">
              <tbody>
                {[...route.segments, route.lap].map((s) => (
                  <SegmentRows key={s.id} seg={s} />
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}

/** One climb, sprint or lap: its best time, opening to your fastest few, each of which can be deleted. */
function SegmentRows({ seg }: { seg: Segment }) {
  const profile = useGame((s) => s.profile);
  const deleteSegmentTime = useGame((s) => s.deleteSegmentTime);
  const [open, setOpen] = useState(false);
  const rec = profile.segments[seg.id];
  const times = segmentTimes(rec);
  const day = (at?: number) => (at ? new Date(at).toLocaleDateString() : '');
  return (
    <>
      <tr>
        <td>
          {SEGMENT_KINDS[seg.kind].icon} {seg.name}
        </td>
        <td className="muted best-extra">{dist(seg.endM - seg.startM, profile.settings.speedUnit)}</td>
        <td>
          <strong>{times.length ? segClock(times[0].sec, seg.kind) : '—'}</strong>
        </td>
        <td className="muted small">{times.length ? day(times[0].at) : rec?.count ? '' : 'not ridden yet'}</td>
        <td className="muted small best-extra">{rec?.count ? `${rec.count}×` : ''}</td>
        <td>
          {times.length > 0 && (
            <button className="btn small ghost" aria-expanded={open} aria-label={`${seg.name}: your fastest times`} onClick={() => setOpen(!open)}>
              {open ? '▴' : '▾'}
            </button>
          )}
        </td>
      </tr>
      {open &&
        times.map((t, i) => (
          <tr key={`${t.at}-${t.sec}`} className="best-time">
            <td className="muted">{['Best', '2nd', '3rd'][i]}</td>
            <td className="best-extra" />
            <td>{segClock(t.sec, seg.kind)}</td>
            <td className="muted small">{day(t.at)}</td>
            <td className="best-extra" />
            <td>
              <button
                className="btn small danger"
                aria-label={`Delete ${segClock(t.sec, seg.kind)} on ${seg.name}`}
                onClick={() => {
                  const after = i > 0 ? '' : times[1] ? ` ${segClock(times[1].sec, seg.kind)} becomes your best.` : ' You will have no time here.';
                  if (confirm(`Delete ${segClock(t.sec, seg.kind)} on ${seg.name}?${after} Your XP and ride history stay. This cannot be undone.`)) deleteSegmentTime(seg.id, i);
                }}
              >
                Delete
              </button>
            </td>
          </tr>
        ))}
    </>
  );
}
