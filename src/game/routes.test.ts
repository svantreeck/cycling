import { describe, expect, it } from 'vitest';
import { climbLeft, climbStats, elevationAhead, facingAt, getRoute, lapPos, lapsDone, nextSegment, ROUTE_IDS, routeAt, segmentsOf } from './routes';
import { BENDS, EMBER_AT, SWITCHBACKS_AT } from './emberLoop';
import { steadySpeed, stepSpeed } from './physics';
import { ROLLERS } from './rollers';
import { LAKE_AT, lakeD, SQUARE } from './lakeLoop';
import type { Route } from './routes';

describe('routes', () => {
  it.each(ROUTE_IDS)('%s is a closed loop: the path and the height both come back to the start', (id) => {
    const r = getRoute(id);
    const start = routeAt(r, 0);
    const end = routeAt(r, r.lengthM - 0.01);
    expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeLessThan(r.stepM + 0.5);
    expect(Math.abs(end.y - start.y)).toBeLessThan(0.5);
    // a lap later, you're in the same place
    const a = routeAt(r, 1234);
    const b = routeAt(r, 1234 + r.lengthM * 3);
    expect(b.x).toBeCloseTo(a.x, 3);
    expect(b.y).toBeCloseTo(a.y, 3);
  });

  it('says how much of a climb is left, and how steep it is from here', () => {
    const r = getRoute('lake');
    const [c] = segmentsOf(r, 'climb');
    const whole = climbStats(r, c);
    for (const pos of [0, c.startM]) {
      expect(climbLeft(r, c, pos).gainM).toBeCloseTo(whole.gainM, 5);
      expect(climbLeft(r, c, pos).avgGrade).toBeCloseTo(whole.avgGrade, 5);
    }
    let last = whole.gainM;
    for (let d = c.startM + 20; d < c.endM; d += 20) {
      const { gainM } = climbLeft(r, c, d);
      expect(gainM).toBeLessThan(last);
      last = gainM;
    }
    // it finishes steeper than it starts
    expect(climbLeft(r, c, c.endM - 200).avgGrade).toBeGreaterThan(whole.avgGrade + 1);
    expect(climbLeft(r, c, c.endM)).toEqual({ gainM: 0, avgGrade: 0 });
  });

  it.each(ROUTE_IDS)('a rider on %s turns smoothly, the way the road goes', (id) => {
    const r = getRoute(id);
    const turn = (a: { x: number; z: number }, b: { x: number; z: number }) => (Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)) * 180) / Math.PI;
    let last = facingAt(r, -0.1);
    // the most of each, and where
    const [turning, facing] = [{ most: 0, d: 0 }, { most: 0, d: 0 }];
    for (let d = 0; d < r.lengthM; d += 0.1) {
      const now = facingAt(r, d);
      const { dx, dz } = routeAt(r, d);
      for (const [of, by] of [[turning, turn(last, now)], [facing, turn(now, { x: dx, z: dz })]] as const) if (!(by <= of.most)) [of.most, of.d] = [by, d];
      last = now;
    }
    expect(turning.most, `turning at ${turning.d} m`).toBeLessThan(1);
    expect(facing.most, `facing at ${facing.d} m`).toBeLessThan(12);
  });

  it.each(ROUTE_IDS)('%s samples are evenly spaced along the road', (id) => {
    const r = getRoute(id);
    for (let i = 1; i < r.xs.length; i += 97) {
      const step = Math.hypot(r.xs[i] - r.xs[i - 1], r.zs[i] - r.zs[i - 1]);
      expect(step).toBeGreaterThan(r.stepM * 0.98);
      expect(step).toBeLessThan(r.stepM * 1.02);
    }
  });

  it('heights follow the gradient', () => {
    const r = getRoute('emberwood');
    const d = 5000;
    const rise = routeAt(r, d + 10).y - routeAt(r, d).y;
    expect((rise / 10) * 100).toBeCloseTo(routeAt(r, d + 5).grade, 0);
  });

  it('the routes have the planned characters', () => {
    const valley = getRoute('valley');
    const rolling = getRoute('rolling');
    const ember = getRoute('emberwood');
    expect(valley.lengthM).toBe(10_000);
    expect(rolling.lengthM).toBe(11_500);
    expect(ember.lengthM).toBeGreaterThan(16_500);
    expect(ember.lengthM).toBeLessThan(17_500);
    // flat: no climb, gentle gradients
    expect(segmentsOf(valley, 'climb')).toHaveLength(0);
    expect(Math.max(...valley.grades.map(Math.abs))).toBeLessThan(1.5);
    // Emberpeak: 6 km at 5%
    const peak = climbStats(ember, segmentsOf(ember, 'climb')[0]);
    expect(peak.lengthM).toBe(6000);
    expect(peak.avgGrade).toBeCloseTo(5, 1);
    // the rollers: no long climb
    expect(segmentsOf(rolling, 'climb')).toHaveLength(0);
    // timed: three of them, the last the hardest, and all well short of the lake's climb
    const gains = segmentsOf(rolling, 'hill').map((h) => climbStats(rolling, h).gainM);
    expect(gains).toHaveLength(3);
    expect(Math.max(...gains)).toBe(gains[2]);
    const [cascade] = segmentsOf(getRoute('lake'), 'climb').map((c) => climbStats(getRoute('lake'), c));
    expect(gains[2]).toBeLessThan(cascade.gainM * 0.6);
    expect(cascade.gainM).toBeLessThan(peak.gainM * 0.6);
    expect(ember.ascentM).toBeGreaterThan(rolling.ascentM * 2);
    expect(rolling.ascentM).toBeGreaterThan(valley.ascentM * 2);
  });

  it('keeps every time ever saved under its id, but starts the rollers and Emberwood afresh on their new hills', () => {
    const ids = (id: 'valley' | 'rolling' | 'emberwood' | 'lake') => [...getRoute(id).segments, getRoute(id).lap].map((s) => s.id);
    expect(ids('valley')).toEqual(['valley:sprint:millrace-straight', 'valley:sprint:ferry-lane', 'valley:sprint:reedbank-sprint', 'valley:lap']);
    expect(ids('emberwood')).toEqual(['emberwood-2:emberpeak', 'emberwood-2:sprint:cinder-straight', 'emberwood-2:lap']);
    expect(ids('lake')).toEqual(['lake:cascade-climb', 'lake:sprint:beach-parade', 'lake:sprint:harbour-street', 'lake:lap']);
    for (const id of ids('rolling')) expect(id).toMatch(/^rolling-3:/);
  });

  it('counts laps and wraps the position', () => {
    const r = getRoute('valley');
    expect(lapsDone(r, 9_999)).toBe(0);
    expect(lapsDone(r, 25_000)).toBe(2);
    expect(lapPos(r, 25_000)).toBe(5_000);
  });

  it('finds the climb ahead, across the finish line too', () => {
    const r = getRoute('emberwood');
    const { foot, top } = EMBER_AT;
    expect(nextSegment(r, 1000, 'climb')).toMatchObject({ on: false, toStartM: foot - 1000 });
    expect(nextSegment(r, 5000, 'climb')?.on).toBe(true);
    expect(nextSegment(r, 5000, 'climb')?.progress).toBeCloseTo((5000 - foot) / 6000, 3);
    // past the summit: the next one is on the next lap
    expect(nextSegment(r, top + 100, 'climb')?.toStartM).toBe(r.lengthM - top - 100 + foot);
    expect(nextSegment(getRoute('valley'), 0, 'climb')).toBeNull();
  });

  it('gives the elevation ahead for the strip', () => {
    const r = getRoute('emberwood');
    const strip = elevationAhead(r, 3000, 3000, 31);
    expect(strip).toHaveLength(31);
    expect(strip[0].d).toBe(3000);
    expect(strip[30].d).toBe(6000);
    expect(strip[30].y).toBeGreaterThan(strip[0].y + 100);
  });
});

