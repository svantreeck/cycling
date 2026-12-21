import { saveBackup, saveUnreadable } from '../saveFile';
import { useGame } from '../store/gameStore';
import { unreadableCopy } from '../store/persistence';

/** Trouble with saved data, which the rider has to know about: progress that isn't being saved, or couldn't be read. */
export function StorageNotices() {
  const { saveFailed, unreadable, dismissStorageNotice, exportJson } = useGame();
  if (saveFailed)
    return (
      <div className="storage-notice" role="alert">
        <strong>Your progress isn't being saved</strong>
        <p>This browser's storage is full or turned off. Export a backup before you close the app, or you'll lose what you've done since the last save.</p>
        <div className="row">
          <button className="btn small primary" onClick={() => void saveBackup(exportJson())}>
            Export backup
          </button>
          <button className="btn small ghost" onClick={dismissStorageNotice}>
            Dismiss
          </button>
        </div>
      </div>
    );
  if (!unreadable) return null;
  const copy = unreadableCopy();
  return (
    <div className="storage-notice" role="alert">
      <strong>Your saved rider couldn't be read</strong>
      <p>
        This is a fresh start. {copy ? 'The old data is still in this browser. ' : ''}If you have a backup, import it in Profile → Settings.
      </p>
      <div className="row">
        {copy && (
          <button className="btn small primary" onClick={() => void saveUnreadable(copy)}>
            Save the old data
          </button>
        )}
        <button className="btn small ghost" onClick={dismissStorageNotice}>
          Dismiss
        </button>
      </div>
    </div>
  );
}
