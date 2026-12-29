import { describe, expect, it } from 'vitest';
import { getRoute, routeAt } from '../../game/routes';
import { planLandmarks } from '../landmarkPlan';
import { pathsFor } from '../paths';
import { gatesFor } from '../signs';
import { ROAD_HALF, ROAD_UP_M } from '../roadSurface';
import { finish } from '../steps';
import { Terrain } from '../terrain';
import { nearestAlong } from '../pathPlan';
import { emberFor } from './land';
import { bankShare, blownSnow, snowbanks } from './snow';

const route = getRoute('emberwood');
const terrain = new Terrain(route);
const share = bankShare(route, emberFor(route)!);
const paths = finish(pathsFor(route, terrain, planLandmarks(route, terrain), []));
/** every corner of a strip: how far along the road, how far right of it, and how high over the road and over the ground beside it (m) */
const corners = (strip: ReturnType<typeof blownSnow>) => {
  const [pos, lay] = [strip.getAttribute('position'), strip.getAttribute('lay')];
  return Array.from({ length: pos.count }, (_, i) => {
    const { d, l } = nearestAlong(route, pos.getX(i), pos.getZ(i), lay.getY(i));
    const y = routeAt(route, lay.getY(i)).y;
    return { d, l, up: pos.getY(i) - y, over: pos.getY(i) - terrain.vergeAt(lay.getY(i), l) };
  });
};

describe('the snowbanks', () => {
  const banks = corners(snowbanks(route, terrain, share, paths));
  // both sides of the way in to a path
  const inGap = ({ d, l }: { d: number; l: number }) => paths.some((p) => p.side === Math.sign(l) && Math.abs(p.d - d) < 1.85);

  it('stand clear of the road, the milestones and the white posts, and are about a meter high', () => {
    for (const { d, l, over } of banks) if (over > 0) expect(Math.abs(l), `${d} m`).toBeGreaterThan(4.85);
    const highest = Math.max(...banks.map((b) => b.up));
    expect(highest).toBeGreaterThan(1);
    // the boards of the climb are read over them (boards.test.ts)
    expect(highest).toBeLessThan(1.6);
  });

  it('are open at every path, and end in the ground on both sides', () => {
    expect(banks.filter(inGap).length).toBeGreaterThan(20);
    for (const b of banks.filter(inGap)) expect(b.over, `${b.d} m`).toBeLessThan(0);
    for (const b of banks) if (Math.abs(b.l) < 4.98 || Math.abs(b.l) > 10.4) expect(b.over, `${b.d} m`).toBeLessThan(0);
  });

  it('come up out of the ground little by little, and never by a gate', () => {
    for (let d = 7000; d < 11_500; d += 2.5) expect(Math.abs(share(d + 2.5) - share(d)), `${d} m`).toBeLessThan(0.25);
    for (const g of gatesFor(route)) expect(share(g.d)).toBe(0);
  });
});

describe('the snow on the road', () => {
  const strip = blownSnow(route, terrain);
  const spots = corners(strip);

  it('lies just over the road and the ground beside it, and never in the middle', () => {
    expect(spots.length).toBeGreaterThan(5000);
    for (const { d, l, up, over } of spots) {
      expect(Math.abs(l), `${d} m`).toBeGreaterThan(1);
      if (Math.abs(l) <= ROAD_HALF + 0.01) expect(up, `${d} m`).toBeCloseTo(ROAD_UP_M + 0.012, 4);
      else expect(over, `${d} m`).toBeLessThan(0.03);
    }
  });

  it('is only where the road is high up', () => {
    const low = route.minY + (route.maxY - route.minY) * 0.7;
    for (const { d } of spots) expect(routeAt(route, d).y, `${d} m`).toBeGreaterThan(low);
  });
});
