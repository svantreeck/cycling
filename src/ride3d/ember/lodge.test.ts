import * as THREE from 'three/webgpu';
import { Houses } from '../lake/houses';
import { lodgeFront, paneShape } from './lodge';

const area = (c: [number, number][]) => Math.abs(c.reduce((sum, [x, y], i) => sum + x * c[(i + 1) % c.length][1] - c[(i + 1) % c.length][0] * y, 0)) / 2;

it("cuts the lodge's panes off along the slope of its roof", () => {
  // low down it's all there, and high up at the side there's none of it
  expect(area(paneShape(-5.4, -3.6, 3.6, 6.5))).toBeCloseTo(1.8 * 2.9);
  expect(paneShape(3.6, 5.4, 12.5, 14)).toEqual([]);
  const cut = paneShape(3.6, 5.4, 9.4, 12.3);
  expect(area(cut)).toBeGreaterThan(1);
  expect(area(cut)).toBeLessThan(1.8 * 2.9);
  // the same on both sides
  expect(area(paneShape(-5.4, -3.6, 9.4, 12.3))).toBeCloseTo(area(cut));
});

it.each([true, false])('lights the big window only at dusk (%s)', (dusk) => {
  const h = new Houses();
  lodgeFront(h, dusk, '#7a4d32', '#eef4ff');
  const lamps = h.lit.build(new THREE.MeshBasicMaterial())!.geometry;
  lamps.computeBoundingBox();
  // by day there's only the string of lamps under the roof, out in front of the glass
  expect(lamps.boundingBox!.min.z < 2.5).toBe(dusk);
});
