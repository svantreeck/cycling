/**
 * What the ground is covered with: grass in natural patches, worn through to the earth here and there, and a gravel edge
 * along the road. It's worked out for every pixel from its place in the world, with one small repeating picture, so it
 * runs on across everything it's on (the land, the verges, a railway's banks) without a seam.
 */
import * as THREE from 'three';
import type { SceneLook } from './looks';
import { extend } from './shaders';

/** the picture's side in pixels */
const PX = 512;
/** the squares it covers: up close, a wider one turned the other way so that the two never line up, and one for large patches (m) */
const NEAR_M = 3.7;
const WIDE_M = 17;
const FAR_M = 173;

type Pen = CanvasRenderingContext2D;
type Rand = () => number;

const gray = (k: number, a = 1) => `rgba(${k},${k},${k},${a})`;

/** Draw one of its patterns, in grays. `all` draws a thing again across whichever edges it crosses, so that it repeats. */
function pattern(back: number, draw: (g: Pen, all: (at: (x: number, y: number) => void) => void) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = PX;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = gray(back);
  g.fillRect(0, 0, PX, PX);
  draw(g, (at) => [0, -PX].forEach((x) => [0, -PX].forEach((y) => at(x, y))));
  const { data } = g.getImageData(0, 0, PX, PX);
  return Float32Array.from({ length: PX * PX }, (_, i) => data[i * 4] / 255);
}

/** little tussocks, a few blades fanning up from each */
const blades = (rand: Rand) =>
  pattern(112, (g, all) => {
    g.lineWidth = 1.7;
    for (let i = 0; i < 1500; i++) {
      const [x, y, lean, tone] = [rand() * PX, rand() * PX, (rand() - 0.5) * 0.9, 70 + rand() * 120];
      const tuft = Array.from({ length: 3 + Math.floor(rand() * 4) }, () => ({ foot: (rand() - 0.5) * 9, out: lean + (rand() - 0.5) * 1.1, long: 9 + rand() * 15, tone: tone + rand() * 40 }));
      all((ox, oy) => {
        for (const b of tuft) {
          const [u, v] = [x + ox + b.foot, y + oy];
          g.strokeStyle = gray(b.tone, 0.8);
          g.beginPath();
          g.moveTo(u, v);
          g.quadraticCurveTo(u + b.out * b.long * 0.3, v - b.long * 0.6, u + b.out * b.long, v - b.long);
          g.stroke();
        }
      });
    }
  });

/** `n` stones of up to `big` pixels across, each with its shadow */
const stones = (rand: Rand, n: number, big: number, back: number) =>
  pattern(back, (g, all) => {
    for (let i = 0; i < n; i++) {
      const [x, y, r, flat, turn, tone] = [rand() * PX, rand() * PX, big * (0.35 + rand() ** 2 * 0.65), 0.6 + rand() * 0.4, rand() * 3, 110 + rand() * 120];
      all((ox, oy) => {
        for (const [off, size, fill] of [[1.4, 1, gray(30, 0.55)], [0, 0.9, gray(tone)]] as const) {
          g.fillStyle = fill;
          g.beginPath();
          g.ellipse(x + ox + off * 0.7, y + oy + off, r * size, r * flat * size, turn, 0, Math.PI * 2);
          g.fill();
        }
      });
    }
  });

/** Smooth noise that repeats, in several sizes at once: `[how many across, how much]`. */
export function clouds(rand: Rand, px: number, sizes: [number, number][]) {
  const out = new Float32Array(px * px);
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (const [n, much] of sizes) {
    const knots = Array.from({ length: n * n }, rand);
    for (let y = 0; y < px; y++) {
      const j = Math.floor((y / px) * n);
      const v = ease((y / px) * n - j);
      const [low, high] = [j * n, ((j + 1) % n) * n];
      for (let x = 0; x < px; x++) {
        const i = Math.floor((x / px) * n);
        const u = ease((x / px) * n - i);
        const k = (i + 1) % n;
        out[y * px + x] += much * ((knots[low + i] * (1 - u) + knots[low + k] * u) * (1 - v) + (knots[high + i] * (1 - u) + knots[high + k] * u) * v);
      }
    }
  }
  return out;
}

/** Bytes that average out at the middle gray, so that a pattern neither lightens nor darkens what it's on. */
export function level(k: Float32Array, contrast = 1) {
  const mean = k.reduce((a, b) => a + b, 0) / k.length;
  return Uint8Array.from(k, (x) => Math.max(0, Math.min(255, Math.round(((x - mean) * contrast + 0.5) * 255))));
}

