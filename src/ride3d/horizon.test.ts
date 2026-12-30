import { getRoute, ROUTE_IDS } from '../game/routes';
import { FAR_M, horizonFor, range } from './horizon';
import { rng } from './kit';
import { CHARACTER } from './looks';
import { Terrain } from './terrain';

it('gives every route a horizon of its own', () => {
  expect(new Set(ROUTE_IDS.map((id) => CHARACTER[id].horizon)).size).toBe(ROUTE_IDS.length);
});

it.each(ROUTE_IDS)('%s keeps its hills or peaks well clear of the road, and in view from all of it', (id) => {
  const route = getRoute(id);
  let seed = 99;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const rises = horizonFor(CHARACTER[id].horizon, new Terrain(route), route.def.scenery.hills, rand);
  expect(rises.length).toBeGreaterThan(30);
  let nearest = Infinity;
  let farthest = 0;
  for (const r of rises)
    // all round its foot
    for (let a = 0; a < Math.PI * 2; a += 0.2) {
      const [u, w] = [Math.cos(a) * r.wide, Math.sin(a) * r.deep];
      const x = r.x + u * Math.cos(r.turn) + w * Math.sin(r.turn);
      const z = r.z - u * Math.sin(r.turn) + w * Math.cos(r.turn);
      for (let i = 0; i < route.xs.length; i += 8) {
        const away = Math.hypot(route.xs[i] - x, route.zs[i] - z);
        nearest = Math.min(nearest, away);
        farthest = Math.max(farthest, away);
      }
    }
  expect(nearest).toBeGreaterThan(1000);
  expect(farthest).toBeLessThan(FAR_M * 0.95);
});

it('keeps a range within its circle, on the ground all round its edge, with a crest that goes up and down', () => {
  for (let seed = 1; seed < 9; seed++) {
    const p = range(rng(seed)).getAttribute('position');
    const crest = new Map<number, number>();
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      expect(Math.hypot(x, z)).toBeLessThan(1.0001);
      expect(y).toBeGreaterThanOrEqual(0);
      if (Math.hypot(x, z) > 0.999) expect(y).toBeCloseTo(0, 5);
      crest.set(x, Math.max(y, crest.get(x) ?? 0));
    }
    const tops = [...crest.values()];
    expect(Math.max(...tops)).toBeCloseTo(1, 5);
    // more than the one summit of a cone
    expect(tops.filter((y, i) => y > (tops[i - 1] ?? 0) && y > (tops[i + 1] ?? 0)).length).toBeGreaterThan(1);
  }
});
