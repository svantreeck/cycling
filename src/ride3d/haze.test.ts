import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import { getRoute } from '../game/routes';
import { Cover } from './ground';
import { Haze } from './haze';
import { buildHorizon } from './horizon';
import { rng } from './kit';
import { LOOK } from './looks';
import { asLand } from './shaders';
import { Terrain } from './terrain';
import { waterMaterial } from './water';
import { written } from './written';

const haze = new Haze(new THREE.Vector3(0.1, 0.5, 0.86).normalize());

/** the numbers that change while riding which its shader reads, in the haze and out of it */
async function reads(mat: THREE.Material) {
  const names = async (of?: object) => new Set((await written(mat, { haze: of })).fragment.match(/\brender\.\w+/g));
  const [without, within] = [await names(), await names(haze.node)];
  return [...within].filter((x) => !without.has(x)).length;
}

it('lets land keep some of its own color, and has what stands on it take on the ground instead', async () => {
  const [land, other] = [asLand(new THREE.MeshLambertMaterial()), new THREE.MeshLambertMaterial()];
  // the color of the ground, for what isn't land
  expect(await reads(other)).toBe((await reads(land)) + 1);
  // and three.js doesn't take one for the other
  expect(land.customProgramCacheKey()).not.toBe(other.customProgramCacheKey());
});

it('counts all of the ground, the mountains beyond it and the water as land', () => {
  const route = getRoute('valley');
  const cover = new Cover(route, LOOK.valley.day);
  const far = (kind: 'hills' | 'ranges') => (buildHorizon(kind, new Terrain(route), 1, '#66738e', rng(1)).children as THREE.Mesh[]).map((m) => m.material as THREE.Material);
  const all = [cover.on(new THREE.MeshLambertMaterial()), cover.banks(), cover.laid(3), cover.plain(), ...far('hills'), ...far('ranges'), waterMaterial({ dusk: false, clock: { value: 0 } })];
  for (const mat of all) expect((mat as unknown as { changes: { land?: string }[] }).changes.some((c) => c.land)).toBe(true);
});

it('is lit up toward the sun, and no more so the more often it is set', () => {
  haze.color.set('#cccccc');
  haze.set(new THREE.Color('#ffffff'), new THREE.Color('#ffeecc'), 100, 2500);
  expect(haze.far).toBe(2500);
  // setting it again changes nothing
  const lit = (haze as unknown as { lit: THREE.Color }).lit;
  const was = lit.getHex();
  haze.set(new THREE.Color('#ffffff'), new THREE.Color('#ffeecc'), 100, 2500);
  expect(lit.getHex()).toBe(was);
  expect(lit.r).toBeGreaterThan(haze.color.r);
});
