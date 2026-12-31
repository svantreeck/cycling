/**
 * Choose the other way at the last moment, and by then the road you're on is a meter or two away, as the two have begun to
 * part. You swerve over to it while you ride on, and so does a pacer, instead of being put there.
 */
import { smooth } from '../game/ease';
import { routeAt, type Route } from '../game/routes';
import { isTrip } from '../game/world/trip';

/** it takes this many meters, or fewer if there's grass between the roads before that, but at least so many */
const LONG_M = 14;
const SHORT_M = 7;
/** a road further off than this is somewhere else altogether (m) */
const NEAR_M = 5;

export class Swerve {
  private from = 0;
  private long = LONG_M;
  /** so far to the right of the new road, and so far along it, they were when it became theirs (m) */
  private by = 0;
  private on = 0;

  /** The road under someone at `d` becomes another one. */
  change(was: Route, now: Route, d: number) {
    const old = this.at(d);
    const [p, q] = [routeAt(was, old.d), routeAt(now, d)];
    const [x, z] = [p.x - p.dz * old.l - q.x, p.z + p.dx * old.l - q.z];
    const near = Math.hypot(x, z) < NEAR_M;
    this.by = near ? z * q.dx - x * q.dz : 0;
    this.on = near ? x * q.dx + z * q.dz : 0;
    const grass = isTrip(now) ? now.turns.find((t) => t.forks > d)?.forks : undefined;
    this.long = Math.max(SHORT_M, Math.min(LONG_M, (grass ?? Infinity) - d));
    this.from = d;
  }

  /** Where someone at `d` is: how far along the road, how far to the right of its middle, and going how far to the right with each meter ridden (m). */
  at(d: number): { d: number; l: number; veer: number } {
    const t = Math.min(1, Math.max(0, (d - this.from) / this.long));
    const left = 1 - smooth(t);
    return { d: d + this.on * left, l: this.by * left, veer: (-this.by * 6 * t * (1 - t)) / this.long };
  }
}
