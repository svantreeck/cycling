/**
 * Your devices, over the page or the ride you're on. At the bottom, where Start is everywhere, is the way out: with a ride
 * waiting for a trainer it's that ride. A presses it too.
 */
import { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Icon } from '../../look/Icon';
import { useCover } from '../../look/useCover';
import { useGame } from '../../store/gameStore';
import { GoButton } from '../home/Offer';
import { DeviceRows } from './DeviceRows';
import './devices.css';
import { wayOut } from './wayOut';

export function DevicesWindow() {
  const { setDevicesOpen, finishDevices } = useGame.getState();
  const state = useGame(useShallow(({ rideWaiting, conn, screen }) => ({ rideWaiting, conn, screen })));
  const riding = useGame((s) => !!s.ride);
  const close = () => setDevicesOpen(false);
  const cover = useCover<HTMLDivElement>(close);
  const go = wayOut(state, riding);
  // what connected it is gone then, and the keyboard goes on to what's next
  useEffect(() => {
    if (state.conn === 'connected' && document.activeElement === document.body) cover.current!.querySelector<HTMLElement>('[data-first]')?.focus({ preventScroll: true });
  }, [state.conn]);
  return (
    <div ref={cover} className="devices-cover" role="dialog" aria-modal="true" aria-label="Your devices" onClick={(e) => e.target === e.currentTarget && close()}>
      <div className="devices-window black">
        <header>
          <h1>Your devices</h1>
          <button aria-label="Close" onClick={close}>
            <Icon name="close" />
          </button>
        </header>
        <div className="devices-list">
          <DeviceRows />
        </div>
        <GoButton go={go} letter={!go.busy} first onPress={finishDevices} />
      </div>
    </div>
  );
}
