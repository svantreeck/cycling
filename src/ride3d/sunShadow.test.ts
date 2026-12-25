import * as THREE from 'three';
import { SunLight } from 'three/addons/lights/SunLight.js';
import './shaders';
import { SunShadow, tellSharp } from './sunShadow';

const view = new THREE.PerspectiveCamera(64, 1.9, 0.6, 6000);
view.position.set(120, 40, -300);
view.lookAt(150, 38, -250);
view.updateMatrixWorld();

function fitted(sharp: boolean) {
  const sun = new SunLight();
  sun.position.set(0.8, 0.3, 0.5);
  sun.updateMatrixWorld();
  const s = (sun.shadow = new SunShadow());
  s.mapSize.set(2048, 2048);
  s.camera.far = 200;
  s.sharp = sharp;
  s.updateMatrices(sun, view);
  return s;
}
const across = (c: THREE.OrthographicCamera) => c.right - c.left;

it('is three.js as it comes until it is made sharp', () => {
  const s = fitted(false);
  expect(s.getViewportCount()).toBe(2);
  expect(across(s.getCamera(0))).toBeLessThan(across(s.getCamera(1)));
});

it('has a third picture, much sharper than the others, of all that is in view near the camera', () => {
  const [s, plain] = [fitted(true), fitted(false)];
  expect(s.getViewportCount()).toBe(3);
  expect(across(s.getCamera(0))).toBeLessThan(across(plain.getCamera(0)) / 2.5);
  // the other two are as they were
  for (const i of [0, 1]) expect(across(s.getCamera(i + 1))).toBe(across(plain.getCamera(i)));
  // whatever is on the screen that near falls in its own third of the picture
  for (const x of [-1, 0, 1])
    for (const y of [-1, 0, 1])
      for (const deep of [0.6, 5, s.sharpM]) {
        const p = new THREE.Vector3(x, y, -1).applyMatrix4(view.projectionMatrixInverse);
        p.multiplyScalar(deep / -p.z).applyMatrix4(view.matrixWorld);
        const at = p.applyMatrix4(s.getMatrix(0));
        expect(at.x).toBeGreaterThan(2 / 3);
        expect(at.x).toBeLessThan(1);
        expect(at.y).toBeGreaterThan(0);
        expect(at.y).toBeLessThan(1);
        expect(at.z).toBeGreaterThan(0);
        expect(at.z).toBeLessThan(1);
      }
});

it('tells materials how many pictures there are, in a place three.js has for it', () => {
  expect(THREE.ShaderChunk.shadowmap_pars_fragment).toMatch(/#ifndef SUN_LIGHT_CASCADES\n#define SUN_LIGHT_CASCADES 2\n#endif/);
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial());
  const { defines } = mesh.material as THREE.Material & { defines?: object };
  tellSharp(mesh, true);
  expect(mesh.material).toHaveProperty('defines.SUN_LIGHT_CASCADES', 3);
  tellSharp(mesh, false);
  expect(mesh.material).toHaveProperty('defines', defines ?? {});
});

it("has lit pixels work out where to look for shadows and how thick the fog is, not every corner of every triangle", () => {
  const { shadowmap_pars_vertex, shadowmap_vertex, shadowmap_pars_fragment, lights_fragment_begin, fog_vertex, fog_pars_vertex, fog_pars_fragment } = THREE.ShaderChunk;
  for (const chunk of [shadowmap_pars_vertex, shadowmap_vertex]) expect(chunk).not.toContain('vSunShadow');
  expect(shadowmap_pars_fragment).not.toMatch(/varying \w+ vSunShadow/);
  expect(lights_fragment_begin).toMatch(/vSunShadowWorldPosition = [^]*vSunShadowWorldNormal = [^]*getSunShadow\(/);
  for (const chunk of [fog_vertex, fog_pars_vertex, fog_pars_fragment]) expect(chunk).toContain('defined( LAMBERT )');
});
