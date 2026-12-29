import { describe, expect, it } from 'vitest';
import { getRoute, routeAt } from '../game/routes';
import { worldRoads } from '../game/world/roads';
import { CROSSWALK_M } from './lake/crosswalks';
import { nearestAlong } from './pathPlan';
import { ROAD_HALF } from './roadSurface';
import { CROSSING_M, onTee, teeOn, tees } from './tee';

interface At {
  x: number;
  z: number;
}
const apart = (a: At, b: At) => Math.hypot(a.x - b.x, a.z - b.z);

it('is wherever a street leaves another round a corner', () => {
  expect(tees()).toHaveLength(worldRoads().exits.filter((e) => e.corner).length);
  expect(tees().length).toBeGreaterThan(0);
  expect(teeOn(getRoute('lake'))).toBeUndefined();
});

describe.each(tees().map((tee) => ({ tee, name: `${tee.side.name} off ${tee.main.name}` })))('$name', ({ tee }) => {
  const { side, main, sgn, from, to, own, deep, street, corners, rows, paint } = tee;
  const offMain = ({ x, z }: At) => Math.abs(nearestAlong(main, x, z, from).l);
  /** is it on the pavement of either, or between them? */
  const paved = (p: At, margin = 0) => {
    const { d, l } = nearestAlong(side, p.x, p.z, own + 5);
    return offMain(p) < ROAD_HALF + margin || onTee(tee, p.x, p.z, margin) || (d > own - 0.1 && Math.abs(l) < ROAD_HALF + margin);
  };

  it('has curbs that go on into those of both streets', () => {
    expect([teeOn(side), teeOn(main)]).toEqual([tee, tee]);
    corners.forEach(({ at, g, long }, k) => {
      const [on, off] = [routeAt(main, [from, to][k]), routeAt(side, own)];
      expect(apart(at(0), on)).toBeLessThan(0.01);
      expect(apart(at(long), off)).toBeLessThan(0.01);
      // round the second one the other way
      expect(at(0).dx * on.dx + at(0).dz * on.dz).toBeCloseTo(k ? -1 : 1, 5);
      expect(at(long).dx * off.dx + at(long).dz * off.dz).toBeCloseTo(1, 5);
      expect(g).toBe(k ? -sgn : sgn);
    });
  });

  it('leaves room at the curb for whoever rides round it', () => {
    for (let d = 0; d <= own; d += 0.5) {
      const { x, z } = routeAt(side, d);
      for (let a = 0; a < Math.PI * 2; a += 0.3) expect(paved({ x: x + Math.cos(a) * 1.2, z: z + Math.sin(a) * 1.2 }), `${d}`).toBe(true);
    }
  });

  it('is paved all over, and nowhere else', () => {
    const inside = ({ x, z }: At) =>
      rows.slice(1).some((row, i) =>
        row.slice(1).some((b1, j) => {
          const ring = [rows[i][j], rows[i][j + 1], b1, row[j]];
          const turns = ring.map((p, k) => (ring[(k + 1) % 4].x - p.x) * (z - p.z) - (ring[(k + 1) % 4].z - p.z) * (x - p.x));
          return turns.every((t) => t >= 0) || turns.every((t) => t <= 0);
        }),
      );
    for (let v = ROAD_HALF + 0.01; v < deep; v += 0.43)
      for (let u = -10; u <= 10; u += 0.37) {
        const { x, z, dx, dz } = street(v);
        const p = { x: x - dz * u, z: z + dx * u };
        if (onTee(tee, p.x, p.z)) expect(inside(p), `${u}, ${v}`).toBe(true);
        if (!onTee(tee, p.x, p.z, 0.1)) expect(inside(p), `${u}, ${v}`).toBe(false);
      }
  });

  it('is painted within its curbs, with a crosswalk in line with the sidewalk', () => {
    for (const { sides } of paint) for (const p of sides.flat()) expect(paved(p, -0.2)).toBe(true);
    // both lines, the stripes, where to stop, and a dash
    expect(paint).toHaveLength(2 + 7 + 2);
    const stripes = paint.slice(2, 9).flatMap(({ sides }) => sides.flat());
    for (const p of stripes) expect(Math.abs(offMain(p) - CROSSING_M)).toBeLessThan(CROSSWALK_M / 2 + 0.05);
  });
});
