/**
 * Small pictures painted on a canvas, for riders and their workshop. The graphics card gets them as plain numbers, with all
 * their smaller sizes. It could take the canvas itself and work out the sizes, but Safari then has the whole page stand still
 * until the shaders for that are ready: half a second on a tablet, just as the first page wants to show its rider.
 */
import * as THREE from 'three/webgpu';

export type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

/** how much light there is in each of a color's 256 steps */
const LIGHT = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
/** and which step comes closest to so much light, in 8192nds */
const MOST = 8192;
const STEP = Uint8Array.from({ length: MOST + 1 }, (_, i) => Math.round(255 * (i / MOST < 0.0031308 ? (i / MOST) * 12.92 : 1.055 * (i / MOST) ** (1 / 2.4) - 0.055)));

type Size = { data: Uint8Array; width: number; height: number };

/** Half as large: each pixel has the light of the four it takes the place of. */
export function halved({ data, width, height }: Size): Size {
  const [w, h] = [Math.max(1, width >> 1), Math.max(1, height >> 1)];
  const half = new Uint8Array(w * h * 4);
  // where the next pixel along is, and the next one up, if there are any
  const [across, up] = [width > 1 ? 4 : 0, height > 1 ? width * 4 : 0];
  for (let y = 0, to = 0; y < h; y++) {
    for (let x = 0; x < w; x++, to += 4) {
      const a = (y * width * (height > 1 ? 2 : 1) + x * (width > 1 ? 2 : 1)) * 4;
      const [b, c, d] = [a + across, a + up, a + across + up];
      for (let k = 0; k < 3; k++) half[to + k] = STEP[Math.round((LIGHT[data[a + k]] + LIGHT[data[b + k]] + LIGHT[data[c + k]] + LIGHT[data[d + k]]) * (MOST / 4))];
      half[to + 3] = (data[a + 3] + data[b + 3] + data[c + 3] + data[d + 3] + 2) >> 2;
    }
  }
  return { data: half, width: w, height: h };
}

/** Paint one, `w` × `h` pixels: each a power of two. */
export function painted(w: number, h: number, draw: Draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  // it's only painted to be read: that's slow if the graphics card has it
  const g = c.getContext('2d', { willReadFrequently: true })!;
  draw(g, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  // from the bottom up, as three.js has the canvases
  const data = new Uint8Array(px.length);
  for (let y = 0; y < h; y++) data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  const sizes: Size[] = [{ data, width: w, height: h }];
  for (let last = sizes[0]; last.width > 1 || last.height > 1; ) sizes.push((last = halved(last)));
  const t = new THREE.DataTexture(data, w, h);
  t.mipmaps = sizes;
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
