import * as THREE from 'three/webgpu';
import { getRoute, ROUTE_IDS, routeAt } from '../game/routes';
import { ZONES } from '../game/zones';
import { AHEAD_M, gradeAhead, type GuideSeg } from './guide';
import { blockOf, blocksLit, RoadPaint, tintAt, type PaintState } from './roadPaint';

describe('the gradient paint', () => {
  it('is next to nothing by the wheels, builds up ahead, and is gone before the end', () => {
    expect(tintAt(1)).toBe(0);
    expect(tintAt(10)).toBeLessThan(0.06);
    expect(tintAt(80)).toBeGreaterThan(0.35);
    expect(tintAt(80)).toBeLessThan(0.45);
    expect(tintAt(250)).toBeCloseTo(tintAt(80), 5);
    expect(tintAt(AHEAD_M)).toBe(0);
  });
});

describe('the power blocks', () => {
  it('light up one for each zone, part of the way through the one you are in', () => {
    expect(blocksLit(0)).toBe(0);
    expect(blocksLit(0.275)).toBeCloseTo(0.5, 5);
    ZONES.slice(0, 6).forEach((z, i) => expect(blocksLit(z.maxPct / 100)).toBeCloseTo(i + 1, 5));
    expect(blocksLit(4)).toBe(6);
  });

  it('outline the zone a target is in', () => {
    expect(blockOf(0.5)).toBe(0);
    expect(blockOf(0.88)).toBe(2);
    expect(blockOf(1.5)).toBe(5);
    expect(blockOf(3)).toBe(5);
  });
});

describe.each(ROUTE_IDS)('painted on %s', (id) => {
  const route = getRoute(id);
  const steps: GuideSeg[] = [{ fromM: 0, toM: 1e6, color: '#2ecc71', frac: 0.88 }];
  const drawn = (s: Partial<PaintState> & { d: number }, inLight = false) => {
    const p = new RoadPaint(route, '#4a4e58');
    p.update(1, { grades: gradeAhead(route, s.d), guide: [], target: null, powerFrac: 0.8, camera: 'flow', ...s }, inLight);
    const { count } = p.mesh.geometry.drawRange;
    const [pos, col] = ['position', 'color'].map((a) => p.mesh.geometry.getAttribute(a) as THREE.BufferAttribute);
    const n = (count / 6) * 4;
    return { n, at: Array.from({ length: n }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i)), alpha: Array.from({ length: n }, (_, i) => col.getW(i)) };
  };

  it('stays on the road and is made of real numbers all the way round, start line and all', () => {
    for (const d of [0, 5, route.lengthM * 0.37, route.lengthM - 60, route.lengthM * 2 + 3]) {
      const { at, alpha } = drawn({ d, guide: steps, target: 0.88 });
      expect(at.length).toBeGreaterThan(400);
      const rider = routeAt(route, d);
      for (const p of at) {
        expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
        expect(Math.hypot(p.x - rider.x, p.z - rider.z)).toBeLessThan(AHEAD_M + 10);
      }
      for (const a of alpha) expect(a >= 0 && a <= 1).toBe(true);
    }
  });

  it('has room for the lot, with every step of a workout and arrows all the way', () => {
    const grades = gradeAhead(route, 100).map((g) => ({ ...g, grade: 9 }));
    const many = Array.from({ length: 60 }, (_, i) => ({ fromM: 100 + i * 7, toM: 107 + i * 7, color: '#2ecc71', frac: 1 }));
    expect(drawn({ d: 100, grades, guide: many, target: 1 }).n / 4).toBeLessThan(1400);
  });

  it('leaves flat road bare, and fades in where a climb or descent starts', () => {
    const grades = [0, 1.9, 6, 6, -1, -6].map((grade, i) => ({ fromM: 100 + i * 40, toM: 140 + i * 40, color: '#ff9800', grade }));
    const { n, at, alpha } = drawn({ d: 100, grades, powerFrac: null });
    expect(n).toBeGreaterThan(0);
    const foot = routeAt(route, 180);
    at.forEach((p, i) => {
      const away = Math.hypot(p.x - foot.x, p.z - foot.z);
      if (away < 3.2) expect(alpha[i]).toBeLessThan(0.05);
    });
    expect(drawn({ d: 100, grades: grades.slice(0, 2), powerFrac: null }).n).toBe(0);
  });

  it('shows no blocks without a ride', () => {
    expect(drawn({ d: 50, powerFrac: null, grades: [] }).n).toBe(0);
    expect(drawn({ d: 50, powerFrac: 0, grades: [] }).n).toBe(12 * 4);
    // and an outline round the target
    expect(drawn({ d: 50, powerFrac: 0, grades: [], target: 0.88 }).n).toBe(16 * 4);
  });

  it('is thinner where it mixes as light, to look the same', () => {
    const s = { d: 300, powerFrac: null };
    const [screen, light] = [drawn(s), drawn(s, true)];
    screen.alpha.forEach((a, i) => expect(light.alpha[i]).toBeLessThanOrEqual(a + 1e-3));
  });
});
