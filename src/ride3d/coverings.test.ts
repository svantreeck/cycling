import { foliage } from './coverings';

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
