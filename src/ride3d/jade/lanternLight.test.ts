import * as THREE from 'three/webgpu';
import { dimmed } from '../lights';
import { lightUnder } from './lanternLight';

const hung = [{ z: -2.2, color: '#ff5a38' }, { z: 0, color: '#ffce6e' }, { z: 2.2, color: '#ff5a38' }];

it('is a pool under each lantern, in its own color, with hardly any light between them', () => {
  const [red, gold, between] = [lightUnder(hung, 0, 2.2), lightUnder(hung, 0, 0), lightUnder(hung, 0, 1.1)];
  expect(between.r).toBeLessThan(gold.r * 0.15);
  // redder under a red one
  expect(red.g / red.r).toBeLessThan((gold.g / gold.r) * 0.8);
  expect(lightUnder(hung, 2.5, 0).r).toBe(0);
});

it('has a window glow less than a lamp, and leaves alone what does not glow', () => {
  const peak = (c: THREE.Color) => 1.7 * Math.max(c.r, c.g, c.b) - 1;
  const [lamp, window] = [new THREE.Color('#ffd48a'), dimmed('#ffd48a', 0.75)];
  expect(peak(window) / peak(lamp)).toBeCloseTo(0.75);
  expect(window.g / window.r).toBeCloseTo(lamp.g / lamp.r);
  expect(dimmed('#444444', 0.5).getHexString()).toBe('444444');
});
