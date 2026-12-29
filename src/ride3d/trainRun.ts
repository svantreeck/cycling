/**
 * When Hollowbrook's train runs. It's timed to meet you: it waits at the edge of the town, and at the station halfway, until you
 * come by; it goes over each bridge just as you ride up to it; and it overtakes you on the way down to the beach, to stand at the
 * end of the line when you get there. In between, once it's out of sight, it's gone until it's needed again.
 *
 * No three.js here, so the timing can be tested.
 */
import type { Route } from '../game/routes';
import type { Rail } from './rail';

/** the whole train, buffers to buffers (m) */
export const TRAIN_M = 77;
/** its speed when nothing's to be met, and then it's at least so much faster than you (m/s) */
const CRUISE = 17;
const FASTER = 14;
const SLOWEST = 5;
const FASTEST = 34;
/** your speed is averaged over about this long, as it goes up and down with the hills (s) */
const STEADY_S = 12;
/** how hard it speeds up and slows down, and how gently it comes to a stop at the end of the line (m/s²) */
const EASE = 2.2;
const SETS_OFF = 0.9;
const BRAKES = 0.7;
/** it stops this far from the buffers (m) */
export const SHORT_OF_END_M = 4;
/** where it waits at a station, the front of the engine is this far past the middle of the platform (m) */
const FRONT_M = 40;
/** and it sets off when you're this far short of that (m) */
const SETS_OFF_M = 30;
/** it stands there from when you're this far off: too far to see it come from nowhere (m) */
const WAITS_FROM_M = 1500;
/** it reaches a bridge when you're this far short of it: under your nose, with the bridge in full view (m) */
const BEFORE_BRIDGE_M = 85;
/** it draws level with you this far from the last station (m) */
const LAST_M = 470;
/** it's on its way this long before a meeting (s), and first seen no nearer to you than this, ahead of you or behind (m) */
const LEAD_S = 60;
const APART_M = { ahead: 750, behind: 180 };
/** out of sight: this far ahead of you, or behind (m) */
const GONE_AHEAD_M = 1500;
const GONE_BEHIND_M = 350;
/** so far behind that it's not catching you up, however fast it goes (m) */
const LEFT_BEHIND_M = 900;
/** slower than this you're as good as standing (m/s) */
const MOVING = 1.5;

interface Meeting {
  /** where you are, along the road, and where the engine is, along the line */
  d: number;
  s: number;
  /** +1: the way you're going; -1: toward you */
  dir: 1 | -1;
  /** it stands there until you come */
  waits?: true;
  /** the train that was at the meeting before this one goes on to it */
  same?: true;
}

export interface TrainAt {
  /** the front of the engine, along the line */
  s: number;
  dir: 1 | -1;
  /** m/s */
  v: number;
}

export class TrainRun {
  /** null while it's out of sight */
  train: TrainAt | null = null;
  private meeting: Meeting | null = null;
  /** in the order you come to them */
  private meetings: Meeting[];
  private pace: number | null = null;

  constructor(
    route: Route,
    private rail: Rail,
  ) {
    const [first, halfway, last] = rail.stations;
    const bridges = rail.crossings.map((c): Meeting => ({ d: c.d - BEFORE_BRIDGE_M, s: c.s, dir: 1 }));
    const waiting = (at: typeof first): Meeting => ({ d: at.d + FRONT_M - SETS_OFF_M, s: at.s + FRONT_M, dir: 1, waits: true });
    const level = Math.min(last.d, route.lengthM) - LAST_M;
    this.meetings = [waiting(first), { ...bridges[0], dir: -1 }, waiting(halfway), { ...bridges[1], same: true }, { ...bridges[2], dir: -1 }, { d: level, s: rail.sAt(level), dir: 1 }];
  }

  /** Move on by `dt` seconds, for a rider at distance d along the road doing `v` m/s: 0 for one who isn't on it, but near d. */
  step(dt: number, d: number, v: number): TrainAt | null {
    this.pace = v < MOVING ? null : this.pace == null ? v : this.pace + (v - this.pace) * (1 - Math.exp(-dt / STEADY_S));
    if (this.train) this.run(dt, d, this.pace ?? v);
    else this.wait(d, this.pace ?? v);
    return this.train;
  }

  private run(dt: number, d: number, v: number) {
    const t = this.train!;
    if (this.meeting?.waits) {
      if (d < this.meeting.d || v < MOVING) {
        if (this.outOfSight(d, v)) this.train = this.meeting = null;
        return;
      }
      const next = this.meetings[this.meetings.indexOf(this.meeting) + 1];
      this.meeting = next.same ? next : null;
    }
    // once it's met you, it draws away, to be in good time for the next meeting
    let want = Math.min(FASTEST, Math.max(CRUISE, v + FASTER));
    if (this.meeting) {
      const left = (this.meeting.s - t.s) * t.dir;
      const you = this.meeting.d - d;
      // met, or you've gone past already
      if (left <= 0 || you < 0) this.meeting = null;
      // arrive together, whatever you do to your speed
      else want = Math.min(FASTEST, Math.max(SLOWEST, (left / Math.max(you, 1)) * v));
    }
    const room = Math.max(0, (t.dir > 0 ? this.rail.lengthM - t.s : t.s) - SHORT_OF_END_M);
    want = Math.min(want, Math.sqrt(2 * BRAKES * room));
    // from standing it takes a while to get going
    const pull = t.v < SLOWEST ? SETS_OFF : EASE;
    t.v += Math.min(pull * dt, Math.max(-EASE * dt, want - t.v));
    t.s += t.dir * Math.min(room, t.v * dt);
    if (room < 0.05) t.v = 0;
    if (!this.meeting && this.outOfSight(d, v)) this.train = null;
  }

  private outOfSight(d: number, v: number) {
    const { s: front, dir, v: speed } = this.train!;
    const tail = front - dir * TRAIN_M;
    const you = this.rail.sAt(d);
    const behind = you - Math.max(front, tail);
    // one that waits at a station is as good as gone once you're past it
    return Math.min(front, tail) > you + GONE_AHEAD_M || behind > LEFT_BEHIND_M || (behind > GONE_BEHIND_M && (dir < 0 || (speed <= v && speed > 0)));
  }

  private wait(d: number, v: number) {
    const next = this.meetings.find((m) => m.d >= d);
    if (next?.waits) {
      if (next.d - d < WAITS_FROM_M) this.start(next.s, next.dir, 0, next);
      return;
    }
    if (v < MOVING) {
      // you're by the beach on another road, or stopped on the way there: one stands at the end of the line
      const end = this.rail.lengthM;
      if (this.rail.sAt(d) > end - WAITS_FROM_M) this.start(end - SHORT_OF_END_M, 1, 0, null);
      return;
    }
    if (!next) return;
    const lead = (next.d - d) / v;
    // overtaking you takes some extra speed
    const speed = Math.min(FASTEST, next.dir > 0 ? Math.max(CRUISE, v + 7) : CRUISE);
    if (lead > LEAD_S || lead * (speed - next.dir * v) < (next.dir > 0 ? APART_M.behind : APART_M.ahead)) return;
    this.start(next.s - next.dir * speed * lead, next.dir, speed, next);
  }

  private start(s: number, dir: 1 | -1, v: number, meeting: Meeting | null) {
    this.train = { s, dir, v };
    this.meeting = meeting;
  }
}
