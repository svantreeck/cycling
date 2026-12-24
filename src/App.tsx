import { useEffect, useMemo } from 'react';
import type { ControllerAction } from './ble/controller';
import { GarageScreen } from './components/Garage';
import { TrainScreen } from './components/Train';
import { ComingUp } from './components/ComingUp';
import { Avatar } from './components/Avatar';
import { trainingLoad, type TrainingLoad } from './game/coach';
import { ConnectionChip, DevicesModal, MockControllerPad, SimControls } from './components/ConnectPanel';
import type { Mood } from './components/FlatAvatar';
import { CelebrationModal } from './components/LevelUpModal';
import { SettingsScreen } from './components/Settings';
import { StorageNotices } from './components/StorageNotices';
import { StatsPanel } from './components/StatsPanel';
import { TodayCard } from './components/TodayCard';
import { WeekCard } from './components/WeekCard';
import { RideView, useSceneSoon } from './components/ride/RideView';
import { Setup } from './components/Setup';
import { XPBar } from './components/XPBar';
import { titleFor } from './game/avatarTiers';
import { fmtDur, roman } from './game/challenges';
import { useGame, type Screen } from './store/gameStore';
import { useLook } from './store/useLook';

const TABS: { id: Screen; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'ride', label: 'Ride' },
  { id: 'challenges', label: 'Train' },
  { id: 'garage', label: 'Garage' },
  { id: 'settings', label: 'Settings' },
];

/** Keyboard shortcuts mirror the controller buttons. */
const KEY_ACTIONS: Record<string, ControllerAction> = {
  '=': 'shiftUp',
  '+': 'shiftUp',
  '-': 'shiftDown',
  _: 'shiftDown',
  ']': 'harder',
  '[': 'easier',
  n: 'skip',
  p: 'pause',
  u: 'undo',
  a: 'select',
};

function useControllerKeys() {
  const controllerAction = useGame((s) => s.controllerAction);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || e.metaKey || e.ctrlKey || e.altKey) return;
      const action = KEY_ACTIONS[e.key];
      if (!action) return;
      e.preventDefault();
      controllerAction(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [controllerAction]);
}

/** The last ride was cut short when the browser closed, but it's been kept. */
function RecoveredNotice() {
  const { recovered, lastRide, screen, setScreen, dismissSummary } = useGame();
  // the Ride tab shows the ride itself
  if (!recovered || !lastRide || screen === 'ride') return null;
  return (
    <div className="storage-notice good" role="status">
      <strong>Your last ride was cut short, but it's saved</strong>
      <p>{fmtDur(lastRide.durationSec)} of riding is in your history, with everything it earned.</p>
      <div className="row">
        <button className="btn small primary" onClick={() => setScreen('ride')}>
          See the ride
        </button>
        <button className="btn small ghost" onClick={dismissSummary}>
          Dismiss
        </button>
      </div>
    </div>
  );
}

function ActionToast() {
  const toast = useGame((s) => s.toast);
  if (!toast) return null;
  return (
    <div key={toast.id} className="action-toast">
      {toast.text}
    </div>
  );
}

export default function App() {
  useControllerKeys();
  useSceneSoon();
  // Reconnect the trainer and shifters from last time, where the browser allows it without a prompt.
  useEffect(() => {
    useGame.getState().recoverRide();
    useGame.getState().awardPast();
    void useGame.getState().autoConnect();
    void useGame.getState().protectStorage();
  }, []);
  const { screen, setScreen, error, clearError, profile, ride, run } = useGame();
  // during a ride the scene has the whole screen; the corner menu leads back to the other tabs
  const riding = !!ride && screen === 'ride';
  return (
    <>
      <header className="topbar" hidden={riding}>
        <div className="topbar-inner">
          <div className="logo">⚡ Cadence Quest</div>
          <nav>
            {TABS.map((t) => (
              <button key={t.id} className={`tab ${screen === t.id ? 'active' : ''}`} onClick={() => setScreen(t.id)}>
                {t.label}
                {t.id === 'ride' && (ride || run) && <span className="live-dot" />}
              </button>
            ))}
          </nav>
          <ConnectionChip />
        </div>
      </header>

      <div className="app">
        {error && (
          <div className="toast error" onClick={clearError}>
            {error} <span className="muted">(dismiss)</span>
          </div>
        )}

        {/* not mid-ride: it can wait for the finish panel */}
        {!riding && <StorageNotices />}
        {!riding && <RecoveredNotice />}

        <main>
          {screen === 'home' && <Home />}
          {(screen === 'ride' || ride) && <RideView hidden={screen !== 'ride'} />}
          {screen === 'challenges' && <TrainScreen />}
          {screen === 'garage' && <GarageScreen />}
          {screen === 'settings' && <SettingsScreen />}
        </main>

        <DevicesModal />
        <CelebrationModal />
        <ActionToast />
        {!profile.settings.onboarded && <Setup />}
      </div>
    </>
  );
}

/** Avatar mood and label for each form state. */
const MOOD: Record<TrainingLoad['formLabel'], { mood: Mood; label: string }> = {
  Fresh: { mood: 'fresh', label: '😄 Fresh and ready' },
  Neutral: { mood: 'neutral', label: '🙂 Feeling good' },
  Building: { mood: 'tired', label: '😅 Tired, building fitness' },
  Overreaching: { mood: 'exhausted', label: '🥵 Exhausted: time to rest' },
};

function Home() {
  const { profile, setScreen } = useGame();
  const look = useLook();
  const load = useMemo(() => trainingLoad(profile.rides), [profile.rides]);

  // Two columns on wide screens (iPad landscape, laptops): today's ride on the left, you and your week on the right.
  return (
    <div className="home">
      <div className="home-grid">
        {/* today's ride first: it's what a visit is for; devices sit in its Ready strip */}
        <div className="home-col">
          <TodayCard />
          <ComingUp />
        </div>
        <div className="home-col">
          <section className="hero card">
            <div className="hero-avatar">
              <button
                className="hero-rider"
                aria-label="Change your look in the garage"
                onClick={() => setScreen('garage')}
              >
                <Avatar look={look} idleSpin width={210} mood={MOOD[load.formLabel].mood} />
              </button>
              <span className="pill mood-pill" title={`Form ${load.form}: fitness minus fatigue from your recent rides.`}>
                {MOOD[load.formLabel].label}
              </span>
            </div>
            <div className="hero-id">
              <div className="hero-name">{profile.name}</div>
              <div className="hero-title">{titleFor(profile.levels)}</div>
              <div className="hero-stats">
                <span title={profile.ftpHistory.length ? undefined : 'Estimated from your weight until the Ramp Test finds it'}>
                  FTP <strong>{profile.ftp} W</strong>
                  {!profile.ftpHistory.length && ' (estimate)'}
                </span>
                {profile.promotions.length > 0 && (
                  <span title={`${profile.promotions.length} training blocks completed`}>
                    Rank <strong>{roman(profile.promotions.length)}</strong>
                  </span>
                )}
                <span>Rides <strong>{profile.rides.length}</strong></span>
              </div>
            </div>
            <div className="hero-xp">
              <XPBar levels={profile.levels} />
            </div>
            <div className="hero-sys">
              <StatsPanel compact />
            </div>
          </section>
          <WeekCard />
        </div>
      </div>
      <SimControls />
      <MockControllerPad />
    </div>
  );
}
