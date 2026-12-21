import { getRoute, routeAt } from '../game/routes';
import { railFor } from './rail';
import { HIDE_M, TRAIN_M, TrainRun, type TrainAt } from './trainRun';

const route = getRoute('rolling');
const rail = railFor(route)!;

/** ride `laps` laps, at `speed(d)`, looking at the train each time it's moved */
function ride(speed: (d: number, t: number) => number, laps: number, look: (d: number, train: TrainAt | null, before: TrainAt | null) => void, from = 0) {
  const run = new TrainRun(route, rail);
  const dt = 0.1;
  let before: TrainAt | null = null;
  for (let d = from, t = 0; d < laps * route.lengthM && t < 20_000; t += dt) {
    const v = speed(d, t);
    d += v * dt;
    const at = run.step(dt, d, v);
    look(d, at, before);
    before = at && { ...at };
  }
}
/** metres from the rider to a point of the line */
const away = (d: number, s: number) => {
  const [r, p] = [routeAt(route, d), rail.at(s)];
  return Math.hypot(r.x - p.x, r.z - p.z);
};

describe.each([
  ['a gentle ride', () => 5],
  ['a steady ride', () => 8.5],
  ['a fast ride', () => 13],
  ['an uneven ride', (d: number) => 8 + 4 * Math.sin(d / 130)],
])('%s', (_name, speed) => {
  it('sees the train go over every bridge as it rides up to it, lap after lap', () => {
    const seen: number[] = [];
    ride(speed, 2, (d, now, was) => {
      if (!now || !was) return;
      rail.crossings.forEach((c, i) => {
        if ((was.s - c.s) * (now.s - c.s) > 0) return;
        const short = c.d - (d % route.lengthM);
        // the rest of the train is still to come
        if (short > 20 && short < 220) seen.push(i);
      });
    });
    expect(seen).toEqual([0, 1, 2, 0, 1, 2]);
  });

  it('never sees it appear, vanish or jump', () => {
    ride(speed, 2, (d, now, was) => {
      if (now && was) expect(Math.abs(now.s - was.s)).toBeLessThan(4);
      else if (now || was) {
        const at = (now ?? was)!;
        const tail = at.s - at.dir * TRAIN_M;
        const inTunnel = [at.s, tail].some((s) => s < rail.mouths[0] || s > rail.mouths[1]);
        if (inTunnel) return;
        const you = rail.beside(d)!;
        // well behind you, or a long way ahead
        const ahead = Math.min(at.s, tail) - you;
        expect(ahead < -100 || ahead > 700, `${Math.round(ahead)} m ahead at ${Math.round(d)} m`).toBe(true);
      }
    });
  });

  it('is overtaken by it at the start of the next lap', () => {
    let level = Infinity;
    ride(speed, 1.2, (d, now) => {
      if (now && d > route.lengthM - 400 && d < route.lengthM + 900) level = Math.min(level, away(d, now.s));
    });
    expect(level).toBeLessThan(70);
  });
});

it('sends one by now and then while you wait at the start line, tunnel to out of sight', () => {
  const run = new TrainRun(route, rail);
  const passes = new Set<number>();
  let n = 0;
  let was: TrainAt | null = null;
  for (let t = 0; t < 600; t += 0.1) {
    const now = run.step(0.1, 0, 0);
    if (now && !was) {
      n++;
      expect(now.s).toBeCloseTo(rail.mouths[0] - HIDE_M, 0);
    }
    if (now && away(0, now.s) < 60) passes.add(n);
    was = now;
  }
  expect(passes.size).toBeGreaterThanOrEqual(2);
});

it('carries on when you stop, and is back in time once you ride again', () => {
  const seen: number[] = [];
  // a two-minute stop just short of the first bridge's meeting
  let stopped = 0;
  ride(
    (d) => (d > 3000 && stopped < 120 ? ((stopped += 0.1), 0) : 8),
    0.75,
    (d, now, was) => {
      if (now && was) rail.crossings.forEach((c, i) => (was.s - c.s) * (now.s - c.s) <= 0 && c.d - d > 0 && c.d - d < 400 && seen.push(i));
    },
  );
  expect(seen).toContain(1);
  expect(seen).toContain(2);
});

it('lets go of a train left far behind, so the next bridge has one', () => {
  const run = new TrainRun(route, rail);
  for (let t = 0; t < 5; t += 0.1) run.step(0.1, 0, 8);
  // the rider is suddenly much further on (a ride picked up again)
  let met = false;
  for (let d = 2600; d < 3340; d += 0.8) {
    const at = run.step(0.1, d, 8);
    if (at && Math.abs(at.s - rail.crossings[0].s) < 5) met = true;
  }
  expect(met).toBe(true);
});
