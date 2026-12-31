import { Suspense, useEffect } from 'react';
import { ConnectionChip, DevicesModal } from './components/ConnectPanel';
import { Broken, Guard } from './components/Guard';
import { CelebrationModal } from './components/LevelUpModal';
import { StorageNotices } from './components/StorageNotices';
import { fmtDur } from './game/challenges';
import { useKeys } from './keys';
import { PAGES, Setup, useGraphicsSoon, usePagesSoon } from './pages';
import { useGame, type Screen } from './store/gameStore';

const TABS: { id: Screen; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'ride', label: 'Ride' },
  { id: 'challenges', label: 'Train' },
  { id: 'garage', label: 'Garage' },
  { id: 'settings', label: 'Settings' },
];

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

/** What a press on the Click has just done, on a page that doesn't show the ride. */
function Said() {
  const popup = useGame((s) => s.popup);
  if (!popup) return null;
  return (
    <div key={popup.id} className="said white" role="status">
      <b>{popup.big}</b> {popup.small}
    </div>
  );
}

export default function App() {
  useKeys();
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
        {/* a ride shows them in passing. One that breaks is over */}
        {!ride && (
          <Guard key={celebrations.length} fallback={null} onError={dismissCelebration}>
            <CelebrationModal />
          </Guard>
        )}
        {!riding && <Said />}
        {!profile.settings.onboarded && (
          <Suspense>
            <Setup />
          </Suspense>
        )}
      </div>
    </>
  );
}
