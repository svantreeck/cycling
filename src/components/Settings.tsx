import { useEffect, useRef, useState } from 'react';
import { crashText, lastCrash } from '../crashes';
import { saveBackup, saveUnreadable } from '../saveFile';
import { isIOS } from '../device';
import { CLIMB_FEEL_STEPS, GRAPHICS, PICTURES, pictureOf, type Picture, type Settings } from '../settings';
import { useGame } from '../store/gameStore';
import { unreadableCopy } from '../store/persistence';
import { speedLabel } from '../units';
import { BodyFields } from './BodyFields';
import { Segmented } from './Segmented';

const PICTURE_NAMES: Record<Picture, string> = { sharp: 'Full', smooth: 'Full, smooth', sharp77: '77%', smooth77: '77%, smooth' };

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

/** How riding looks and feels: units, how steep climbs feel on the trainer, 3D quality and sky. */
function RideSettings() {
  const { profile, updateProfile } = useGame();
  const set = (patch: Partial<Settings>) => updateProfile({ settings: { ...profile.settings, ...patch } });
  const { speedUnit, climbFeel, graphics, sky, ghost, fps } = profile.settings;
  const crash = lastCrash();
  return (
    <div className="card ride-settings">
      <h3>Ride settings</h3>
      <div className="setting">
        Speed units
        <div>
          <Segmented label="Speed units" value={speedUnit} options={(['mph', 'kmh'] as const).map((u) => ({ value: u, label: speedLabel(u) }))} onPick={(u) => set({ speedUnit: u })} />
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
      {(graphics === 'ultra' || graphics === 'auto') && isIOS() && (
        <div className="setting">
          Picture
          <div className="muted small">Smooth softens jagged edges, such as on far-off bends. At 77% the scene is drawn smaller and then sharpened up to full size, which is less work for the graphics. You can switch during a ride.</div>
          <div>
            <Segmented label="Picture" value={pictureOf(profile.settings)} options={PICTURES.map((p) => ({ value: p, label: PICTURE_NAMES[p] }))} onPick={(p) => set({ picture: p })} />
          </div>
        </div>
      )}
      <div className="setting">
        Frame rate
        <div className="muted small">Shows how many frames a second the 3D view is drawing as you ride, with the average and the slowest 1% for the whole ride, and how long each takes the app and the graphics card. {isIOS() ? 'Full speed is 60.' : 'Full speed is up to 120: 60 on a 60 Hz screen, 72 on a 144 Hz one, and 120 on 120 or 240 Hz. If your graphics can\'t keep that up evenly, it draws fewer.'}</div>
        <div>
          <Segmented label="Frame rate" value={fps ? 'on' : 'off'} options={[{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }]} onPick={(f) => set({ fps: f === 'on' })} />
        </div>
        {crash && <div className="muted small">The 3D view last stopped {crashText(crash)}</div>}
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
