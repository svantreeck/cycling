import * as THREE from 'three/webgpu';
import { EMBER_AT } from '../game/emberLoop';
import { routeAt } from '../game/routes';
import { worldRoads } from '../game/world/roads';
import { FLAKES, Flurries, flurryAt, snowClouds } from './flurries';
import { LOOK, snowfall, snowiness } from './looks';
import { written } from './written';

const { roads } = worldRoads();
const road = roads.mountain.route;
const snow = () => new Flurries(road, LOOK.emberwood.dusk);
/** what the graphics card is told */
const told = (f: Flurries) => f as unknown as Record<'much', { value: number }> & Record<'shift' | 'ahead' | 'rush', { value: THREE.Vector3 }>;
const camera = (d: number) => {
  const c = new THREE.PerspectiveCamera();
  const [p, to] = [routeAt(road, d), routeAt(road, d + 10)];
  c.position.set(p.x, p.y + 2, p.z);
  c.lookAt(to.x, to.y + 2, to.z);
  c.updateMatrixWorld();
  return c;
};

it('comes and goes', () => {
  const much = Array.from({ length: 240 }, (_, t) => flurryAt(t));
  expect(Math.min(...much)).toBeGreaterThan(0.2);
  expect(Math.min(...much)).toBeLessThan(0.3);
  expect(Math.max(...much)).toBeGreaterThan(0.95);
  expect(Math.max(...much)).toBeLessThanOrEqual(1);
});

it('starts to fall before any snow lies, and nowhere near the foot of the climb', () => {
  for (let up = 0; up <= 1; up += 0.01) expect(snowfall(up)).toBeGreaterThanOrEqual(snowiness(up));
  const f = snow();
  const falls = (d: number, share = 1) => {
    f.update(1 / 60, 10, camera(d), share, 0.001);
    return f.mesh.visible;
  };
  expect(falls(EMBER_AT.top)).toBe(true);
  expect(falls(EMBER_AT.foot)).toBe(false);
  // as high up in another land it doesn't
  expect(falls(EMBER_AT.top, 0)).toBe(false);
});

it('has flakes that stay where they are as you ride by, but for the wind', () => {
  const f = snow();
  const { shift, ahead } = told(f);
  const box = [32, 20, 32];
  /** where one is in the world, but for whole boxes */
  const at = (c: THREE.Camera) => [0.3, 0.6, 0.9].map((spot, i) => {
    const place = ((((spot + shift.value.getComponent(i)) % 1) + 1) % 1) - 0.5;
    const x = (c.position.getComponent(i) + ahead.value.getComponent(i)) / box[i] + place;
    return x - Math.floor(x);
  });
  const near = (a: number, b: number) => Math.min(Math.abs(a - b), 1 - Math.abs(a - b));
  const seen = [EMBER_AT.top, EMBER_AT.top + 3, EMBER_AT.top + 40].map((d) => {
    const c = camera(d);
    f.update(0, 10, c, 1, 0.001);
    return at(c);
  });
  for (const s of seen) s.forEach((x, i) => expect(near(x, seen[0][i])).toBeLessThan(1e-3));
  // and then the wind takes them along
  const c = camera(EMBER_AT.top);
  f.update(1, 11, c, 1, 0.001);
  const [x, , z] = at(c);
  expect(near(x, seen[0][0]) * 32).toBeGreaterThan(0.4);
  expect(near(z, seen[0][2]) * 32).toBeGreaterThan(0.1);
});

it('goes by as fast as you ride, but not as fast as you jump', () => {
  const f = snow();
  for (let i = 0; i < 120; i++) f.update(1 / 60, 10, camera(EMBER_AT.top + i * 0.2), 1, 0.001);
  // 12 m/s, and the wind
  const riding = told(f).rush.value.length();
  expect(riding).toBeGreaterThan(9);
  expect(riding).toBeLessThan(15.5);
  f.update(1 / 60, 10, camera(EMBER_AT.top + 1500), 1, 0.001);
  expect(told(f).rush.value.length()).toBeLessThan(29);
});

it('is thinner on low graphics', () => {
  const [all, few] = [snow(), snow()];
  few.calm();
  for (const f of [all, few]) f.update(1 / 60, 10, camera(EMBER_AT.top), 1, 0.001);
  expect(told(few).much.value).toBeCloseTo(told(all).much.value / 4, 5);
  expect(few.mesh.geometry.drawRange.count).toBe((FLAKES / 4) * 6);
});

it('leaves what the effects read alone', async () => {
  const { mesh } = snow();
  const mat = mesh.material as THREE.MeshBasicMaterial;
  expect([mat.depthWrite, mat.blendSrcAlpha, mat.blendDstAlpha]).toEqual([false, THREE.ZeroFactor, THREE.OneFactor]);
  // nothing past white glows
  expect(Math.max(mat.color.r, mat.color.g, mat.color.b)).toBeLessThan(1);
  const { vertex, fragment } = await written(mat, { says: { spot: 4 } });
  expect(vertex).toContain('flake');
  expect(fragment).toContain('flake');
});

describe('the clouds it falls from', () => {
  const clouds = snowClouds(road);
  const off = (x: number, z: number) => Math.hypot(x - clouds.x, z - clouds.z);

  it('are over all of the snow', () => {
    for (let d = 0; d < road.lengthM; d += 50) {
      const p = routeAt(road, d);
      if (snowfall((p.y - road.minY) / (road.maxY - road.minY)) > 0.05) expect(off(p.x, p.z)).toBeLessThan(clouds.near + 30);
    }
  });

  it('are not over the towns of the other lands', () => {
    for (const id of ['lake', 'valley', 'jade'] as const) {
      const { xs, zs } = roads[id].route;
      expect(off(xs[0], zs[0]), id).toBeGreaterThan(clouds.far);
    }
  });
});
