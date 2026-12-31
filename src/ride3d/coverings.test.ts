import * as THREE from 'three/webgpu';
import { keepers } from './card';
import { clad, foliage, plainOf } from './coverings';

/** a pen that takes any stroke, and counts them */
let strokes = 0;
const pen: object = new Proxy({}, { get: (_, name) => () => name === 'fill' && strokes++, set: () => true });
vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) });

it('has the picture of leaves in every size there is, each half as large as the one before', () => {
  const { mipmaps } = foliage.now;
  expect(mipmaps!.map((m) => (m as HTMLCanvasElement).width)).toEqual([512, 256, 128, 64, 32, 16, 8, 4, 2, 1]);
  expect(mipmaps!.every((m) => (m as HTMLCanvasElement).height === (m as HTMLCanvasElement).width)).toBe(true);
  expect(strokes).toBeGreaterThan(1000);
});

it('is only drawn once', () => {
  const before = strokes;
  expect(foliage.now).toBe(foliage.now);
  expect(strokes).toBe(before);
});

it('is painted again after the graphics card was lost, as canvases are blank then, and so are all the others', () => {
  const pictures = () => [foliage.now, clad('brick').map, clad('leaves').map];
  const before = pictures();
  expect(pictures()).toEqual(before);
  for (const forget of keepers) forget();
  pictures().forEach((p, i) => expect(p).not.toBe(before[i]));
  // what has them on it is still known for that
  expect(plainOf(clad('leaves') as THREE.MeshLambertMaterial)).toBeInstanceOf(THREE.Color);
});
