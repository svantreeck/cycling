/**
 * Is the 3D view still being drawn? The browser says when the graphics card is lost, but the picture can also stop while
 * nobody says so: each frame breaks off with an error, or the card turns down or passes over all it's given. The ride goes
 * on, on the same page, and only the picture stands still.
 */

/** so many frames in a row broke off */
const BROKEN = 30;
/** the graphics card has complained for this long, with no pause longer than this (ms) */
const COMPLAINS_MS = 6000;
const PAUSE_MS = 1500;
/** nothing has come back from it for this many frames */
const SILENT = 480;
/** the camera has gone this far, and what comes back is still the same (m) */
const SAME_M = 15;

export class Pulse {
  private broken = 0;
  private error = '';
  private complaint?: { from: number; last: number; what: string };
  private silent = 0;
  private heard = false;
  private sameM = 0;

  /** A frame was handed over. */
  drew() {
    this.broken = 0;
    this.silent++;
  }

  /** A frame broke off. */
  broke(e: unknown) {
    this.broken++;
    this.error = e instanceof Error ? e.message : String(e);
  }

  /** The graphics card turned something down. */
  complained(what: string, now: number) {
    if (this.complaint && now - this.complaint.last < PAUSE_MS) this.complaint.last = now;
    else this.complaint = { from: now, last: now, what };
  }

  /** Something it had worked out came back (hidden.ts): was it exactly `same` as before, and how far has the camera gone in between (m)? */
  answered(same: boolean, movedM: number) {
    this.heard = true;
    this.silent = 0;
    this.sameM = same ? this.sameM + movedM : 0;
  }

  /** What stopped the picture, if anything has. */
  stopped(now: number): string | null {
    const { complaint: c } = this;
    if (this.broken >= BROKEN) return `every frame broke off: ${this.error}`;
    if (c && now - c.last < PAUSE_MS && c.last - c.from > COMPLAINS_MS) return `the graphics card kept turning it down: ${c.what}`;
    // some browsers may never answer at all
    if (this.heard && this.silent >= SILENT) return 'nothing came back from the graphics card any more';
    if (this.sameM >= SAME_M) return 'the graphics card kept giving back the same picture';
    return null;
  }
}
