import { useState } from 'react';
import { isTest } from '../../game/challenges';
import { useGame } from '../../store/gameStore';
import { Icon } from './parts';

/** The corner button: back to the rest of the app (the ride carries on), or end the workout or the ride. */
export function CornerMenu() {
  const [open, setOpen] = useState(false);
  const setScreen = useGame((s) => s.setScreen);
  const endRide = useGame((s) => s.endRide);
  const run = useGame((s) => s.run);
  const abortChallenge = useGame((s) => s.abortChallenge);
  const snapStatus = useGame((s) => s.runSnap?.status);
  const go = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  return (
    <div className="rv-corner">
      <button className="rv-square" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Menu" title="Home, Train, Garage, Settings, end the ride">
        <Icon name={open ? 'close' : 'menu'} />
      </button>
      {open && (
        <div className="rv-menu" role="menu">
          <div className="muted small">Your ride keeps going.</div>
          <button role="menuitem" onClick={go(() => setScreen('home'))}>
            Home
          </button>
          <button role="menuitem" onClick={go(() => setScreen('challenges'))}>
            Train
          </button>
          <button role="menuitem" onClick={go(() => setScreen('garage'))}>
            Garage
          </button>
          <button role="menuitem" onClick={go(() => setScreen('settings'))}>
            Settings
          </button>
          <hr />
          {run && (
            <button role="menuitem" onClick={go(abortChallenge)}>
              {snapStatus === 'cooldown' ? 'Finish the cool-down' : isTest(run.challenge) ? "I'm done (end the test)" : 'End workout'}
            </button>
          )}
          <button role="menuitem" className="danger" onClick={go(endRide)}>
            End ride
          </button>
        </div>
      )}
    </div>
  );
}
