import { getRoute, routeAt, ROUTE_IDS } from '../game/routes';
import { horizonFor } from './horizon';
import { rng } from './kit';
import { CHARACTER, LOOK } from './looks';
import { SUN_R, skyDir } from './sky';
import { Terrain } from './terrain';

const DEG = 180 / Math.PI;
/** past here, ground is the lie of the land, not a bank beside the road (m) */
const FAR_M = 150;

describe.each(ROUTE_IDS)('the sun over %s', (id) => {
  const route = getRoute(id);
  const terrain = new Terrain(route);
  const { horizon } = CHARACTER[id];
  const rises = horizonFor(horizon, terrain, route.def.scenery.hills, rng(99));

  /** how high the land and the mountains stand in that direction, from the worst place on the road (degrees) */
  function skyline(az: number) {
    const { x: ux, z: uz } = skyDir(az, 0);
    let top = 0;
    for (let d = 0; d < route.lengthM; d += 100) {
      const p = routeAt(route, d);
      const eye = p.y + 2;
      for (const r of rises) {
        const along = (r.x - p.x) * ux + (r.z - p.z) * uz;
        const off = Math.abs((r.x - p.x) * uz - (r.z - p.z) * ux) / Math.max(r.wide, r.deep);
        if (along <= 0 || off >= 1) continue;
        const tall = r.tall * (horizon === 'peaks' || horizon === 'alps' ? 1 - off : Math.sqrt(1 - off * off));
        top = Math.max(top, Math.atan2(terrain.plainY + tall - eye, along));
      }
      for (let m = FAR_M; ; m += 80) {
        const [x, z] = [p.x + ux * m, p.z + uz * m];
        if (x < terrain.minX || x > terrain.maxX || z < terrain.minZ || z > terrain.maxZ) break;
        top = Math.max(top, Math.atan2(terrain.heightAt(x, z) - eye, m));
      }
    }
    return top * DEG;
  }

  it.each(['day', 'dusk'] as const)('stands clear of every mountain top by %s, from anywhere on the road', (sky) => {
    const { sunAz, sunEl } = LOOK[id][sky];
    expect(sunEl - SUN_R).toBeGreaterThan(skyline(sunAz));
  });

  it('is lower at dusk, and never too high to see from the saddle', () => {
    const { day, dusk } = LOOK[id];
    expect(day.sunEl - dusk.sunEl).toBeGreaterThan(5);
    // the top of the view on the flat
    expect(day.sunEl).toBeLessThan(31);
  });
});
