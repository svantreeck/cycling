import * as THREE from 'three/webgpu';
import { halved, painted } from './painted';

const gray = (...all: number[]) => Uint8Array.from(all.flatMap((c) => [c, c, c, 255]));

it('mixes the light of pixels, not the steps of their colors', () => {
  const half = halved({ data: gray(255, 0, 0, 255), width: 2, height: 2 });
  expect(half).toEqual({ data: gray(188), width: 1, height: 1 });
  // nothing changes where all are the same
  for (const c of [0, 1, 7, 40, 128, 254, 255]) expect(halved({ data: gray(c, c, c, c), width: 2, height: 2 }).data).toEqual(gray(c));
  expect(halved({ data: Uint8Array.of(9, 9, 9, 0, 9, 9, 9, 255), width: 2, height: 1 }).data[3]).toBe(128);
});

it('gives the graphics card a picture from the bottom up, with all its smaller sizes', () => {
  // four pixels to a row, each row lighter than the one above it
  const [w, h] = [4, 2];
  const px = Uint8ClampedArray.from(gray(10, 10, 10, 10, 200, 200, 200, 200));
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ getImageData: () => ({ data: px }) }) }) });
  const t = painted(w, h, () => {});
  vi.unstubAllGlobals();
  const sizes = t.mipmaps as { data: Uint8Array; width: number; height: number }[];
  expect(sizes.map((s) => [s.width, s.height])).toEqual([[4, 2], [2, 1], [1, 1]]);
  expect(sizes[0].data).toEqual(gray(200, 200, 200, 200, 10, 10, 10, 10));
  // or three.js would have the card work them out again
  expect(t.generateMipmaps).toBe(false);
  expect(t.minFilter).toBe(THREE.LinearMipmapLinearFilter);
});