describe('sprints', () => {
  it.each(ROUTE_IDS)('%s: sprints are short and flat, apart from the climbs, the hills and the start line', (id) => {
    const r = getRoute(id);
    for (const s of segmentsOf(r, 'sprint')) {
      expect(s.endM - s.startM).toBeGreaterThanOrEqual(200);
      expect(s.endM - s.startM).toBeLessThanOrEqual(400);
      for (let d = s.startM; d <= s.endM; d += 10) expect(Math.abs(routeAt(r, d).grade)).toBeLessThan(2.5);
      for (const c of [...segmentsOf(r, 'climb'), ...segmentsOf(r, 'hill')]) expect(s.endM < c.startM - 200 || s.startM > c.endM + 200).toBe(true);
      expect(s.startM).toBeGreaterThan(300);
      // far enough for its result to have been read before the lap's comes up
      expect(s.endM).toBeLessThan(r.lengthM - 150);
    }
  });

  it('segments list climbs and sprints in order, and nextSegment finds the one ahead or underway', () => {
    const r = getRoute('emberwood');
    expect(r.segments.map((s) => s.kind)).toEqual(['climb', 'sprint']);
    const s = segmentsOf(r, 'sprint')[0];
    expect(nextSegment(r, s.startM - 100)).toMatchObject({ seg: { id: s.id }, toStartM: 100, on: false });
    expect(nextSegment(r, s.startM + 150)).toMatchObject({ seg: { id: s.id }, on: true, progress: 0.5 });
    // past the sprint, the next is the climb on the next lap
    expect(nextSegment(r, s.endM + 10)).toMatchObject({ seg: { kind: 'climb' }, toStartM: r.lengthM - s.endM - 10 + segmentsOf(r, 'climb')[0].startM });
    expect(nextSegment(r, s.endM + 10, 'sprint')?.seg.id).toBe(s.id);
  });
});

