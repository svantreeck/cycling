/**
 * First-run setup, in four short steps: about you → your plan → your trainer → your first ride. Every step after the
 * first can be skipped; Home's Today card picks up whatever was left (connect the trainer, set a plan).
 */
import { useMemo, useState } from 'react';
import { FIRST_SPIN, RAMP_TEST, timeText } from '../game/challenges';
import { suggestToday } from '../game/coach';
import { useGame } from '../store/gameStore';
import { speedLabel } from '../units';
import { BodyFields } from './BodyFields';
import { ConnectPanel } from './ConnectPanel';
import { PlanForm } from './PlanSetup';
import { Segmented } from './Segmented';

const STEPS = ['About you', 'Your plan', 'Your trainer', 'First ride'] as const;

export function Setup() {
  const [step, setStep] = useState(0);
  const next = () => setStep((s) => Math.min(STEPS.length - 1, s + 1));
  const back = () => setStep((s) => Math.max(0, s - 1));
  return (
    <div className="modal-backdrop">
      <div className="modal setup" role="dialog" aria-label="Set up Cadence Quest">
        <ol className="setup-steps" aria-label="Setup steps">
          {STEPS.map((label, i) => (
            <li key={label} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
              <span className="setup-dot">{i < step ? '✓' : i + 1}</span>
              <span className="setup-label">{label}</span>
            </li>
          ))}
        </ol>
        {step === 0 && <AboutYou onNext={next} />}
        {step === 1 && <YourPlan onNext={next} onBack={back} />}
        {step === 2 && <YourTrainer onNext={next} onBack={back} />}
        {step === 3 && <FirstRide onBack={back} />}
      </div>
    </div>
  );
}

function AboutYou({ onNext }: { onNext: () => void }) {
  const { profile, updateProfile, guessFtp } = useGame();
  const [name, setName] = useState(profile.name === 'Rider' ? '' : profile.name);
  const [knows, setKnows] = useState(profile.ftpHistory.length > 0);
  const [ftp, setFtp] = useState(profile.ftpHistory.length > 0 ? String(profile.ftp) : '');
  const ftpNum = Math.round(+ftp);
  const ftpOk = !knows || (ftpNum >= 50 && ftpNum <= 600);
  const set = (patch: Partial<typeof profile.settings>) => updateProfile({ settings: { ...profile.settings, ...patch } });

  return (
    <>
      <h2>Welcome to Cadence Quest ⚡</h2>
      <p className="muted">
        Ride your smart trainer through a 3D world, earn XP and level up, and let the coach plan your training. First, a few things about you.
      </p>
      <label>
        Rider name
        <input autoFocus value={name} placeholder="Rider" onChange={(e) => setName(e.target.value)} />
      </label>

      <div className="setting">
        Do you know your FTP?
        <div className="muted small">Your functional threshold power: roughly the best power you can hold for an hour. Every workout's targets are set from it.</div>
        <Segmented
          label="Do you know your FTP?"
          value={knows ? 'yes' : 'no'}
          options={[
            { value: 'no', label: "No, I'll find it" },
            { value: 'yes', label: 'Yes' },
          ]}
          onPick={(v) => setKnows(v === 'yes')}
        />
        {knows ? (
          <label className="setup-ftp">
            <input type="number" inputMode="numeric" min={50} max={600} value={ftp} placeholder="200" onChange={(e) => setFtp(e.target.value)} aria-label="FTP in watts" />
            <span>watts</span>
          </label>
        ) : (
          <div className="muted small">No problem: your first ride is an easy 20 minutes, set by your weight, and the Ramp Test after it finds your FTP.</div>
        )}
      </div>

      <div className="setting">
        Speed units
        <div>
          <Segmented label="Speed units" value={profile.settings.speedUnit} options={(['kmh', 'mph'] as const).map((u) => ({ value: u, label: speedLabel(u) }))} onPick={(u) => set({ speedUnit: u })} />
        </div>
      </div>
      <BodyFields />

      <div className="modal-foot">
        <button
          className="btn primary"
          disabled={!ftpOk}
          onClick={() => {
            // a known FTP goes into the FTP history, so the coach treats it as tested and goes straight to training
            updateProfile({ name: name.trim() || 'Rider', ...(knows ? { ftp: ftpNum } : {}) });
            if (!knows) guessFtp();
            onNext();
          }}
        >
          Next: your plan
        </button>
      </div>
    </>
  );
}

function YourPlan({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  return (
    <>
      <h2>What are you training for?</h2>
      <PlanForm
        onSaved={onNext}
        onCancel={onNext}
        saveLabel="Save and continue"
        cancelLabel="Skip for now"
        extra={
          <button className="link small" onClick={onBack}>
            ← Back
          </button>
        }
      />
    </>
  );
}

function YourTrainer({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const connected = useGame((s) => s.conn === 'connected');
  return (
    <>
      <h2>Connect your trainer</h2>
      <p className="muted">
        Switch the trainer on and close Zwift, the Wahoo app or anything else connected to it: a trainer takes one app at a time. A Zwift Click and a
        heart-rate monitor are optional.
      </p>
      <ConnectPanel />
      <div className="modal-foot">
        <button className={`btn ${connected ? 'primary' : ''}`} onClick={onNext}>
          {connected ? 'Next: your first ride' : "I'll connect later"}
        </button>
        <button className="link small" onClick={onBack}>
          ← Back
        </button>
      </div>
    </>
  );
}

function FirstRide({ onBack }: { onBack: () => void }) {
  const { profile, updateProfile, conn, startChallenge, setScreen } = useGame();
  const connected = conn === 'connected';
  const suggestion = useMemo(() => suggestToday(profile), [profile]);
  const first = suggestion.workout;
  const finish = () => updateProfile({ settings: { ...profile.settings, onboarded: true } });

  return (
    <>
      <h2>Your first ride</h2>
      {first.id === FIRST_SPIN.id ? (
        <>
          <p>
            <strong>First Spin</strong> · {timeText(FIRST_SPIN)}, easy. Tips on screen show you the ride view as you go: the colors on the road,
            the quest log, adjusting the targets and the workout map.
          </p>
          <p className="muted">
            Next time, the coach suggests the <strong>Ramp Test</strong> ({timeText(RAMP_TEST)}): the target rises every
            minute until you can't hold it, and your best minute sets your FTP.
          </p>
        </>
      ) : (
        <p>
          The coach has today's ride ready: <strong>{first.name}</strong> ({timeText(first)}). {suggestion.reason}
        </p>
      )}
      {!connected && <p className="muted small">Connect your trainer from the Today card on Home when you're ready to ride.</p>}
      <div className="modal-foot">
        {connected && suggestion.kind !== 'rest' && (
          <button
            className="btn primary"
            onClick={() => {
              finish();
              startChallenge(first.id);
            }}
          >
            Start {first.name}
          </button>
        )}
        <button
          className={`btn ${connected ? '' : 'primary'}`}
          onClick={() => {
            finish();
            setScreen('home');
          }}
        >
          Go to Home
        </button>
        <button className="link small" onClick={onBack}>
          ← Back
        </button>
      </div>
    </>
  );
}
