import { localDate } from './dates';

/**
 * Hand the rider a file. On touch devices (iPad) the share sheet is used where available, since a plain download link
 * may do nothing there; "Save to Files" then keeps it. False if they closed that without keeping it.
 */
export async function saveFile(file: File, title: string): Promise<boolean> {
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return false;
      // fall through to a download
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return true;
}

/** Save a backup of the whole profile (Settings reads it back in). */
export const saveBackup = (json: string) => saveFile(new File([json], `cadence-quest-${localDate()}.json`, { type: 'application/json' }), 'Cadence Quest backup');

/** Save data that couldn't be read, exactly as it was, so it can be looked into or repaired. */
export const saveUnreadable = (raw: string) => saveFile(new File([raw], `cadence-quest-unreadable-${localDate()}.txt`, { type: 'text/plain' }), 'Cadence Quest unreadable data');
