/** The rider's saved data: backups of it, and starting over. */
import { useRef, useState, type ReactNode } from 'react';
import { saveBackup, saveUnreadable } from '../../saveFile';
import { Sure } from '../../look/Sure';
import { useGame } from '../../store/gameStore';
import { importProfile, unreadableCopy } from '../../store/persistence';
import { holds } from './dataWords';
import { Row } from './rows';

export function SavedData() {
  const unreadable = unreadableCopy();
  return (
    <>
      <Backup />
      <BringBack />
      {unreadable && (
        <Row name="Older data" say="It couldn't be read when the app last started, and is still here as it was.">
          <Buttons>
            <button className="press" onClick={() => void saveUnreadable(unreadable)}>
              Save it
            </button>
          </Buttons>
        </Row>
      )}
      <StartOver />
    </>
  );
}

const Buttons = ({ children }: { children: ReactNode }) => <div className="set-buttons">{children}</div>;

function Backup() {
  const safe = useGame((s) => s.storageSafe);
  const profile = useGame((s) => s.profile);
  const { exportJson } = useGame.getState();
  const [saved, setSaved] = useState<string | null>(null);
  const save = async () => {
    const has = holds(profile);
    if (await saveBackup(exportJson())) setSaved(has);
  };
  return (
    <Row
      name="Backup"
      say={
        <>
          Your rides live in this browser only. Clearing its data deletes them{!safe && ', and it may do that by itself when space runs low'}, so save a backup now and then.
          {safe && " The browser has agreed not to clear them by itself."}
          {saved && (
            <b className="set-done" role="status">
              Saved just now, with {saved}.
            </b>
          )}
        </>
      }
    >
      <Buttons>
        <button className="press yellow" onClick={() => void save()}>
          Save a backup
        </button>
      </Buttons>
    </Row>
  );
}

function BringBack() {
  const here = useGame((s) => s.profile);
  const { importJson } = useGame.getState();
  const file = useRef<HTMLInputElement>(null);
  /** one that's been picked, while there's something here that would go */
  const [found, setFound] = useState<{ json: string; has: string } | null>(null);
  const [back, setBack] = useState<string | null>(null);
  const bring = (json: string) => {
    setFound(null);
    setBack(importJson(json) ? holds(useGame.getState().profile) : null);
  };
  const open = async (f: File) => {
    const json = await f.text();
    setBack(null);
    let has: string;
    try {
      has = holds(importProfile(json));
    } catch {
      // it says so
      return bring(json);
    }
    if (here.rides.length) setFound({ json, has });
    else bring(json);
  };
  return (
    <Row
      name="Bring one back"
      say={
        !found && (
          <>
            Replaces what's here with a backup you saved before.
            {back && (
              <b className="set-done" role="status">
                It's back, with {back}.
              </b>
            )}
          </>
        )
      }
    >
      {found ? (
        <Sure yes="Replace it" no="Keep what's here" onYes={() => bring(found.json)} onNo={() => setFound(null)}>
          {`This backup has ${found.has}. Put it in the place of ${holds(here)}?`}
        </Sure>
      ) : (
        <Buttons>
          <button className="press" onClick={() => file.current?.click()}>
            Choose a file
          </button>
        </Buttons>
      )}
      <input
        ref={file}
        type="file"
        accept="application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void open(f);
          // so that the same one can be picked again
          e.target.value = '';
        }}
      />
    </Row>
  );
}

function StartOver() {
  const { resetProfile } = useGame.getState();
  const [asking, setAsking] = useState(false);
  return (
    <Row name="Start over" say={!asking && "Deletes every ride, level and best time. It asks first, and can't be undone."}>
      {asking ? (
        <Sure yes="Delete it all" onYes={resetProfile} onNo={() => setAsking(false)}>
          Every ride, level and best time goes, for good. Have you saved a backup?
        </Sure>
      ) : (
        <Buttons>
          <button className="press danger" onClick={() => setAsking(true)}>
            Reset progress
          </button>
        </Buttons>
      )}
    </Row>
  );
}
