/**
 * Clouds with depth to them: a layer of air hundreds of metres thick, high over the route, filled with billows. Every
 * pixel of the sky looks through it in steps, adding up how much cloud is in the way and how much sun gets to it. They
 * have undersides, tops and a side in the sun, and slide past each other as you ride under them.
 *
 * They're drawn into a small picture first (see `Clouds.draw`), which the sky then lays over itself (sky.ts): clouds are
 * soft, so nothing shows, and it costs a fraction as much.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { CloudSource } from './cloudShadow';
import { rng } from './kit';
import type { Quality } from './quality';

/** how high over the lowest point of the road the clouds' undersides are, and from there to the highest tops (m) */
export const CLOUD_BASE_M = 700;
const THICK_M = 620;
/** none are drawn further off than this: they're lost in the haze (m) */
const FAR_M = 15000;

/** how tall the picture of them is (px), how many steps are taken through the layer, and whether the billows have finer ones on them */
const DETAIL: Record<Quality, { px: number; steps: number; finest: boolean }> = {
  ultra: { px: 720, steps: 48, finest: true },
  high: { px: 450, steps: 28, finest: false },
  low: { px: 270, steps: 16, finest: false },
};

/** how thick the clouds are at a place, for the shaders that need to know */
const CLOUD_AT = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uNoise;
uniform float uCover, uBase, uTime;
uniform bool uFinest;
/** how far out of the creases the last fine point was, 0…1 */
float lump = 0.5;
/** how thick the cloud is at p, 0…1; fine: with the small billows too */
float cloudAt( vec3 p, float cover, bool fine ) {
  float h = ( p.y - uBase ) / ${THICK_M.toFixed(1)};
  if ( h < 0.0 || h > 1.0 ) return 0.0;
  vec3 q = p + vec3( 11.0, 0.0, 4.0 ) * uTime;
  // where there are clouds at all: heaps a kilometre or two across, the biggest also the tallest
  float heap = texture( uNoise, vec3( q.x, q.z, 0.0 ) / 9000.0 + vec3( 0.0, 0.0, 0.37 ) ).r;
  heap = smoothstep( 0.86 - cover, 1.22 - cover, heap );
  if ( heap <= 0.0 ) return 0.0;
  float top = 0.3 + 0.7 * heap;
  // flat underneath, and rounded off on top
  float shape = heap * smoothstep( 0.0, 0.07, h ) * ( 1.0 - smoothstep( 0.35 * top, top, h ) );
  // the billows rise slowly through it, so it never keeps its shape
  float n = texture( uNoise, ( q - vec3( 0.0, 3.0, 0.0 ) * uTime ) / 2300.0 ).r;
  float d = n - 1.0 + 1.15 * shape;
  if ( fine && d > -0.12 ) {
    float small = texture( uNoise, ( q - vec3( 5.0, 7.0, 0.0 ) * uTime ) / 740.0 ).r;
    lump = 0.45 * n + 0.55 * small;
    d -= ( 1.0 - small ) * 0.34 * ( 1.0 - 0.45 * shape );
    if ( uFinest && d > -0.05 ) {
      float finest = texture( uNoise, ( q.zyx - vec3( 0.0, 9.0, 4.0 ) * uTime ) / 270.0 ).r;
      lump = 0.72 * lump + 0.28 * finest;
      d -= ( 1.0 - finest ) * 0.13;
    }
  }
  return clamp( d * 4.5, 0.0, 1.0 );
}`;

const N = 64;
let billows: Uint8Array<ArrayBuffer> | undefined;

/**
 * A block of billows, N³ from 0 to 255, that repeats every way without a seam: round lumps with creases between them,
 * and smaller lumps on those. The same for every sky, so it's only worked out once.
 */
export function cloudNoise() {
  if (billows) return billows;
  const rand = rng(41);
  const sum = new Float32Array(N ** 3);
  for (const [cells, share] of [[4, 0.6], [8, 0.28], [16, 0.12]]) {
    // one point somewhere in every cell: a lump is highest at its point, and lowest halfway to the next
    const at = Float32Array.from({ length: cells ** 3 * 3 }, rand);
    const size = N / cells;
    const near = new Float32Array(27 * 3);
    for (let cell = 0; cell < cells ** 3; cell++) {
      const cx = cell % cells;
      const cy = Math.floor(cell / cells) % cells;
      const cz = Math.floor(cell / cells / cells);
      // the points in this cell and the ones around it, from this one's corner
      for (let n = 0; n < 27; n++) {
        const i = (n % 3) - 1;
        const j = (Math.floor(n / 3) % 3) - 1;
        const k = Math.floor(n / 9) - 1;
        const c = (((cz + k + cells) % cells) * cells * cells + ((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)) * 3;
        near[n * 3] = i + at[c];
        near[n * 3 + 1] = j + at[c + 1];
        near[n * 3 + 2] = k + at[c + 2];
      }
      for (let z = 0; z < size; z++)
        for (let y = 0; y < size; y++)
          for (let x = 0; x < size; x++) {
            let best = 1;
            for (let n = 0; n < 81; n += 3) {
              const dx = near[n] - x / size;
              const dy = near[n + 1] - y / size;
              const dz = near[n + 2] - z / size;
              const d = dx * dx + dy * dy + dz * dz;
              if (d < best) best = d;
            }
            sum[((cz * size + z) * N + cy * size + y) * N + cx * size + x] += share * (1 - Math.sqrt(best));
          }
    }
  }
  let [lo, hi] = [1, 0];
  for (let i = 0; i < sum.length; i++) {
    lo = Math.min(lo, sum[i]);
    hi = Math.max(hi, sum[i]);
  }
  return (billows = Uint8Array.from(sum, (v) => ((v - lo) / (hi - lo)) * 255));
}

/** the picture the water reflects is this simple */
const MIRRORED = { px: 180, steps: 16 };

/** The clouds as one camera sees them. */
class CloudView {
  /** how lit the cloud is, how far off (0…1 = FAR_M), and how much of the sky behind it it hides; the first two × the last. It's half a pixel up and to the right of where it should be, each way */
  readonly picture = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  readonly raw = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });

  dispose() {
    this.picture.dispose();
    this.raw.dispose();
  }
}

export class Clouds {
  private view = new CloudView();
  private mirrored?: CloudView;
  private noise = new THREE.Data3DTexture(cloudNoise(), N, N, N);
  private detail = DETAIL.high;
  private quad: FullScreenQuad;
  private smooth: FullScreenQuad;
  private mat: THREE.ShaderMaterial;
  private size = new THREE.Vector2();

  constructor(cover: number, sunDir: THREE.Vector3, lowestY: number, quality: Quality) {
    this.noise.format = THREE.RedFormat;
    this.noise.minFilter = this.noise.magFilter = THREE.LinearFilter;
    this.noise.wrapS = this.noise.wrapT = this.noise.wrapR = THREE.RepeatWrapping;
    this.noise.unpackAlignment = 1;
    this.noise.needsUpdate = true;
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        uNoise: { value: this.noise },
        uCover: { value: cover },
        uSunDir: { value: sunDir },
        uBase: { value: lowestY + CLOUD_BASE_M },
        uSteps: { value: 1 },
        uFinest: { value: false },
        uTime: { value: 0 },
        uEye: { value: new THREE.Vector3() },
        uUnproject: { value: new THREE.Matrix4() },
        uTurn: { value: new THREE.Matrix4() },
      },
      vertexShader: /* glsl */ `
