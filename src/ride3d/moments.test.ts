import { getRoute, routeAt } from '../game/routes';
import { START_IDS, turnTaken, turnToChoose, tripRoute } from '../game/world/trip';
import { shotFor } from './chase';
import { HEADROOM_M } from './gates';
import { BACK_SEC, Moments, REST_SEC, ROUND_SEC, START_SEC, type Now } from './moments';
import { wayAhead } from './way';

const RIDES: Now = { junction: false, standing: false, still: false };
const rests: Now = { ...RIDES, standing: true };
const run = (m: Moments, sec: number, now: Now, each?: (sec: number) => void) => {
  for (let t = 0; t < sec; t += 1 / 30) {
    m.update(1 / 30, now);
    each?.(t);
  }
};

describe('at the start', () => {
  it('is what the picture shows until the ride begins, and then the view of the ride, for good', () => {
    const m = new Moments();
    expect(m.start).toBe(0);
    run(m, 20, { ...RIDES, waits: true });
    expect(m.start).toBe(1);
    // the picture fades first
    run(m, 0.3, RIDES);
    expect(m.start).toBe(1);
    let last = 1;
    run(m, START_SEC + 0.2, RIDES, () => {
      expect(last - m.start).toBeLessThan(0.02);
      last = m.start;
    });
    expect(m.start).toBe(0);
    run(m, 5, RIDES);
    expect(m.start).toBe(0);
  });

  it('is the view of the ride at once for who would rather have less motion', () => {
    const m = new Moments();
    run(m, 1, { ...RIDES, waits: true, still: true });
    expect(m.start).toBe(0);
  });
});

describe('at a junction', () => {
  it('rises gently, all the way up long before the roads part, and settles once you are past', () => {
    const m = new Moments();
    let last = 0;
    run(m, 4, { ...RIDES, junction: true }, () => {
      expect(m.rise - last).toBeLessThan(0.02);
      last = m.rise;
    });
    expect(m.rise).toBe(1);
    run(m, 5, RIDES);
    expect(m.rise).toBe(0);
  });

  it('turns back halfway without a jump when two of them are close together', () => {
    const m = new Moments();
    run(m, 5, { ...RIDES, junction: true });
    run(m, 2, RIDES);
    const half = m.rise;
    m.update(1 / 30, { ...RIDES, junction: true });
    expect(half).toBeGreaterThan(0.2);
    expect(Math.abs(m.rise - half)).toBeLessThan(0.02);
  });
});

describe.each(START_IDS)('from %s', (start) => {
  const route = tripRoute({ start, switched: [] });
  const arches = route.segments.flatMap((s) => [s.startM, s.endM]);

  it.each([4, 9, 14, 20, 28])('goes under every arch on the way to a junction, and sees the fork in time, at %d m/s', (v) => {
    for (const { parts } of route.turns.slice(0, 4)) {
      const m = new Moments();
      let risen = 0;
      for (let d = Math.max(0, parts - 1200); d < parts + 300; d += v / 30) {
        const turn = turnToChoose(route, d, v) ?? turnTaken(route, d, v);
        const { fork } = wayAhead({ route, d, v, turn, attempt: null, workout: null, gap: null });
        m.update(1 / 30, { ...RIDES, junction: !!fork && d > fork.arch + 10 });
        const { pos } = shotFor(route, () => -1000, d, 1.4, undefined, m);
        for (const a of arches) if (Math.abs(d - 8.5 - a) < 1.5) expect(pos.y - routeAt(route, a).y, `at ${a} m`).toBeLessThan(HEADROOM_M - 0.4);
        if (m.rise === 1 && !risen) risen = d;
      }
      expect(parts - risen).toBeGreaterThan(60);
    }
  });
});

describe('at rest', () => {
  it('sets off round you once you have stood still for a moment, and goes on for as long as you do', () => {
    const m = new Moments();
    run(m, REST_SEC - 0.2, rests);
    expect([m.close, m.round]).toEqual([0, 0]);
    run(m, 5, rests);
    expect(m.close).toBeCloseTo(1, 3);
    const from = m.round;
    run(m, ROUND_SEC, rests);
    expect(m.round - from).toBeCloseTo(2 * Math.PI, 1);
  });

  it('does not set off while you roll, however slowly, nor for a short stop', () => {
    const m = new Moments();
    for (let i = 0; i < 5; i++) {
      run(m, 3, rests);
      run(m, 0.5, RIDES);
    }
    expect([m.close, m.round]).toEqual([0, 0]);
  });

  it.each([1, 8, 20, 26, 33, 45, 52, 70])('is back behind you in time after %d s of going round, the shorter way and not through you', (sec) => {
    const m = new Moments();
    run(m, REST_SEC + sec, rests);
    const side = Math.sign(Math.sin(m.round));
    const route = getRoute('lake');
    const p = routeAt(route, 1000);
    let turned = 0;
    let last = Math.cos(m.round);
    run(m, BACK_SEC + 0.1, RIDES, () => {
      const { pos } = shotFor(route, () => -1000, 1000, 1.4, undefined, m);
      expect(Math.hypot(pos.x - p.x, pos.z - p.z)).toBeGreaterThan(2.8);
      // it stays on the side it's on, and only ever gets further behind you
      if (Math.abs(Math.sin(m.round)) > 0.01) expect(Math.sign(Math.sin(m.round))).toBe(side);
      expect(Math.cos(m.round)).toBeGreaterThanOrEqual(last - 1e-9);
      last = Math.cos(m.round);
      turned++;
    });
    expect(turned / 30).toBeLessThan(1.5);
    expect([m.close, m.round]).toEqual([0, 0]);
  });

  it('starts over when you stop again', () => {
    const m = new Moments();
    run(m, REST_SEC + 20, rests);
    run(m, 0.5, RIDES);
    run(m, REST_SEC - 0.5, rests);
    expect(m.close).toBe(0);
    run(m, 5, rests);
    expect(m.close).toBeCloseTo(1, 3);
  });
});

it('stays behind you for someone who wants less motion', () => {
  const m = new Moments();
  run(m, 10, { junction: true, standing: true, still: true });
  expect([m.rise, m.close, m.round]).toEqual([0, 0, 0]);
});
