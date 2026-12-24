import { useEffect, useRef, useState } from 'react';
import { saveBackup, saveUnreadable } from '../saveFile';
import { CLIMB_FEEL_STEPS, GRAPHICS, type Settings } from '../settings';
import { useGame } from '../store/gameStore';
import { unreadableCopy } from '../store/persistence';
import { cmToFtIn, ftInToCm, kgToLb, lbToKg, speedLabel } from '../units';
import { Segmented } from './Segmented';

/** The rider's details, how rides look and feel, and their saved data. */
export function SettingsScreen() {
  return (
    <div>
      <RiderSettings />
      <RideSettings />
      <SaveData />
      <About />
    </div>
  );
}

function RiderSettings() {
  const { profile, updateProfile } = useGame();
  const [ftpInput, setFtpInput] = useState(String(profile.ftp));
  // it changes elsewhere too: a backup imported, or progress reset
  useEffect(() => setFtpInput(String(profile.ftp)), [profile.ftp]);
  return (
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

function SaveData() {
  const { exportJson, importJson, resetProfile, storageSafe } = useGame();
  const fileRef = useRef<HTMLInputElement>(null);
  const oldData = unreadableCopy();
  return (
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
  );
}

function About() {
  return (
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
  );
}
