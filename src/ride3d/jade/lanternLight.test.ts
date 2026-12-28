import * as THREE from 'three/webgpu';
import { dimmed } from '../lights';
import { lanternLight, lightUnder } from './lanternLight';
import type { JadeStage } from './stage';

const [RED, GOLD] = ['#ff5a38', '#ffce6e'];
const hung = [{ z: -5.2, color: RED }, { z: -1.74, color: GOLD }, { z: 1.74, color: RED }, { z: 5.2, color: GOLD }];

it('is a pool under each lantern, in its own color, with less light between them', () => {
  const [gold, red, between] = [lightUnder(hung, 0, -1.74), lightUnder(hung, 0, 1.74), lightUnder(hung, 0, 3.47)];
  expect(between.r).toBeLessThan(gold.r * 0.7);
  // redder under a red one
  expect(red.g / red.r).toBeLessThan((gold.g / gold.r) * 0.6);
  expect(lightUnder(hung, 2.7, 1.74).r).toBe(0);
});

it('swaps the colors from one line to the next', () => {
  const stage = { keep: () => {} } as unknown as JadeStage;
  const light = lanternLight(stage, [0, 19, 38], hung, [{ z0: -3, z1: 3, y: 0 }]);
  const [at, uv] = [light.geometry.getAttribute('position'), light.geometry.getAttribute('uv')];
  /** how far across the picture the left side of each line is */
  const left = [0, 19, 38].map((x) => Array.from({ length: at.count }, (_, i) => i).filter((i) => Math.abs(at.getX(i) - x) < 5 && at.getZ(i) < 0).map((i) => uv.getY(i)));
  expect(left[0]).toEqual(left[2]);
  expect(left[1][0]).toBeCloseTo(1 - left[0][0]);
  expect(left[1][0]).not.toBeCloseTo(left[0][0]);
});

it('has a window glow less than a lamp, and leaves alone what does not glow', () => {
  const peak = (c: THREE.Color) => 1.7 * Math.max(c.r, c.g, c.b) - 1;
  const [lamp, window] = [new THREE.Color('#ffd48a'), dimmed('#ffd48a', 0.4)];
  expect(peak(window) / peak(lamp)).toBeCloseTo(0.4);
  expect(window.g / window.r).toBeCloseTo(lamp.g / lamp.r);
  expect(dimmed('#444444', 0.5).getHexString()).toBe('444444');
});
