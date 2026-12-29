import { routeAt } from '../game/routes';
import { worldRoads } from '../game/world/roads';
import { railFor } from './rail';
import { SHORT_OF_END_M, TRAIN_M, TrainRun, type TrainAt } from './trainRun';

const { route } = worldRoads().roads.hills;
const rail = railFor(route)!;
const [town, halfway, beach] = rail.stations;

/** ride from the start of the road to its end, at `speed(d)`, looking at the train each time it's moved */
function ride(speed: (d: number, t: number) => number, look: (d: number, train: TrainAt | null, before: TrainAt | null) => void, from = 0, to = route.lengthM) {
  const run = new TrainRun(route, rail);
  const dt = 0.1;
  let before: TrainAt | null = null;
  for (let d = from, t = 0; d < to && t < 20_000; t += dt) {
    const v = speed(d, t);
    d += v * dt;
    const at = run.step(dt, d, v);
    look(d, at, before);
    before = at && { ...at };
  }
  return run;
}
/** meters from the rider to a point of the line */
const away = (d: number, s: number) => {
  const [r, p] = [routeAt(route, d), rail.at(s)];
  return Math.hypot(r.x - p.x, r.z - p.z);
};
/** the bridges it goes over with you a little short of them */
const watch = (seen: number[], nearer = 220) => (d: number, now: TrainAt | null, was: TrainAt | null) => {
  if (!now || !was) return;
  rail.crossings.forEach((c, i) => {
    // the rest of the train is still to come
    if ((was.s - c.s) * (now.s - c.s) <= 0 && c.d - d > 20 && c.d - d < nearer) seen.push(i);
  });
};

describe.each([
  ['a gentle ride', () => 5],
  ['a steady ride', () => 8.5],
  ['a fast ride', () => 13],
  ['an uneven ride', (d: number) => 8 + 4 * Math.sin(d / 130)],
])('%s', (_name, speed) => {
  it('sees the train go over every bridge as it rides up to it', () => {
    const seen: number[] = [];
    ride(speed, watch(seen));
    expect(seen).toEqual([0, 1, 2]);
  });

  it('finds it waiting at the stations by the town and halfway, to set off as you come by', () => {
    for (const { d: at, s } of [town, halfway]) {
      let [stood, left] = [0, Infinity];
      ride(speed, (d, now) => {
        if (!now || d < at - 300 || d > at + 200) return;
        if (now.v === 0) {
          stood++;
          // along the whole platform
          expect(now.s - s).toBeGreaterThan(30);
          expect(now.s - TRAIN_M - s).toBeLessThan(-30);
          expect(d).toBeLessThan(at + 40);
        } else left = Math.min(left, d);
      });
      expect(stood).toBeGreaterThan(20);
      expect(left).toBeLessThan(at + 40);
    }
  });

  it('never sees it appear, vanish or jump', () => {
    ride(speed, (d, now, was) => {
      if (now && was) expect(Math.abs(now.s - was.s)).toBeLessThan(4);
      else if (now || was) {
        const at = (now ?? was)!;
        const you = rail.sAt(d);
        // well behind you, or a long way ahead; or it was there before you came out of the town
        const ahead = Math.min(at.s, at.s - at.dir * TRAIN_M) - you;
        expect(ahead < -100 || ahead > 700 || d < 5, `${Math.round(ahead)} m ahead at ${Math.round(d)} m`).toBe(true);
      }
    });
  });

  it('is overtaken by it on the way down to the beach, and finds it standing there', () => {
    let level = Infinity;
    const run = ride(speed, (d, now) => {
      if (now && d > route.lengthM - 900) level = Math.min(level, away(d, now.s));
    });
    expect(level).toBeLessThan(70);
    const { s, v } = run.train!;
    expect(rail.lengthM - s).toBeLessThan(SHORT_OF_END_M + 12);
    expect(v).toBeLessThan(4);
    expect(Math.abs(s - TRAIN_M / 2 - beach.s)).toBeLessThan(20);
  });
});

it('stands at the end of the line for one who comes by the beach on another road, and is gone once they are far off', () => {
  const run = new TrainRun(route, rail);
  for (let t = 0; t < 60; t += 0.1) run.step(0.1, route.lengthM, 0);
  expect(run.train).toEqual({ s: rail.lengthM - SHORT_OF_END_M, dir: 1, v: 0 });
  // no train for one who's nearest to the middle of the round
  const other = new TrainRun(route, rail);
  for (let t = 0; t < 60; t += 0.1) other.step(0.1, 8500, 0);
  expect(other.train).toBeNull();
});

it('carries on when you stop, and is back in time once you ride again', () => {
  const seen: number[] = [];
  // a two-minute stop between the first station and the first bridge
  let stopped = 0;
  ride((d) => (d > 2100 && stopped < 120 ? ((stopped += 0.1), 0) : 8), watch(seen, 400));
  expect(seen).toEqual([0, 1, 2]);
});

it('lets go of a train left far behind, so the next bridge has one', () => {
  const run = new TrainRun(route, rail);
  for (let t = 0; t < 5; t += 0.1) run.step(0.1, 0, 8);
  // the rider is suddenly much further on (a ride picked up again)
  let met = false;
  for (let d = 1900; d < 2660; d += 0.8) {
    const at = run.step(0.1, d, 8);
    if (at && Math.abs(at.s - rail.crossings[0].s) < 5) met = true;
  }
  expect(met).toBe(true);
});
