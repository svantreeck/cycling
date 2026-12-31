import { Suspense, useEffect, useState } from 'react';
import { Broken, Guard } from './components/Guard';
import { Notices } from './components/shell/Notices';
import { Said, Shell } from './components/shell/Shell';
import { usePhase } from './components/shell/usePhase';
import { useKeys } from './keys';
import { BigNews, DevicesWindow, PAGES, Setup, Summary, usePagesSoon } from './pages';
import { useGame } from './store/gameStore';
import { useWorldAhead } from './worldAhead';

/** it couldn't be fetched, most likely, as there's a newer version of the app by now */
const NO_WINDOW = "Your devices couldn't be opened. Reload the page to try again. Everything is saved, also a ride you're on.";

export default function App() {
  useKeys();
  usePagesSoon();
  const ahead = useWorldAhead();
  // Reconnect the trainer and shifters from last time, where the browser allows it without a prompt.
  useEffect(() => {
    useGame.getState().recoverRide();
    useGame.getState().awardPast();
    void useGame.getState().autoConnect();
    void useGame.getState().protectStorage();
  }, []);
  const screen = useGame((s) => s.screen);
  const ride = useGame((s) => !!s.ride);
  const over = useGame((s) => !s.ride && s.screen === 'ride' && !!s.lastRide);
  const onboarded = useGame((s) => s.profile.settings.onboarded);
  const devices = useGame((s) => s.devicesOpen);
  // a ride shows them in passing, and what's open already is closed first
  const news = useGame((s) => (s.ride || s.devicesOpen ? 0 : s.celebrations.length));
  const phase = usePhase();
  // a new rider tells about themselves first, where Home will be
  const fresh = !onboarded && !ride;
  // the world shows for a ride, and stays while you look at how it went; it isn't brought back just for that
  const [world, setWorld] = useState(false);
  const inWorld = ride || (world && over);
  if (inWorld !== world) setWorld(inWorld);
  // it may be there before, out of sight
  const hidden = !inWorld || screen !== 'ride' || !!news;
  // a ride that hasn't quite begun still has Home before it
  const page = screen !== 'ride' ? screen : phase ? 'home' : null;
  const riding = ride && !page;
  const { ride: RideView, home: Home, ...others } = PAGES;
  const Page = page && page !== 'home' ? others[page] : null;
  return (
    <>
      {(inWorld || ahead) && (
        <Guard fallback={hidden ? null : <Broken />}>
          <Suspense>
            <RideView hidden={hidden} />
          </Suspense>
        </Guard>
      )}
      {over && !news && (
        <Guard fallback={<Broken />}>
          <Suspense>
            <Summary plain={!inWorld} />
          </Suspense>
        </Guard>
      )}
      {fresh && (
        <Guard fallback={<Broken />}>
          <Suspense>
            <Setup />
          </Suspense>
        </Guard>
      )}
      {/* a page that breaks, or can't be fetched, mustn't end the ride */}
      {page && !fresh && (
        <Guard key={page} fallback={<Broken />}>
          <Suspense>
            {Page ? <Page /> : <Home phase={phase} />}
          </Suspense>
        </Guard>
      )}
      {!riding && !fresh && <Shell page={page} phase={phase} />}
      <Notices riding={riding} />

      {devices && (
        <Guard fallback={null} onError={() => useGame.setState({ devicesOpen: false, error: NO_WINDOW })}>
          <Suspense>
            <DevicesWindow />
          </Suspense>
        </Guard>
      )}
      {/* if it breaks, it's over */}
      {!!news && (
        <Guard key={news} fallback={null} onError={() => useGame.getState().dismissCelebration()}>
          <Suspense>
            <BigNews />
          </Suspense>
        </Guard>
      )}
      {!riding && <Said />}
    </>
  );
}
