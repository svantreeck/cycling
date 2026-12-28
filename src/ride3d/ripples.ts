/** The water's ripples: a small picture of how they lean, which repeats. The water has it laid over it twice, in two sizes (water.ts). */
import * as THREE from 'three/webgpu';
import { texture, type Val } from './tsl';

/** the picture's side in pixels: a power of two */
const PX = 256;
/** how many waves it's made of, and how many of the longest and of the shortest ones fit into it */
const WAVES = 56;
const [LONGEST, SHORTEST] = [2, 26];
/** the most a byte can hold: so many times as steep, or as high, as the ripples usually are */
const MOST = 3;

/** how high they are at each pixel: many waves, each on its own way */
export function heights() {
  let s = 4211;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const high = new Float32Array(PX * PX);
  for (let i = 0; i < WAVES; i++) {
    const turn = rand() * Math.PI * 2;
    const many = LONGEST * (SHORTEST / LONGEST) ** ((i + rand()) / WAVES);
    // whole ones each way, so that it repeats
    const [u, v] = [Math.round(Math.cos(turn) * many), Math.round(Math.sin(turn) * many)];
    // about as steep whatever their length
    const [tall, from] = [1 / Math.hypot(u, v) ** 1.08, rand() * Math.PI * 2];
    const wave = Float32Array.from({ length: PX }, (_, n) => tall * Math.sin((n / PX) * Math.PI * 2 + from));
    for (let y = 0, k = 0; y < PX; y++) for (let x = 0; x < PX; x++) high[k++] += wave[(u * x + v * y) & (PX - 1)];
  }
  return high;
}

/** the same numbers, but 1 for what they usually are */
function evened(k: Float32Array) {
  const usual = Math.sqrt(k.reduce((sum, x) => sum + x * x, 0) / k.length);
  return k.map((x) => x / usual);
}

let made: THREE.DataTexture | undefined;
/** red and green: how they lean each way, blue: how steep that is, squared, alpha: how high. Drawn when first needed, and kept. */
function picture() {
  if (made) return made;
  const high = evened(heights());
  const at = (x: number, y: number) => high[(y & (PX - 1)) * PX + (x & (PX - 1))];
  const lean = (dx: number, dy: number) => evened(high.map((_, k) => at((k % PX) + dx, Math.floor(k / PX) + dy) - at((k % PX) - dx, Math.floor(k / PX) - dy)));
  const [along, across] = [lean(1, 0), lean(0, 1)];
  const within = (x: number) => Math.max(-1, Math.min(1, x / MOST));
  const data = new Uint8Array(PX * PX * 4);
  high.forEach((h, k) => {
    const [a, b] = [within(along[k]), within(across[k])];
    data.set([a / 2 + 0.5, b / 2 + 0.5, (a * a + b * b) / 2, within(h) / 2 + 0.5].map((x) => Math.round(x * 255)), k * 4);
  });
  made = new THREE.DataTexture(data, PX, PX);
  made.wrapS = made.wrapT = THREE.RepeatWrapping;
  made.magFilter = THREE.LinearFilter;
  made.minFilter = THREE.LinearMipmapLinearFilter;
  made.generateMipmaps = true;
  // water is mostly seen at a slant
  made.anisotropy = 4;
  made.needsUpdate = true;
  return made;
}

/**
 * The ripples at a place in the picture: how they lean each way, how high they are, and how rough the water is with those
 * too small to see from here, which the picture has lost by then. All are about 1 as a rule.
 */
export function rippleAt(at: Val): { lean: Val; high: Val; rough: Val } {
  const t = texture(picture(), at).toVar();
  const lean = t.xy.sub(0.5).mul(MOST * 2).toVar();
  return { lean, high: t.w.sub(0.5).mul(MOST * 2), rough: t.z.mul(MOST ** 2).sub(lean.dot(lean).mul(0.5)).max(0) };
}
