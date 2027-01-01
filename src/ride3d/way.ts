/**
 * The way ahead, which wayPaint.ts paints on the road as a line: only where there's something to say about it.
 *
 * - In a workout: its steps, each in the color of its zone and wider the harder it is. A line across the road shows where
 *   the next one begins, with what to ride at from there written before it.
 * - Coming up to a junction: yellow, the way you're going there. The other way has dashes along it.
 * - On a climb or a sprint, and coming up to one: its own color, from its arch to its end.
 * - Slipping back from the pacer: orange, from you to them.
 */
import { stepWatts } from '../game/challengeEngine';
import { stepColor, type Step } from '../game/challenges';
import type { BikeSetup } from '../game/equipment';
import { DRAFT_FULL_M } from '../game/pacer';
import { stepSpeed, type Rider } from '../game/physics';
import { linesOf, routeAt, type Route } from '../game/routes';
import type { SegmentKind } from '../game/segments';
import { restOf, type RunStep } from '../game/stepList';
import { leftAside, type Turn } from '../game/world/trip';

/** it can be seen this far ahead (m), and there are never more lanes than this in that */
export const FAR_M = 260;
export const LANES = 6;
/** the id of the lane that leads through a junction */
export const TURN_LANE = -1;

const TURN = '#ffd400';
const CLIMB = '#ff8a1f';
const SPRINT = '#35d07f';
/** further into the red than a climb, so that it shows on one too */
const SLIPPING = '#ff6a2b';
const SEGMENT: Record<SegmentKind, string> = { climb: CLIMB, hill: CLIMB, sprint: SPRINT, lap: TURN };

/** how wide a line is (m): one that only shows the way, and one that asks something of you */
const WAY_WIDE = 1.1;
const SEGMENT_WIDE = 1.6;
/** a workout's, from an easy step's by one at your FTP to one that's all out: a share of FTP, and how wide that is (m) */
const WIDE = [
  [0.55, 0.55],
  [1, 1.7],
  [1.5, 2.4],
] as const;

/** past a junction the line goes on for so long (m), and the dashes begin a little before it and go on for so long */
const PAST_M = 130;
const DASHES_M = [-6, 110] as const;
/** a gap this much wider than the draft likes means you're slipping back, all the way at the second (m) */
const SLIP_M = [0.5, 2.5] as const;
/** what you've been riding lately: over about so long (s) */
const LATELY_SEC = 15;
/** the road ahead is ridden in steps of so long (s), to see where a workout's begin */
const LOOK_SEC = 1;

export interface Lane {
  /** tells the workout's steps apart, so that each one's end can glide to where it's worked out to be next */
  id: number;
  /** from here to here along the road (m) */
  fromM: number;
  toM: number;
  /** m */
  wide: number;
  color: string;
  /** there's a line across the road where it starts, with this before it */
  starts?: string;
}

/** What's painted from where the rider is on. */
export interface Way {
  lanes: Lane[];
  /** the junction it leads through, and which way is taken there: a choice shows as soon as it's made. `arch` is the last that stands over the road before it (m). */
  fork: { nth: number; at: number; takes: boolean; arch: number } | null;
  /** dashes on the way that isn't taken: from here to here along that road, which began to part from yours at `at` on it and `on` your way (m) */
  other: { route: Route; at: number; on: number; fromM: number; toM: number } | null;
  /** how far you've slipped back from the pacer, 0…1 */
  slip: number;
}
export const NO_WAY: Way = { lanes: [], fork: null, other: null, slip: 0 };
export const slipColor = SLIPPING;

/** What there is to know about a ride to say where its way goes, as of the trainer's last reading. */
export interface Riding {
  route: Route;
  /** how far along it (m), and at what speed (m/s) */
  d: number;
  v: number;
  /** the junction to choose at, or just chosen at */
  turn: Turn | null;
  /** the climb or sprint being timed */
  attempt: string | null;
  workout: WorkoutPos | null;
  /** from your front wheel to the pacer's back one (m), if there is a pacer */
  gap: number | null;
}

export interface WorkoutPos {
  steps: readonly RunStep[];
  stepIndex: number;
  stepElapsedSec: number;
  ftp: number;
  /** the rider's own adjustment to every target (W) */
  offsetW: number;
  /** the watts they hold in the step they're on */
  holds: number;
  /** who rides it, and on what */
  rider: Rider;
  bike: BikeSetup;
}

/** What to ride a step at, as a share of FTP: all-out efforts at half as much again. */
export function stepShare(s: Step, ftp: number, offsetW = 0): number {
  if (s.kind === 'effort' && s.targetPctFtp == null) return 1.5;
  return (stepWatts(s, ftp, s.mode === 'erg' ? offsetW : 0) ?? 0.6 * ftp) / ftp;
}

/** The watts a rider holds in a step: what it asks for at first, and then more and more what they've been riding. */
export class Holding {
  private step = -1;
  private asks = 0;
  watts = 0;