uniform mat4 uUnproject, uTurn;
varying vec3 vDir;
void main() {
  vDir = mat3( uTurn ) * ( uUnproject * vec4( position.xy, 1.0, 1.0 ) ).xyz;
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}`,
      fragmentShader: /* glsl */ `
${CLOUD_AT}
uniform vec3 uSunDir, uEye;
uniform int uSteps;
varying vec3 vDir;

void main() {
  gl_FragColor = vec4( 0.0 );
  vec3 dir = normalize( vDir );
  if ( dir.y < 0.02 ) return;
  float from = ( uBase - uEye.y ) / dir.y;
  float to = min( from + ${THICK_M.toFixed(1)} / dir.y, ${FAR_M.toFixed(1)} );
  if ( from >= to ) return;
  // they part round the sun, so it always shows
  float off = degrees( acos( clamp( dot( dir, uSunDir ), -1.0, 1.0 ) ) );
  float cover = uCover - 0.34 * exp( -off * off / 90.0 );

  // each pixel of a four by four square starts a little further on, and they're smoothed over just that square afterwards
  ivec2 at = ivec2( gl_FragCoord.xy ) & 3;
  int order = ( ( ( at.x ^ at.y ) & 1 ) << 3 ) | ( ( at.y & 1 ) << 2 ) | ( ( ( at.x ^ at.y ) & 2 ) ) | ( ( at.y & 2 ) >> 1 );
  float stride = ( to - from ) / float( uSteps );
  float t = from + stride * ( float( order ) + 0.5 ) / 16.0;
  float clear = 1.0, lit = 0.0, far = 0.0;
  for ( int i = 0; i < uSteps; i ++ ) {
    vec3 p = uEye + dir * t;
    float d = cloudAt( p, cover, true );
    if ( d > 0.0 ) {
      float round = smoothstep( 0.3, 0.78, lump );
      // how much cloud the sun shines through to get here
      float over = cloudAt( p + uSunDir * 45.0, cover, true ) * 60.0 + cloudAt( p + uSunDir * 130.0, cover, false ) * 110.0 + cloudAt( p + uSunDir * 300.0, cover, false ) * 190.0;
      float h = ( p.y - uBase ) / ${THICK_M.toFixed(1)};
      // some goes straight through, some soaks in deep; and the sky lights it from all around, more so higher up and out
      // of the creases
      float light = 0.5 * exp( -over * 0.013 ) + 0.3 * exp( -over * 0.0035 ) + ( 0.08 + 0.3 * smoothstep( 0.0, 0.8, h ) ) * round;
      light *= 0.62 + 0.44 * round;
      float hides = 1.0 - exp( -d * min( stride, 160.0 ) * 0.02 );
      lit += clear * hides * min( light, 1.0 );
      far += clear * hides * t / ${FAR_M.toFixed(1)};
      clear *= 1.0 - hides;
      if ( clear < 0.02 ) break;
    }
    t += stride;
  }
  gl_FragColor = vec4( lit, far, 0.0, 1.0 - clear );
}`,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
    });
    this.quad = new FullScreenQuad(this.mat);
    this.smooth = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { uRaw: { value: null } },
        vertexShader: 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
        // the mean of exactly four by four pixels: four reads, each from the corner where four meet
        fragmentShader: /* glsl */ `
