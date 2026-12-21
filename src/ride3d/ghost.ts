/**
 * The ghost: a rider who rides each climb and sprint at the pace of your best time.
 *
 * It fades in beside you just before the start, matches your speed to the banner, then rides your best from there. At
 * the end, or when the attempt is over, it rolls on at its own speed while it fades away. No best time, no ghost.
 */
import { bestFracAt, type Attempt, type SegmentRecord, type SegmentRecords } from '../game/quests';
import { nextSegment, segments, type Route, type Segment } from '../game/routes';

/** it appears this long before the start, at your current speed (s), as the 3-2-1 does */
const LEAD_SEC = 3.5;
/** it goes from riding beside you to riding your best over this long (s), so it never lurches */
const JOIN_SEC = 1;
const FADE_IN_SEC = 1;
const FADE_OUT_SEC = 2;

export interface GhostState {
  /** distance along the route (m), like the rider's */
  d: number;
  /** m/s */
  v: number;
  /** 0 (gone) … 1 (fully there) */
  opacity: number;
}

export interface GhostInput {
  dt: number;
  route: Route;
  /** the rider as drawn: distance (m), speed (m/s) and ride clock (s) */
  d: number;
  v: number;
  sec: number;
  attempt: Attempt | null;
  records: SegmentRecords;
  /** the rider's setting */
  on: boolean;
}

const recordFor = (records: SegmentRecords, seg: Pick<Segment, 'kind' | 'id'>): SegmentRecord | undefined =>
  (seg.kind === 'climb' ? records.climbs : records.sprints)[seg.id];

/** A believable cadence for a speed (m/s): grinding up a climb, spinning on the flat. */
export const ghostCadence = (v: number) => (v < 0.5 ? 0 : Math.min(108, Math.max(65, 62 + v * 3.6)));

export class Ghost {
  private d = 0;
  private v = 0;
  private opacity = 0;

  reset() {
    this.opacity = 0;
  }

  /** Move on by a frame. Null when there's nothing to draw. */
  step(i: GhostInput): GhostState | null {
    // a page's first frame can be timed a hair before the loop started
    const dt = Math.max(0, i.dt);
    const target = i.on ? this.target(i) : null;
    if (target) {
      // already on the road: never backwards, even if your best was deleted for a slower one
      const d = this.opacity > 0 ? Math.max(this.d, target.d) : target.d;
      this.v = target.beside || this.opacity === 0 || dt <= 0 ? i.v : (d - this.d) / dt;
      this.d = d;
      this.opacity = Math.min(1, this.opacity + dt / FADE_IN_SEC);
    } else {
      this.d += this.v * dt;
      this.opacity = Math.max(0, this.opacity - dt / FADE_OUT_SEC);
    }
    return this.opacity > 0 ? { d: this.d, v: this.v, opacity: this.opacity } : null;
  }

  /** Where it should be now; null when it should be fading away. */
  private target({ route, d, v, sec, attempt, records }: GhostInput): { d: number; beside: boolean } | null {
    if (!attempt) {
      const next = nextSegment(route, d);
      const near = next && !next.on && v > 1 && next.toStartM / v <= LEAD_SEC;
      return near && recordFor(records, next.seg)?.bestSec != null ? { d, beside: true } : null;
    }
    const seg = segments(route).find((s) => s.id === attempt.id);
    const rec = recordFor(records, attempt);
    if (!seg || rec?.bestSec == null) return null;
    const t = sec - attempt.startSec;
    if (t <= 0) return { d, beside: true };
    if (t >= rec.bestSec) return null;
    const best = attempt.startD + (seg.endM - seg.startM) * bestFracAt(rec, t)!;
    const u = Math.min(1, t / JOIN_SEC);
    return { d: d + (best - d) * u * u * (3 - 2 * u), beside: false };
  }
}
