import * as THREE from 'three/webgpu';
import { asLight, setLights, shine, WINDOW } from './lights';

it('brightens lights only, and puts them back exactly', () => {
  const lamp = new THREE.Mesh(new THREE.BufferGeometry(), asLight(new THREE.MeshBasicMaterial({ color: '#ffb347' })));
  const sign = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  const scene = new THREE.Group().add(lamp, sign);
  setLights(scene, true);
  setLights(scene, true);
  expect(lamp.material.color.r).toBeCloseTo(1.7);
  expect(sign.material.color.r).toBe(1);
  setLights(scene, false);
  expect(lamp.material.color.equals(new THREE.Color('#ffb347'))).toBe(true);
});

it('makes every power color glow alike', () => {
  const peak = (hex: string) => {
    const c = shine(new THREE.Color(hex));
    return Math.max(c.r, c.g, c.b);
  };
  expect(peak('#2ecc71')).toBeCloseTo(peak('#e74c3c'));
  // no light at all stays dark
  expect(peak('#000000')).toBe(0);
});

it('keeps big lit windows far dimmer than lamps, so a street of them doesn\'t wash out', () => {
  const pane = new THREE.Mesh(new THREE.BufferGeometry(), asLight(new THREE.MeshBasicMaterial({ color: '#ffffff' }), WINDOW));
  setLights(pane, true);
  // what's past white is what glows
  expect(pane.material.color.r - 1).toBeLessThan((shine(new THREE.Color('#ffffff')).r - 1) / 3);
});
