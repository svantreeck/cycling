/** The top of every page: the pages at the left, your devices at the right, and what the rider has to be told right below. */
import { levelProgress } from '../../game/xp';
import { nextGear, toNext } from '../garage/levelStops';
import { useGame, type Screen } from '../../store/gameStore';
import './shell.css';
import type { Phase } from './usePhase';
import { tapDevice, useDevices } from './useDevices';

const PAGES: [Screen, string][] = [
  ['home', 'Home'],
  ['challenges', 'Train'],
  ['garage', 'Garage'],
  ['settings', 'Settings'],
];

export function Shell({ page, phase }: { page: Screen | null; phase: Phase }) {
  const { setScreen } = useGame.getState();
  const riding = useGame((s) => !!s.ride) && !phase;
  const garage = useGame((s) => page === 'garage' && s.tabs.garage);
  // the loading of a ride is on Home, and its place is the ride's
  const go = (to: Screen) => setScreen(phase && to === 'home' ? 'ride' : to);
  return (
    <header className="shell" data-page={page ?? undefined} data-over={garage === 'looks' || page === 'home' || undefined} data-phase={phase ?? undefined}>
      <nav className="pages choices" aria-label="Pages">
        {PAGES.map(([id, name]) => (
          <button key={id} aria-current={page === id ? 'page' : undefined} onClick={() => go(id)}>
            {name}
          </button>
        ))}
        {riding && (
          <button className="back yellow" aria-label="Back to ride" onClick={() => setScreen('ride')}>
            {/* where there's room for it */}
            <span className="back-to">Back to ride</span>
            <span>Ride</span>
          </button>
        )}
      </nav>
      <div className="shell-side">
        {!garage && <Devices home={page === 'home'} />}
        {/* after a ride too, where it says how much further that has got you */}
        {(page === 'home' || !page || (garage && garage !== 'levels')) && <Level gear={!!garage} />}
      </div>
    </header>
  );
}

/** `home`: Start is there, which says what the trainer is waiting for. */
function Devices({ home }: { home: boolean }) {
  const list = useDevices();
  const looking = useGame(({ autoStatus: a }) => (home ? undefined : a.trainer) ?? a.shifters ?? a.heartRate);
  const open = useGame((s) => s.setDevicesOpen);
  return (
    <>
      <div className="devices black" role="group" aria-label="Devices">
        {list.map((d) => (
          <button key={d.kind} data-is={d.is} aria-label={d.say} onClick={() => tapDevice(d)}>
            <i className="dot" />
            <span>{d.name}</span>
          </button>
        ))}
        {/* where there's no room for their names */}
        <button className="devices-short" aria-label={`Devices: ${list.map((d) => d.say).join(', ')}`} onClick={() => open(true)}>
          {list.map((d) => (
            <i key={d.kind} className="dot" data-is={d.is} />
          ))}
        </button>
      </div>
      {looking && <p className="looking black">{looking}</p>}
    </>
  );
}

/** Your level, and how far it is to the next, or in the garage the next thing there will be to wear. */
function Level({ gear }: { gear: boolean }) {
  const levels = useGame((s) => s.profile.levels);
  const openTab = useGame((s) => s.openTab);
  const { xp, need, stars } = levelProgress(levels);
  const next = gear ? nextGear(levels.level) : null;
  return (
    <button className="level black" onClick={() => openTab('garage', 'levels')}>
      <b>
        {`Level ${levels.level}`}
        {stars > 0 && <span className="level-stars">{`, ${stars === 1 ? 'a star' : `${stars} stars`}`}</span>}
      </b>
      <span className="gauge">
        <i style={{ transform: `scaleX(${Math.min(1, xp / need)})` }} />
      </span>
      <span className="level-to">{next ? `Next, at ${next.level}: ${next.name}` : toNext(levels).replace('level ', '')}</span>
    </button>
  );
}

/** What a press on the Click has just done, where there's no ride screen to show it. */
export function Said() {
  const popup = useGame((s) => s.popup);
  if (!popup) return null;
  return (
    <div key={popup.id} className="said white" role="status">
      <b>{popup.big}</b> {popup.small}
    </div>
  );
}

/** The parts of a page that has several. */
export function PageTabs<T extends string>({ label, tab, tabs, onPick }: { label: string; tab: T; tabs: [T, string][]; onPick(t: T): void }) {
  return (
    <div className="page-tabs choices" role="tablist" aria-label={label}>
      {tabs.map(([id, name]) => (
        <button key={id} role="tab" aria-selected={tab === id} onClick={() => onPick(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}
