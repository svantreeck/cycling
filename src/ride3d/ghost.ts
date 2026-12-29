/**
 * The ghost: a rider who rides each climb and sprint, and the lap between them, at the pace of your best time.
 *
 * It fades in beside you just before the start, matches your speed to the banner, then rides your best from there. At
 * the end, or when the attempt is over, it rolls on at its own speed while it fades away. No best time, no ghost.
 *
 * There's only ever one: the lap's gives way to a climb's or sprint's as you come up to it, and is back after it.
 */
import type { Attempt } from '../game/quests';
import { lapAt, nextSegment, segmentOf, type Route } from '../game/routes';
import { bestFracAt, type Segment, type SegmentRecords } from '../game/segments';

/** it appears this long before the start, at your current speed (s), as the 3-2-1 does */
const LEAD_SEC = 3.5;
/** it goes from riding beside you to riding your best over this long (s), so it never lurches */
const JOIN_SEC = 1;
const FADE_IN_SEC = 1;
const FADE_OUT_SEC = 2;
/** a lap's ghost eases onto its place this fast (per s): while you're stopped, the lap's clock moves in steps */
const LAP_EASE = 4;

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
  lap: Attempt | null;
  records: SegmentRecords;
  /** the rider's setting */
  on: boolean;
}

const keyOf = (id: string, startD: number) => `${id}@${Math.round(startD)}`;

/** A believable cadence for a speed (m/s): grinding up a climb, spinning on the flat. */
export const ghostCadence = (v: number) => (v < 0.5 ? 0 : Math.min(108, Math.max(65, 62 + v * 3.6)));

interface Target {
  d: number;
  beside: boolean;
  /** which ride of which segment it's riding: it fades out of one before it's seen in another */
  key: string;
  ease?: boolean;
}

export class Ghost {
  private d = 0;
  private v = 0;
  private opacity = 0;
  private key = '';

  reset() {
    this.opacity = 0;
  }

  /** Move on by a frame. Null when there's nothing to draw. */
  step(i: GhostInput): GhostState | null {
    // a page's first frame can be timed a hair before the loop started
    const dt = Math.max(0, i.dt);
    const target = i.on ? this.target(i) : null;
    if (target && (this.opacity === 0 || target.key === this.key)) {
      this.key = target.key;
      const to = target.ease && this.opacity > 0 ? this.d + (target.d - this.d) * (1 - Math.exp(-dt * LAP_EASE)) : target.d;
      // already on the road: never backwards, even if your best was deleted for a slower one
      const d = this.opacity > 0 ? Math.max(this.d, to) : to;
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
  private target(i: GhostInput): Target | null {
    const { route, d, v, attempt, lap, records } = i;
    if (attempt && records[attempt.id]?.bestSec != null) return this.chasing(i, attempt, segmentOf(route, attempt.id, attempt.startD));
    if (!attempt) {
      const next = nextSegment(route, d);
      const near = next && !next.on && v > 1 && next.toStartM / v <= LEAD_SEC;
      if (near && records[next.seg.id]?.bestSec != null) return { d, beside: true, key: keyOf(next.seg.id, d + next.toStartM) };
    }
    const round = lap && lapAt(route, d, lap.startD);
    const onLap = round && (!route.open || round.from === lap.startD) ? this.chasing(i, lap, round.lap) : null;
    return onLap && { ...onLap, ease: true };
  }

  private chasing({ d, sec, records }: GhostInput, attempt: Attempt, seg?: Segment): Target | null {
    const rec = records[attempt.id];
    if (!seg || rec?.bestSec == null) return null;
    const key = keyOf(attempt.id, attempt.startD);
    const t = sec - attempt.startSec;
    if (t <= 0) return { d, beside: true, key };
    if (t >= rec.bestSec) return null;
    const best = attempt.startD + (seg.endM - seg.startM) * bestFracAt(rec, t)!;
    const u = Math.min(1, t / JOIN_SEC);
    return { d: d + (best - d) * u * u * (3 - 2 * u), beside: false, key };
  }
}
