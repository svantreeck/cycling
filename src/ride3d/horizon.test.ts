import { getRoute, ROUTE_IDS } from '../game/routes';
import { FAR_M, horizonFor } from './horizon';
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
