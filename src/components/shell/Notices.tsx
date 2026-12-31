/** What the rider has to be told, whatever page they're on: something that went wrong, trouble with saved data, a ride that was cut short. */
import type { ReactNode } from 'react';
import { fmtDur } from '../../game/challenges';
import { Icon } from '../../look/Icon';
import { saveBackup, saveUnreadable } from '../../saveFile';
import { useGame } from '../../store/gameStore';
import { unreadableCopy } from '../../store/persistence';

function Notice({ title, onClose, children, alert = false }: { title: string; onClose(): void; children?: ReactNode; /** it can't wait */ alert?: boolean }) {
  return (
    <section className="notice white" role={alert ? 'alert' : 'status'}>
      <h2>{title}</h2>
      {children}
      <button className="notice-close" aria-label="Dismiss" onClick={onClose}>
        <Icon name="close" />
      </button>
    </section>
  );
}

/** `riding`: the ride has the screen. What isn't about it can wait then. */
export function Notices({ riding }: { riding: boolean }) {
  const error = useGame((s) => s.error);
  const clearError = useGame((s) => s.clearError);
  return (
    <div className="notices" data-riding={riding || undefined}>
      {error && <Notice alert title={error} onClose={clearError} />}
      {!riding && <Storage />}
      {!riding && <Recovered />}
    </div>
  );
}

/** Progress that isn't being saved, or couldn't be read. */
function Storage() {
  const saveFailed = useGame((s) => s.saveFailed);
  const unreadable = useGame((s) => s.unreadable);
  const { dismissStorageNotice, exportJson, openTab } = useGame.getState();
  if (saveFailed)
    return (
      <Notice alert title="Your progress isn't being saved" onClose={dismissStorageNotice}>
        <p>This browser's storage is full or turned off. Save a backup before you close the app, or you'll lose what you've done since the last save.</p>
        <button className="press yellow" onClick={() => void saveBackup(exportJson())}>
          Save a backup
        </button>
      </Notice>
    );
  if (!unreadable) return null;
  const copy = unreadableCopy();
  return (
    <Notice alert title="Your saved rider couldn't be read" onClose={dismissStorageNotice}>
      <p>
        This is a fresh start. {copy ? 'The old data is still in this browser. ' : ''}If you have a backup,{' '}
        <button className="link" onClick={() => openTab('settings', 'data')}>
          bring it back in Settings
        </button>
        .
      </p>
      {copy && (
        <button className="press yellow" onClick={() => void saveUnreadable(copy)}>
          Save the old data
        </button>
      )}
    </Notice>
  );
}

/** The last ride was cut short when the browser closed, but it's been kept. */
function Recovered() {
  const lastRide = useGame((s) => (s.recovered && s.screen !== 'ride' ? s.lastRide : null));
  const { setScreen, dismissSummary } = useGame.getState();
  if (!lastRide) return null;
  return (
    <Notice title="Your last ride was cut short, but it's saved" onClose={dismissSummary}>
      <p>{fmtDur(lastRide.durationSec)} of riding is in your history, with everything it earned.</p>
      <button className="press yellow" onClick={() => setScreen('ride')}>
        See the ride
      </button>
    </Notice>
  );
}
