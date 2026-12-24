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
/**
 * The squares it covers: up close, a wider one, one for large patches, and one as wide as a hill (m). Each is turned its own
 * way, so that no two ever line up, and the last bends the one before it: from far off you'd see the same patch over and
 * over in rows.
 */
const NEAR_M = 3.7;
const WIDE_M = 17;
const FAR_M = 173;
const HILL_M = 787;
/** the bend, as a share of the large patches' square */
const BEND = 0.4;
/** the wider square's patches are gone by the second of these distances from the camera, before its rows show (m) */
const WIDE_SEEN_M = [90, 420];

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

/** Reads the picture: for the ground here, and what lies on it (snowline.ts). A shader may have it from both. */
export const COVER = /* glsl */ `
#ifndef GROUND_COVER
#define GROUND_COVER
uniform sampler2D uCover;
/** how light bare rock is at a place in the world: layers one above another, broken by cracks, on whichever side it faces */
float rockAt( vec3 p ) {
  vec3 n = abs( cross( dFdx( p ), dFdy( p ) ) );
  float h = n.x > n.z ? p.z : p.x;
  float layers = texture2D( uCover, vec2( h * 0.018, p.y * 0.12 ) ).a;
  float cracks = texture2D( uCover, vec2( h * 0.09, p.y * 0.022 + h * 0.01 ) ).a;
  return ( 1.0 + 0.85 * ( layers - 0.5 ) ) * mix( 0.62, 1.03, smoothstep( 0.27, 0.36, cracks ) );
}
/** which way snow leans at a place, packed into ripples by the wind: up to the light, or away from it */
float driftAt( vec2 p ) {
  vec2 q = mat2( 0.94, 0.34, -0.34, 0.94 ) * p / vec2( 17.0, 52.0 );
  return texture2D( uCover, q ).a - texture2D( uCover, q + vec2( 0.018, 0.003 ) ).a;
}
#endif`;
export const coverUniform = () => ({ uCover: { value: picture() } });

/**
 * What else a piece of ground says about itself, in an attribute of that name: a `verge` is 1 at the road's edge and 0 where it
 * meets the land (`wide` meters out), and `own` is how much of its own color shows, 0…1, or SANDY for a beach, by a
 * lake at `lakeY`: that goes on a `shoreline` material (meadow.ts).
 */
export type GroundKind = { of: 'land' } | { of: 'verge'; wide: number } | { of: 'own'; lakeY?: number };
export const SANDY = 2;
const SAND = '#ecd6a2';

/** sand: ripples across the wind, trodden here and there, and dark where the lake has wetted it */
const BEACH = /* glsl */ `if ( vSays > 1.5 ) {
    vec2 across = mat2( 0.96, 0.28, -0.28, 0.96 ) * vSpot.xz / vec2( 2.3, 5.5 );
    float ripple = texture2D( uCover, across ).a - texture2D( uCover, across + vec2( 0.035, 0.0 ) ).a;
    ripple *= 1.0 - smoothstep( 25.0, 140.0, distance( vSpot, cameraPosition ) );
    float trodden = smoothstep( 0.42, 0.6, wide.a );
    float up = vSpot.y - uLakeY + 0.35 * ( wide.a - 0.5 ) + 0.1 * ( near.a - 0.5 );
    float wet = smoothstep( 1.25, 0.35, up + 0.5 * ( wide.b - 0.5 ) );
    float light = 1.0 + 0.85 * ripple * ( 1.0 - 0.7 * trodden ) * ( 1.0 - 0.6 * wet ) + ( 0.2 + 0.3 * trodden ) * ( near.b - 0.5 ) + 0.13 * ( near.g - 0.5 );
    vec3 sand = uSandy * mix( vec3( 1.04, 1.03, 1.02 ), vec3( 0.93, 0.9, 0.85 ), smoothstep( 0.35, 0.65, far * 0.5 + wide.a * 0.5 ) );
    sand *= light * mix( vec3( 1.0 ), vec3( 0.6, 0.55, 0.5 ), wet );
    land = sand;
    // but for the mud on the lake's bed
    beach = vSpot.y > uLakeY - 0.3;
  }`;

/** Cover a material with a route's ground. Whatever is to lie on top of that (snow, sand) has to be added before. */
export function groundCover<M extends THREE.Material>(mat: M, look: SceneLook, lowY: number, kind: GroundKind = { of: 'land' }): M {
  const says = kind.of === 'land' ? null : kind.of;
  const lakeY = kind.of === 'own' ? kind.lakeY : undefined;
  const color = (c: string) => ({ value: new THREE.Color(c) });
  return extend(mat, `ground ${kind.of}${lakeY === undefined ? '' : ' beach'}`, (sh) => {
    Object.assign(sh.uniforms, {
      ...coverUniform(),
      uGrass: color(look.grass),
      uHigh: color(look.high),
      uPatch: color(look.patch),
      uShoulder: color(look.shoulder),
      uGravel: color(look.gravel),
      uEarth: color(look.earth),
      // the more of it there is, the thinner the clouds need to be
      uPatchFrom: { value: 0.63 - 0.3 * look.patchShare },
      uLow: { value: lowY },
      ...(lakeY === undefined ? {} : { uLakeY: { value: lakeY }, uSandy: color(SAND) }),
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSpot;${says ? `\nattribute float ${says};\nvarying float vSays;` : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSpot = ( modelMatrix * vec4( position, 1.0 ) ).xyz;${says ? `\nvSays = ${says};` : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSpot;${says ? '\nvarying float vSays;' : ''}\n${COVER}\nuniform vec3 uGrass, uHigh, uPatch, uShoulder, uGravel, uEarth;\nuniform float uPatchFrom, uLow;${lakeY === undefined ? '' : '\nuniform float uLakeY;\nuniform vec3 uSandy;'}`)
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
{
  vec2 turned = mat2( 0.8, 0.6, -0.6, 0.8 ) * vSpot.xz;
  vec4 near = texture2D( uCover, vSpot.xz / ${NEAR_M.toFixed(1)} );
  vec4 wide = texture2D( uCover, turned / ${WIDE_M.toFixed(1)} );
  float hill = texture2D( uCover, mat2( 0.39, 0.92, -0.92, 0.39 ) * vSpot.xz / ${HILL_M.toFixed(1)} ).a;
  float far = texture2D( uCover, turned.yx / ${FAR_M.toFixed(1)} + ${BEND} * ( hill - 0.5 ) * vec2( 1.0, -0.6 ) ).a;
  far = 0.5 + 0.8 * ( far - 0.5 ) + 0.6 * ( hill - 0.5 );
  wide.a = mix( wide.a, 0.5, smoothstep( ${WIDE_SEEN_M[0].toFixed(1)}, ${WIDE_SEEN_M[1].toFixed(1)}, distance( vSpot, cameraPosition ) ) );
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
  ${
    says === 'own'
      ? /* glsl */ `// rock where it's steep, sand and lush grass where it isn't
  vec3 faces = normalize( cross( dFdx( vSpot ), dFdy( vSpot ) ) );
  float rough = mix( rockAt( vSpot ), 1.0 + 0.6 * ( near.b - 0.5 ) + 0.4 * ( wide.b - 0.5 ), smoothstep( 0.72, 0.86, abs( faces.y ) ) );
  land = mix( land, diffuseColor.rgb * rough, min( vSays, 1.0 ) );
  ${lakeY === undefined ? '' : BEACH}`
      : ''
  }
  diffuseColor.rgb = land;
}`,
      );
  });
}