/** how far the road turns between two distances, in degrees, right positive */
function turnOf(r: Route, from: number, to: number) {
  let sum = 0;
  for (let d = from; d < to; d += 1) {
    const [a, b] = [routeAt(r, d), routeAt(r, d + 1)];
    sum += Math.asin(a.dx * b.dz - a.dz * b.dx);
  }
  return (sum * 180) / Math.PI;
}

describe('Hollowbrook', () => {
  const r = getRoute('rolling');
  const thornback = ROLLERS[ROLLERS.length - 1];

  it('has twelve rollers, none of them steep, and one of them bigger than the rest', () => {
    expect(ROLLERS).toHaveLength(12);
    for (const h of ROLLERS) {
      const most = h === thornback ? 5.2 : 4.4;
      for (let d = h.foot; d < h.dip; d += 5) expect(Math.abs(routeAt(r, d).grade), `at ${d} m`).toBeLessThan(most);
      // 20 to 40 feet
      const gain = routeAt(r, h.top).y - routeAt(r, h.foot).y;
      expect(gain).toBeGreaterThan(h === thornback ? 14 : 5.5);
      expect(gain).toBeLessThan(h === thornback ? 17 : 12.5);
    }
    // about as hilly as a hilly day across Iowa: 40 to 60 feet to the mile
    const feetPerMile = (r.ascentM * 3.281) / (r.lengthM / 1609);
    expect(feetPerMile).toBeGreaterThan(40);
    expect(feetPerMile).toBeLessThan(60);
  });

  it.each([
    ['a big rider', { heightCm: 198, weightKg: 113 }, 185],
    ['a big rider, harder', { heightCm: 198, weightKg: 113 }, 230],
    ['a lighter rider', { heightCm: 175, weightKg: 77 }, 185],
  ])('%s runs out of momentum about halfway up', (_name, rider, watts) => {
    let v = steadySpeed(watts, rider);
    const speeds: [number, number][] = [];
    for (let d = 0; d < r.lengthM; d += v * 0.2) {
      v = stepSpeed(v, watts, 0.2, rider, undefined, routeAt(r, d).grade);
      speeds.push([d, v]);
    }
    const spent = ROLLERS.map((h) => {
      const climb = speeds.filter(([d]) => d >= h.foot && d <= h.top);
      // the speed it would settle at: spent once three quarters of what's over that has gone
      const settles = steadySpeed(watts, rider, undefined, h.up);
      const [d] = climb.find(([, u]) => u - settles < (climb[0][1] - settles) / 4)!;
      return (d - h.foot) / (h.top - h.foot);
    });
    spent.forEach((share, i) => {
      expect(share, `hill ${i + 1}`).toBeGreaterThan(0.33);
      expect(share, `hill ${i + 1}`).toBeLessThan(0.72);
    });
    expect(spent.reduce((a, b) => a + b, 0) / spent.length).toBeCloseTo(0.55, 0);
  });
});