  /** They've put out `rides` watts in step `s` for so long (s). */
  add(dt: number, s: RunStep, { ftp, offsetW }: Pick<WorkoutPos, 'ftp' | 'offsetW'>, rides: number) {
    const asks = stepShare(s, ftp, offsetW) * ftp;
    if (s.id !== this.step || asks !== this.asks) {
      [this.step, this.asks] = [s.id, asks];
      this.watts = asks;
    }
    // without any the workout's clock stands still, and they'll go on as before
    if (rides > 0) this.watts += (rides - this.watts) * (1 - Math.exp(-dt / LATELY_SEC));
  }
}

/** The color of a step at the watts it's ridden at, which can be in another zone than it was meant to be. */
export const stepColorAt = (s: Step, ftp: number, offsetW = 0) => (s.mode !== 'erg' || !offsetW || s.targetPctFtp == null ? stepColor(s) : stepColor({ ...s, targetPctFtp: stepShare(s, ftp, offsetW) * 100 }));

/** What's written on the road where it begins. */
export function stepSays(s: Step, ftp: number, offsetW = 0): string {
  const watts = s.mode === 'erg' ? stepWatts(s, ftp, offsetW) : null;
  return watts != null ? `${watts} W` : s.kind === 'effort' ? 'SPRINT' : s.label.toUpperCase();
}

const ramp = (x: number, [from, to]: readonly [number, number]) => Math.min(1, Math.max(0, (x - from) / (to - from)));

/** How wide the line is for a share of FTP (m). */
export function wideFor(share: number): number {
  const [a, b, c] = WIDE;
  const [p, q] = share < b[0] ? [a, b] : [b, c];
  return p[1] + (q[1] - p[1]) * ramp(share, [p[0], q[0]]);
}

/**
 * A workout's steps, one after the other from where the rider is. Each ends where they'd get to in the time that's left of
 * it: the road ahead is ridden as the ride itself is (rideSession.ts), up and down its hills at the watts they hold, so what
 * lies ahead keeps its place on the road as they come nearer.
 */
function stepsAhead({ route, d, v }: Riding, { steps, stepIndex, stepElapsedSec, ftp, offsetW, holds, rider, bike }: WorkoutPos): Lane[] {
  const lanes: Lane[] = [];
  let [at, mps] = [d, v];
  for (let i = stepIndex; i < steps.length && lanes.length < LANES && at < d + FAR_M; i++) {
    const s = steps[i];
    const share = stepShare(s, ftp, offsetW);
    const watts = i === stepIndex ? holds : share * ftp;
    const fromM = at;
    let left = i === stepIndex ? Math.max(0, s.durationSec - stepElapsedSec) : restOf(s);
    while (left > 0 && at < d + FAR_M) {
      const dt = Math.min(left, LOOK_SEC);
      mps = stepSpeed(mps, watts, dt, rider, bike, routeAt(route, at).grade);
      at += mps * dt;
      left -= dt;
    }
    // where it ends out of sight doesn't matter
    at += left * mps;
    lanes.push({ id: s.id, fromM, toM: at, wide: wideFor(share), color: stepColorAt(s, ftp, offsetW), starts: stepSays(s, ftp, offsetW) });
  }
  return lanes;
}

/** The climbs and sprints in sight, but for one the rider is on without being timed. */
function segmentsAhead({ route, d, attempt }: Riding): Lane[] {
  // on a loop they come round again
  const lap = route.open ? 0 : Math.floor(d / route.lengthM) * route.lengthM;
  return [lap, ...(route.open ? [] : [lap + route.lengthM])]
    .flatMap((by) => route.segments.map((s, i) => ({ id: -2 - i, seg: s, fromM: s.startM + by, toM: s.endM + by })))
    .filter(({ seg, fromM, toM }) => toM > d && fromM < d + FAR_M && (fromM > d || seg.id === attempt))
    .slice(0, LANES)
    .map(({ id, seg, fromM, toM }) => ({ id, fromM, toM, wide: SEGMENT_WIDE, color: SEGMENT[seg.kind] }));
}

/** The last arch over the road before `to` (m): there's one over each start line, and where a climb or a sprint begins and ends. */
const archBefore = (route: Route, to: number) => Math.max(0, ...[...linesOf(route), ...route.segments.flatMap((s) => [s.startM, s.endM])].filter((m) => m < to));

/** What to paint on the road for a ride. */
export function wayAhead(r: Riding): Way {
  const { turn } = r;
  const fork = turn && { nth: turn.nth, at: turn.at, takes: turn.takes, arch: archBefore(r.route, turn.parts) };
  let other: Way['other'] = null;
  if (turn) {
    const { route, at } = leftAside(turn);
    const parts = at + turn.parts - turn.at;
    other = { route, at, on: turn.at, fromM: parts + DASHES_M[0], toM: parts + DASHES_M[1] };
  }
  const lanes = r.workout ? stepsAhead(r, r.workout) : turn ? [{ id: TURN_LANE, fromM: r.d - PAST_M, toM: turn.parts + PAST_M, wide: WAY_WIDE, color: TURN }] : segmentsAhead(r);
  // at a junction the line has something else to say
  const slip = r.gap == null || turn || r.workout ? 0 : ramp(r.gap - DRAFT_FULL_M, SLIP_M);
  return lanes.length || other || slip ? { lanes, fork, other, slip } : NO_WAY;
}