let made: THREE.DataTexture | undefined;
/** red: grass, green: gravel, blue: earth, alpha: soft clouds that say what lies where. Drawn when first needed, and kept: every route has the same one. */
function picture() {
  if (made) return made;
  let s = 9177;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const parts = [level(blades(rand)), level(stones(rand, 4200, 6.5, 96)), level(stones(rand, 330, 6, 128)), level(clouds(rand, PX, [[4, 0.5], [9, 0.28], [23, 0.14], [61, 0.08]]), 1.7)];
  const data = new Uint8Array(PX * PX * 4);
  parts.forEach((p, k) => p.forEach((x, i) => (data[i * 4 + k] = x)));
  made = new THREE.DataTexture(data, PX, PX);
  made.wrapS = made.wrapT = THREE.RepeatWrapping;
  made.magFilter = THREE.LinearFilter;
  made.minFilter = THREE.LinearMipmapLinearFilter;
  made.generateMipmaps = true;
  // seen at a slant from the road
  made.anisotropy = 4;
  made.needsUpdate = true;
  return made;
}

/**
 * What else a piece of ground says about itself, in an attribute of that name: a `verge` is 1 at the road's edge and 0 where it
 * meets the land (`wide` meters out), and `own` is how much of its own color shows, 0…1.
 */
export type GroundKind = { of: 'land' } | { of: 'verge'; wide: number } | { of: 'own' };

/** Cover a material with a route's ground. Whatever is to lie on top of that (snow, sand) has to be added before. */
export function groundCover<M extends THREE.Material>(mat: M, look: SceneLook, lowY: number, kind: GroundKind = { of: 'land' }): M {
  const says = kind.of === 'land' ? null : kind.of;
  const color = (c: string) => ({ value: new THREE.Color(c) });
  return extend(mat, `ground ${kind.of}`, (sh) => {
    Object.assign(sh.uniforms, {
      uCover: { value: picture() },
      uGrass: color(look.grass),
      uHigh: color(look.high),
      uPatch: color(look.patch),
      uShoulder: color(look.shoulder),
      uGravel: color(look.gravel),
      uEarth: color(look.earth),
      // the more of it there is, the thinner the clouds need to be
      uPatchFrom: { value: 0.63 - 0.3 * look.patchShare },
      uLow: { value: lowY },
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSpot;${says ? `\nattribute float ${says};\nvarying float vSays;` : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSpot = ( modelMatrix * vec4( position, 1.0 ) ).xyz;${says ? `\nvSays = ${says};` : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSpot;${says ? '\nvarying float vSays;' : ''}\nuniform sampler2D uCover;\nuniform vec3 uGrass, uHigh, uPatch, uShoulder, uGravel, uEarth;\nuniform float uPatchFrom, uLow;`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
{
  vec2 turned = mat2( 0.8, 0.6, -0.6, 0.8 ) * vSpot.xz;
  vec4 near = texture2D( uCover, vSpot.xz / ${NEAR_M.toFixed(1)} );
  vec4 wide = texture2D( uCover, turned / ${WIDE_M.toFixed(1)} );
  float far = texture2D( uCover, turned.yx / ${FAR_M.toFixed(1)} ).a;
  float tuft = near.r - 0.5;
  // greener in the hollows of the clouds, and a second color where they're thick
  float lies = far * 0.62 + wide.a * 0.38;
  vec3 grass = mix( uGrass, uHigh, clamp( ( vSpot.y - uLow ) / 250.0, 0.0, 1.0 ) * 0.8 + 0.45 * smoothstep( 0.5, 0.36, lies ) );
  grass = mix( grass, uPatch, 0.55 * smoothstep( uPatchFrom, uPatchFrom + 0.07, lies + tuft * 0.12 ) );
  ${says === 'verge' ? 'grass = mix( grass, uShoulder, 0.55 * smoothstep( 0.35, 1.0, vSays ) );' : ''}
  float grit = 0.62 + 0.72 * near.b;
  vec3 land = grass * ( 1.0 + tuft * 1.25 + ( wide.r - 0.5 ) * 0.5 );
  land = mix( land, mix( uEarth, grass, 0.3 ) * grit, 0.7 * smoothstep( 0.8, 0.86, far * 0.45 + wide.a * 0.55 + tuft * 0.2 ) );
  ${
    kind.of === 'verge'
      ? /* glsl */ `// gravel spilling out from the road, on to trodden earth
  float out_ = ( 1.0 - vSays ) * ${kind.wide.toFixed(1)} + ( wide.a - 0.5 ) * 1.5 + ( near.a - 0.5 ) * 0.7;
  land = mix( land, mix( uEarth, grass, 0.45 ) * grit, 0.75 * smoothstep( 1.6, 0.9, out_ ) );
  land = mix( land, uGravel * ( 0.45 + 1.1 * near.g ), smoothstep( 0.95, 0.7, out_ ) );`
      : ''
  }
  ${says === 'own' ? 'land = mix( land, diffuseColor.rgb * ( 1.0 + 0.6 * ( near.b - 0.5 ) + 0.4 * ( wide.b - 0.5 ) ), vSays );' : ''}
  diffuseColor.rgb = land;
}`,
      );
  });
}