describe('Emberpeak', () => {
  const r = getRoute('emberwood');
  const { foot, top } = EMBER_AT;

  it('is steady enough to hold one power all the way, and a little steeper in the second half', () => {
    const over = (a: number, b: number) => ((routeAt(r, b).y - routeAt(r, a).y) / (b - a)) * 100;
    for (let d = foot + 150; d < top - 250; d += 50) expect(routeAt(r, d).grade, `at ${d} m`).toBeGreaterThan(4);
    for (let d = foot; d < top; d += 50) expect(routeAt(r, d).grade, `at ${d} m`).toBeLessThan(6);
    const [first, second] = [over(foot, foot + 3000), over(foot + 3000, top)];
    expect(second - first).toBeGreaterThan(0.5);
    expect(second - first).toBeLessThan(1.5);
  });

  it('has two sets of switchbacks, of four hairpins each', () => {
    expect(BENDS).toHaveLength(8);
    BENDS.forEach((d, i) => {
      expect(Math.abs(turnOf(r, d - 40, d + 40)), `bend ${i + 1}`).toBeGreaterThan(150);
      const [a, b] = SWITCHBACKS_AT[i < 4 ? 0 : 1];
      expect(d).toBeGreaterThan(a);
      expect(d).toBeLessThan(b);
      expect(d).toBeGreaterThan(foot);
      expect(d).toBeLessThan(top);
    });
    // left and right by turns
    for (const i of [1, 2, 3, 5, 6, 7]) expect(turnOf(r, BENDS[i] - 40, BENDS[i] + 40) * turnOf(r, BENDS[i - 1] - 40, BENDS[i - 1] + 40)).toBeLessThan(0);
  });

  it('has 3 km to warm up in first, the village on the level at the top, and a way down that is never too steep', () => {
    expect(foot).toBeGreaterThan(2800);
    for (let d = 0; d < foot - 50; d += 50) expect(Math.abs(routeAt(r, d).grade)).toBeLessThan(2);
    for (let d = top + 20; d < top + 500; d += 20) expect(Math.abs(routeAt(r, d).grade)).toBeLessThan(0.3);
    expect(Math.min(...r.grades)).toBeGreaterThan(-7);
  });
});

describe('the lake', () => {
  const r = getRoute('lake');
  const turned = (from: number, to: number) => turnOf(r, from, to);

  it('is a lap of under 12 km', () => {
    expect(r.lengthM).toBeGreaterThan(11_500);
    expect(r.lengthM).toBeLessThan(12_000);
  });

  it('goes round the square in five right-angled corners: left, right, right, right, left', () => {
    const { x0, x1, z0, z1 } = SQUARE;
    const mid = (z0 + z1) / 2;
    const corners = [[x0, mid], [x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z], i) => (i ? lakeD(x, z) : lakeD(x0 - 6, mid - 6)));
    corners.forEach((d, i) => expect(turned(d - 22, d + 22), `corner ${i + 1}`).toBeCloseTo(i % 4 ? 90 : -90, -1));
  });

  it('climbs in four hairpins, steepest at the end', () => {
    const [climb] = segmentsOf(r, 'climb');
    const { lengthM, gainM, avgGrade } = climbStats(r, climb);
    expect(lengthM).toBeGreaterThan(650);
    expect(lengthM).toBeLessThan(750);
    expect(gainM).toBeGreaterThan(50);
    expect(avgGrade).toBeGreaterThan(7);
    expect(routeAt(r, climb.endM - 150).grade).toBeGreaterThan(9.5);
    // where it turns right round within 60 m
    let hairpins = 0;
    for (let d = climb.startM; d < climb.endM; d += 10) if (Math.abs(turned(d, d + 60)) > 140) (hairpins++, (d += 60));
    expect(hairpins).toBe(4);
  });

  it('is dead level through the town, and the lowest there', () => {
    const { from, to } = LAKE_AT.town;
    for (let d = from; d < r.lengthM + to; d += 10) expect(routeAt(r, d).y).toBeCloseTo(r.def.baseAltM, 1);
    expect(r.minY).toBeCloseTo(r.def.baseAltM, 1);
    // but for that it's never as low as the ground beside it would be then
    for (let d = to + 300; d < from - 300; d += 10) expect(routeAt(r, d).y, `at ${d} m`).toBeGreaterThan(r.def.baseAltM + 1.1);
  });

  it('comes down gently from the falls, and dips to the beach', () => {
    expect(Math.min(...r.grades)).toBeGreaterThan(-5);
    const beach = routeAt(r, LAKE_AT.beach).y;
    expect(beach).toBeLessThan(routeAt(r, LAKE_AT.beach - 900).y - 2);
    expect(beach).toBeLessThan(r.def.baseAltM + 2);
  });
});
