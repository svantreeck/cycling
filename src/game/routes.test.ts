import { describe, expect, it } from 'vitest';
import { climbStats, elevationAhead, getRoute, lapPos, lapsDone, nextSegment, ROUTE_IDS, routeAt, SAMPLE_M, segmentsOf } from './routes';

describe('routes', () => {
  it.each(ROUTE_IDS)('%s is a closed loop: the path and the height both come back to the start', (id) => {
    const r = getRoute(id);
    const start = routeAt(r, 0);
    const end = routeAt(r, r.lengthM - 0.01);
    expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeLessThan(SAMPLE_M + 0.5);
    expect(Math.abs(end.y - start.y)).toBeLessThan(0.5);
    // a lap later, you're in the same place
    const a = routeAt(r, 1234);
    const b = routeAt(r, 1234 + r.lengthM * 3);
    expect(b.x).toBeCloseTo(a.x, 3);
    expect(b.y).toBeCloseTo(a.y, 3);
  });

  it.each(ROUTE_IDS)('%s samples are evenly spaced along the road', (id) => {
    const r = getRoute(id);
    for (let i = 1; i < r.xs.length; i += 97) {
      const step = Math.hypot(r.xs[i] - r.xs[i - 1], r.zs[i] - r.zs[i - 1]);
      expect(step).toBeGreaterThan(SAMPLE_M * 0.98);
      expect(step).toBeLessThan(SAMPLE_M * 1.02);
    }
  });

  it('heights follow the gradient', () => {
    const r = getRoute('emberwood');
    const d = 5000;
    const rise = routeAt(r, d + 10).y - routeAt(r, d).y;
    expect((rise / 10) * 100).toBeCloseTo(routeAt(r, d + 5).grade, 0);
  });

  it('the three routes have the planned characters', () => {
    const valley = getRoute('valley');
    const rolling = getRoute('rolling');
    const ember = getRoute('emberwood');
    expect(valley.lengthM).toBe(10_000);
    expect(rolling.lengthM).toBe(15_000);
    expect(ember.lengthM).toBe(14_000);
    // flat: no climb, gentle gradients
    expect(segmentsOf(valley, 'climb')).toHaveLength(0);
    expect(Math.max(...valley.grades.map(Math.abs))).toBeLessThan(1.5);
    // Emberpeak: over 3 km at about 6%
    const peak = climbStats(ember, segmentsOf(ember, 'climb')[0]);
    expect(peak.lengthM).toBeGreaterThan(3000);
    expect(peak.avgGrade).toBeGreaterThan(5);
    expect(peak.avgGrade).toBeLessThan(8);
    expect(ember.ascentM).toBeGreaterThan(rolling.ascentM * 0.8);
    expect(rolling.ascentM).toBeGreaterThan(valley.ascentM * 2);
  });

  it('counts laps and wraps the position', () => {
    const r = getRoute('valley');
    expect(lapsDone(r, 9_999)).toBe(0);
    expect(lapsDone(r, 25_000)).toBe(2);
    expect(lapPos(r, 25_000)).toBe(5_000);
  });

  it('finds the climb ahead, across the finish line too', () => {
    const r = getRoute('emberwood');
    expect(nextSegment(r, 1000, 'climb')).toMatchObject({ on: false, toStartM: 2450 });
    expect(nextSegment(r, 5000, 'climb')?.on).toBe(true);
    expect(nextSegment(r, 5000, 'climb')?.progress).toBeCloseTo((5000 - 3450) / 3450, 3);
    // past the summit: the next one is on the next lap
    expect(nextSegment(r, 8000, 'climb')?.toStartM).toBe(14_000 - 8000 + 3450);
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
  it.each(ROUTE_IDS)('%s: sprints are short and flat, apart from the climbs and the start line', (id) => {
    const r = getRoute(id);
    for (const s of segmentsOf(r, 'sprint')) {
      expect(s.endM - s.startM).toBeGreaterThanOrEqual(200);
      expect(s.endM - s.startM).toBeLessThanOrEqual(400);
      for (let d = s.startM; d <= s.endM; d += 10) expect(Math.abs(routeAt(r, d).grade)).toBeLessThan(2.5);
      for (const c of segmentsOf(r, 'climb')) expect(s.endM < c.startM - 200 || s.startM > c.endM + 200).toBe(true);
      expect(s.startM).toBeGreaterThan(300);
      expect(s.endM).toBeLessThan(r.lengthM - 300);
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
