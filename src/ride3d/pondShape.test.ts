import { getRoute } from '../game/routes';
import { rng } from './kit';
import { bedOf, edgeOf, longPond, outlineOf, waterOf } from './pondShape';

const round = [{ x: 30, z: -20, r: 40 }];
const long = longPond(getRoute('rolling'), 2000, -90, 50, rng(1));

describe('the outline of a pond', () => {
  it('is a circle for a round one', () => {
    expect(edgeOf(round, 30, -20)).toBe(-40);
    expect(edgeOf(round, 90, -20)).toBe(20);
    const { reach, rim, longM } = outlineOf(round, 0.7);
    expect(reach(2)).toBeCloseTo(40, 1);
    expect(longM).toBeCloseTo(Math.PI * 80, 0);
    // a quarter of the way round it
    expect(rim(0.25).x).toBeCloseTo(0, 0);
    expect(rim(0.25).z).toBeCloseTo(40, 0);
  });

  it('is much longer than wide for one that lies along the road, and in one piece', () => {
    const [mid, a, b] = long;
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(90);
    for (const o of long) for (const t of [0.25, 0.5, 0.75]) expect(edgeOf(long, mid.x + (o.x - mid.x) * t, mid.z + (o.z - mid.z) * t)).toBeLessThan(-20);
  });

  it('has its spots on the edge, as far apart all the way round', () => {
    const rot = 1.1;
    const { rim, longM } = outlineOf(long, rot);
    const spots = Array.from({ length: 24 }, (_, i) => rim(i / 24));
    for (const [i, { x, z }] of spots.entries()) {
      // as a landmark's own spots are turned into the world's
      expect(edgeOf(long, long[0].x + x * Math.cos(rot) + z * Math.sin(rot), long[0].z - x * Math.sin(rot) + z * Math.cos(rot))).toBeCloseTo(0, 0);
      const next = spots[(i + 1) % 24];
      expect(Math.hypot(next.x - x, next.z - z)).toBeLessThan((longM / 24) * 1.03);
      expect(Math.hypot(next.x - x, next.z - z)).toBeGreaterThan((longM / 24) * 0.8);
    }
  });

  it('has the water begin where its bed comes to that height', () => {
    for (const rounds of [round, long]) {
      const [{ x, z, r }] = waterOf(rounds);
      expect(bedOf(rounds, r - rounds[0].r)).toBeCloseTo(0, 1);
      expect(outlineOf(waterOf(rounds), 0).reach(1)).toBeLessThan(outlineOf(rounds, 0).reach(1));
      expect([x, z]).toEqual([rounds[0].x, rounds[0].z]);
    }
  });
});