uniform sampler2D uRaw;
void main() {
  vec2 size = vec2( textureSize( uRaw, 0 ) ), at = gl_FragCoord.xy + 0.5;
  gl_FragColor = 0.25 * ( texture2D( uRaw, ( at + vec2( 1.0, 1.0 ) ) / size ) + texture2D( uRaw, ( at + vec2( -1.0, 1.0 ) ) / size ) + texture2D( uRaw, ( at + vec2( 1.0, -1.0 ) ) / size ) + texture2D( uRaw, ( at - 1.0 ) / size ) );
}`,
        depthTest: false,
        depthWrite: false,
        blending: THREE.NoBlending,
      }),
    );
    this.setQuality(quality);
  }

  setQuality(q: Quality) {
    this.detail = DETAIL[q];
    this.mat.uniforms.uFinest.value = this.detail.finest;
  }

  get materials() {
    return [this.mat, this.smooth.material as THREE.Material];
  }

  /** for drawing their shadows (cloudShadow.ts) */
  get source(): CloudSource {
    const { uNoise, uCover, uBase, uTime } = this.mat.uniforms;
    return { glsl: CLOUD_AT, uniforms: { uNoise, uCover, uBase, uTime, uFinest: { value: false } }, base: uBase.value, thick: THICK_M };
  }

  /**
   * Draw the clouds as this camera sees them, and get the picture; before the scene, which shows it. `mirrored`: for the
   * reflection in the water, which has a picture of its own.
   */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, time: number, mirrored = false) {
    const { raw, picture } = mirrored ? (this.mirrored ??= new CloudView()) : this.view;
    const { px, steps } = mirrored ? MIRRORED : this.detail;
    const { x, y } = renderer.getDrawingBufferSize(this.size);
    const h = Math.max(1, Math.min(px, Math.round(y / 2)));
    const w = Math.max(1, Math.round((h * x) / Math.max(1, y)));
    raw.setSize(w, h);
    picture.setSize(w, h);
    camera.updateMatrixWorld();
    const { uEye, uUnproject, uTurn, uTime, uSteps } = this.mat.uniforms;
    uSteps.value = steps;
    (this.smooth.material as THREE.ShaderMaterial).uniforms.uRaw.value = raw.texture;
    uEye.value.setFromMatrixPosition(camera.matrixWorld);
    uUnproject.value.copy(camera.projectionMatrixInverse);
    uTurn.value.copy(camera.matrixWorld);
    uTime.value = time;
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(raw);
    this.quad.render(renderer);
    renderer.setRenderTarget(picture);
    this.smooth.render(renderer);
    renderer.setRenderTarget(was);
    return picture;
  }

  dispose() {
    this.view.dispose();
    this.mirrored?.dispose();
    this.noise.dispose();
    this.mat.dispose();
    this.quad.dispose();
    (this.smooth.material as THREE.Material).dispose();
    this.smooth.dispose();
  }
}
