/**
 * Every route, built and drawn on a pretend graphics card: that all its shaders can be written, that nothing three.js
 * keeps to itself has moved since we last looked, that nothing that moves has been recorded as standing still, and that
 * Firefox will take the shaders.
 */
import { defaultCosmetics, lookOf } from '../game/look';
import { ROUTE_IDS, type RouteId } from '../game/routes';
import { routeOf } from '../game/world/trip';
import { detailFor } from './quality';
import { breathe, finish } from './steps';
import { World } from './world';
import { pretend, shaders } from './written';

const FRAMES = 10;

it.each<RouteId>([...ROUTE_IDS, 'world'])('draws %s, with nothing recorded that moves', async (id) => {
  // three.js only says so when a shader goes wrong
  const said = [vi.spyOn(console, 'error'), vi.spyOn(console, 'warn')].map((s) => s.mockImplementation(() => {}));
  await pretend(async (canvas) => {
    const world = new World(canvas, routeOf({ routeId: id }), { theme: 'dusk', camera: 'flow', look: lookOf(defaultCosmetics(), 14), quality: 'ultra' });
    await world.start();
    finish(world.build());
    world.resize(800, 500);
    const ride = (i: number) => world.frame(0.7, { d: (i / FRAMES) * world.route.lengthM, v: 8, cadence: 88, powerFrac: 0.8, target: null, grades: [], guide: [] });
    for (let i = 0; i < FRAMES; i++) {
      ride(i);
      // what the graphics card hadn't seen yet is only drawn once it's ready
      for (let tries = 0; !world.ready && tries < 20; tries++) {
        await breathe();
        ride(i);
      }
      expect(world.ready).toBe(true);
    }
    expect(world.scenery.astray().map((o) => o.parent)).toEqual([]);
    for (const q of ['high', 'low'] as const) {
      world.setDetail(detailFor(q));
      ride(0);
    }
    world.dispose();
  });
  expect(said.flatMap((s) => s.mock.calls.map((c) => c.join(' ')))).toEqual([]);
  // Firefox can't work out sums of nothing but plain numbers, such as smoothstep( 780.0, 2080.0, 0.0 ), and draws nothing at all then
  expect(shaders.size).toBeGreaterThan(50);
  expect([...shaders].flatMap((code) => code.match(/(?<!@)\b(?!vec|[iuf]32)[a-z]\w*\( -?[\d.]+(, -?[\d.]+)* \)/g) ?? [])).toEqual([]);
}, 30_000);
