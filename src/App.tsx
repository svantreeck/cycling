import { Suspense, useEffect } from 'react';
import type { ControllerAction } from './ble/controller';
import { ConnectionChip, DevicesModal } from './components/ConnectPanel';
import { Broken, Guard } from './components/Guard';
import { CelebrationModal } from './components/LevelUpModal';
import { StorageNotices } from './components/StorageNotices';
import { fmtDur } from './game/challenges';
import { PAGES, Setup, useGraphicsSoon, usePagesSoon } from './pages';
import { useGame, type Screen } from './store/gameStore';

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
  usePagesSoon();
  useGraphicsSoon();
  // Reconnect the trainer and shifters from last time, where the browser allows it without a prompt.
  useEffect(() => {
    useGame.getState().recoverRide();
    useGame.getState().awardPast();
    void useGame.getState().autoConnect();
    void useGame.getState().protectStorage();
  }, []);
  const { screen, setScreen, error, clearError, profile, ride, run, celebrations, dismissCelebration } = useGame();
  // during a ride the scene has the whole screen; the corner menu leads back to the other tabs
  const riding = !!ride && screen === 'ride';
  const { ride: RideView, ...pages } = PAGES;
  const Page = screen === 'ride' ? null : pages[screen];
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
          {/* a page that breaks, or can't be fetched, mustn't end the ride */}
          {Page && (
            <Guard key={screen} fallback={<Broken />}>
              <Suspense>
                <Page />
              </Suspense>
            </Guard>
          )}
          {(screen === 'ride' || ride) && (
            <Guard fallback={screen === 'ride' ? <Broken /> : null}>
              <Suspense>
                <RideView hidden={screen !== 'ride'} />
              </Suspense>
            </Guard>
          )}
        </main>

        <DevicesModal />
        {/* one that breaks is over, and mustn't take the ride with it */}
        <Guard key={celebrations.length} fallback={null} onError={dismissCelebration}>
          <CelebrationModal />
        </Guard>
        <ActionToast />
        {!profile.settings.onboarded && (
          <Suspense>
            <Setup />
          </Suspense>
        )}
      </div>
    </>
  );
}
