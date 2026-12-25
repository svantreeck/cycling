/**
 * When Hollowbrook's train runs. It's timed to meet you: overtaking you out of its tunnel at the start of each lap, and
 * going over each bridge just as you ride up to it. In between, once it's out of sight, it waits to be needed again.
 *
 * No three.js here, so the timing can be tested.
 */
import { lapPos, type Route } from '../game/routes';
import type { Rail } from './rail';

/** the whole train, buffers to buffers (m) */
export const TRAIN_M = 68;
/** its speed when nothing's to be met (m/s) */
const CRUISE = 17;
const SLOWEST = 5;
const FASTEST = 34;
/** your speed is averaged over about this long, as it goes up and down with the hills (s) */
const STEADY_S = 12;
/** how hard it speeds up and slows down (m/s²) */
const EASE = 2.2;
/** it reaches a bridge when you're this far short of it: under your nose, with the bridge in full view (m) */
const BEFORE_BRIDGE_M = 85;
/** it draws level with you this far into the lap (m) */
const LEVEL_AT_M = 260;
/** it sets off this long before a meeting (s), and never less than that, or you'd see it appear */
const LEAD_S = 60;
const LEAD_MIN_S = 32;
/** out of sight: this far ahead of you, or behind (m) */
const GONE_AHEAD_M = 1900;
const GONE_BEHIND_M = 350;
/** so far behind that it's not catching you up, however fast it goes (m) */
const LEFT_BEHIND_M = 900;
/** waiting at the start line, one goes by this often (s) */
const PASS_EVERY_S = 75;
/** deep enough in a tunnel to be out of sight (m) */
export const HIDE_M = 20;

interface Meeting {
  /** where you are, along the lap, and where the engine is, along the line */
  d: number;
  s: number;
  /** +1: the way you're going; -1: toward you */
  dir: 1 | -1;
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
  private meetings: Meeting[];
  private waited = PASS_EVERY_S;
  private pace: number | null = null;

  constructor(
    private route: Route,
    private rail: Rail,
  ) {
    this.meetings = [
      { d: LEVEL_AT_M, s: rail.sAt(LEVEL_AT_M), dir: 1 },
      // from behind you, then toward you, by turns
      ...rail.crossings.map((c, i): Meeting => ({ d: c.d - BEFORE_BRIDGE_M, s: c.s, dir: i % 2 ? -1 : 1 })),
      // and at the last station of a line that doesn't come round again
      ...(route.open ? rail.stations.slice(-1).map((x): Meeting => ({ d: x.d - BEFORE_BRIDGE_M, s: x.s, dir: rail.crossings.length % 2 ? -1 : 1 })) : []),
    ];
  }

  /** Move on by `dt` seconds, for a rider at distance d (any lap) doing `v` m/s. */
  step(dt: number, d: number, v: number): TrainAt | null {
    this.pace = v < 1.5 ? null : this.pace == null ? v : this.pace + (v - this.pace) * (1 - Math.exp(-dt / STEADY_S));
    if (this.train) this.run(dt, d, this.pace ?? v);
    else this.wait(dt, d, this.pace ?? v);
    return this.train;
  }

  private toGo(m: Meeting, d: number) {
    if (this.route.open) return m.d < d ? Infinity : m.d - d;
    return lapPos(this.route, m.d - d);
  }

  private run(dt: number, d: number, v: number) {
    const t = this.train!;
    // once it's met you, it draws away, to be in good time for the next meeting
    let want = Math.min(FASTEST, Math.max(CRUISE, v + 11));
    if (this.meeting) {
      const left = (this.meeting.s - t.s) * t.dir;
      const you = this.toGo(this.meeting, d);
      // met, or you've gone past already
      if (left <= 0 || you > this.route.lengthM / 2) this.meeting = null;
      // arrive together, whatever you do to your speed
      else want = Math.min(FASTEST, Math.max(SLOWEST, (left / Math.max(you, 1)) * v));
    }
    t.v += Math.min(EASE * dt, Math.max(-EASE * dt, want - t.v));
    t.s += t.dir * t.v * dt;

    const [a, b] = this.rail.mouths;
    const tail = t.s - t.dir * TRAIN_M;
    const inTunnel = t.dir > 0 ? tail > b + HIDE_M : tail < a - HIDE_M;
    if (inTunnel || (!this.meeting && this.outOfSight(d, v, tail))) this.train = null;
  }

  private outOfSight(d: number, v: number, tail: number) {
    const { s: front, dir, v: speed } = this.train!;
    const you = this.rail.beside(d);
    if (you == null) return false;
    const behind = you - Math.max(front, tail);
    return Math.min(front, tail) > you + GONE_AHEAD_M || behind > LEFT_BEHIND_M || (behind > GONE_BEHIND_M && (dir < 0 || speed <= v));
  }

  private wait(dt: number, d: number, v: number) {
    this.waited += dt;
    const [a, b] = this.rail.mouths;
    if (v < 1.5) {
      // stopped by the start line: one comes out of the tunnel now and then
      const you = this.rail.beside(d);
      if (this.waited > PASS_EVERY_S && you != null && you < this.rail.sAt(LEVEL_AT_M)) this.start(a - HIDE_M, 1, CRUISE, null);
      return;
    }
    const next = this.meetings.reduce((x, m) => (this.toGo(m, d) < this.toGo(x, d) ? m : x));
    const lead = this.toGo(next, d) / v;
    if (lead > LEAD_S) return;
    // overtaking you takes some extra speed
    const speed = Math.min(FASTEST, next.dir > 0 ? Math.max(CRUISE, v + 7) : CRUISE);
    const from = next.s - next.dir * speed * lead;
    // not out of its tunnel yet: it starts from there, when it's time
    const [mouth, hidden] = next.dir > 0 ? [a - HIDE_M, from < a - HIDE_M] : [b + HIDE_M, from > b + HIDE_M];
    if (hidden) return;
    const atMouth = Math.abs(from - mouth) < 60;
    if (atMouth || lead > LEAD_MIN_S) this.start(atMouth ? mouth : from, next.dir, speed, next);
  }

  private start(s: number, dir: 1 | -1, v: number, meeting: Meeting | null) {
    this.train = { s, dir, v };
    this.meeting = meeting;
    this.waited = 0;
  }
}
