import * as THREE from 'three/webgpu';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { fineShadow, Sun, SunShadow, tellSharp } from './sunShadow';
import { written } from './written';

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

it('has shaders look in as many pictures as there are', async () => {
  const drawn = async (sharp: boolean) => {
    const sun = new Sun('#fff', 2);
    sun.castShadow = true;
    sun.shadow = fitted(sharp);
    return (await written(new THREE.MeshLambertMaterial(), { light: sun, shaded: true })).fragment.match(/textureSampleCompare/g)?.length ?? 0;
  };
  const [two, three] = [await drawn(false), await drawn(true)];
  expect(two).toBeGreaterThan(0);
  expect(three).toBe(two * 1.5);
});

it('has small things cast a shadow only into the sharpest', () => {
  const hat = new THREE.Mesh();
  fineShadow(hat);
  tellSharp(hat, true);
  expect(hat.castShadow).toBe(true);
  tellSharp(hat, false);
  expect(hat.castShadow).toBe(false);
});
