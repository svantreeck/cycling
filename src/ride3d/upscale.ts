/**
 * Makes a picture bigger without blurring its edges, so that the scene can be drawn smaller: every pixel of it costs a lot
 * more than this. It's AMD's FidelityFX Super Resolution 1: one step finds which way the edges run and stretches along them,
 * and another sharpens. Adapted from https://github.com/GPUOpen-Effects/FidelityFX-FSR, copyright 2021 Advanced Micro
 * Devices, Inc., under the MIT license.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERTEX = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

const STRETCH = /* glsl */ `
uniform sampler2D tSmall;
varying vec2 vUv;
vec2 dir = vec2( 0.0 );
float len = 0.0;
float bright( vec3 c ) { return c.g + 0.5 * ( c.r + c.b ); }
/** how the light changes round one of the four nearest pixels: above, left of, at, right of and below it */
void edge( float w, float up, float left, float at, float right, float down ) {
  vec2 d = vec2( right - left, down - up );
  vec2 most = max( vec2( abs( right - at ), abs( down - at ) ), vec2( abs( at - left ), abs( at - up ) ) );
  vec2 s = clamp( abs( d ) / max( most, 1.0 / 65536.0 ), 0.0, 1.0 );
  dir += d * w;
  len += dot( s, s ) * w;
}
vec2 size;
float lob, clip;
vec4 sum = vec4( 0.0 );
void add( vec2 off, vec3 c ) {
  vec2 v = vec2( dot( off, dir ), dot( off, vec2( - dir.y, dir.x ) ) ) * size;
  float d2 = min( dot( v, v ), clip );
  float b = 0.4 * d2 - 1.0, a = lob * d2 - 1.0;
  float w = ( 1.5625 * b * b - 0.5625 ) * a * a;
  sum += vec4( c * w, w );
}
void main() {
  ivec2 last = textureSize( tSmall, 0 ) - 1;
  vec2 at = vUv * vec2( last + 1 ) - 0.5;
  ivec2 p = ivec2( floor( at ) );
  vec2 f = fract( at );
  #define TAP( x, y ) texelFetch( tSmall, clamp( p + ivec2( x, y ), ivec2( 0 ), last ), 0 ).rgb
  vec3 sb = TAP( 0, - 1 ), sc = TAP( 1, - 1 );
  vec3 se = TAP( - 1, 0 ), sf = TAP( 0, 0 ), sg = TAP( 1, 0 ), sh = TAP( 2, 0 );
  vec3 si = TAP( - 1, 1 ), sj = TAP( 0, 1 ), sk = TAP( 1, 1 ), sl = TAP( 2, 1 );
  vec3 sn = TAP( 0, 2 ), so = TAP( 1, 2 );
  float b = bright( sb ), c = bright( sc ), e = bright( se ), g = bright( sg ), h = bright( sh ), i = bright( si );
  float ff = bright( sf ), j = bright( sj ), k = bright( sk ), l = bright( sl ), n = bright( sn ), o = bright( so );
  edge( ( 1.0 - f.x ) * ( 1.0 - f.y ), b, e, ff, g, j );
  edge( f.x * ( 1.0 - f.y ), c, ff, g, h, k );
  edge( ( 1.0 - f.x ) * f.y, ff, i, j, k, n );
  edge( f.x * f.y, g, j, k, l, o );
  float d = dot( dir, dir );
  dir = d < 1.0 / 32768.0 ? vec2( 1.0, 0.0 ) : dir * inversesqrt( d );
  len = 0.25 * len * len;
  size = vec2( 1.0 + ( 1.0 / max( abs( dir.x ), abs( dir.y ) ) - 1.0 ) * len, 1.0 - 0.5 * len );
  lob = 0.5 - 0.29 * len;
  clip = 1.0 / lob;
  add( vec2( 0.0, - 1.0 ) - f, sb );
  add( vec2( 1.0, - 1.0 ) - f, sc );
  add( vec2( - 1.0, 0.0 ) - f, se );
  add( - f, sf );
  add( vec2( 1.0, 0.0 ) - f, sg );
  add( vec2( 2.0, 0.0 ) - f, sh );
  add( vec2( - 1.0, 1.0 ) - f, si );
  add( vec2( 0.0, 1.0 ) - f, sj );
  add( vec2( 1.0, 1.0 ) - f, sk );
  add( vec2( 2.0, 1.0 ) - f, sl );
  add( vec2( 0.0, 2.0 ) - f, sn );
  add( vec2( 1.0, 2.0 ) - f, so );
  // nothing brighter or darker than the four nearest: no halos
  gl_FragColor = vec4( clamp( sum.rgb / sum.w, min( min( sf, sg ), min( sj, sk ) ), max( max( sf, sg ), max( sj, sk ) ) ), 1.0 );
}`;

/** `SHARP`: 1 is as sharp as it goes */
const SHARPEN = /* glsl */ `
uniform sampler2D tBig;
void main() {
  ivec2 p = ivec2( gl_FragCoord.xy ), last = textureSize( tBig, 0 ) - 1;
  #define TAP( x, y ) texelFetch( tBig, clamp( p + ivec2( x, y ), ivec2( 0 ), last ), 0 ).rgb
  vec3 e = TAP( 0, 0 ), b = TAP( 0, - 1 ), d = TAP( - 1, 0 ), f = TAP( 1, 0 ), h = TAP( 0, 1 );
  vec3 low = min( min( b, d ), min( f, h ) ), high = max( max( b, d ), max( f, h ) );
  // as much as won't push anything past black or white
  vec3 most = max( - min( low, e ) / max( 4.0 * high, 1.0 / 65536.0 ), ( 1.0 - max( high, e ) ) / min( 4.0 * low - 4.0, - 1.0 / 65536.0 ) );
  float lobe = max( - 0.1875, min( max( most.r, max( most.g, most.b ) ), 0.0 ) ) * SHARP;
  gl_FragColor = vec4( ( lobe * ( b + d + f + h ) + e ) / ( 4.0 * lobe + 1.0 ), 1.0 );
}`;

const SHARP = 0.87;

const step = (fragmentShader: string, uniforms: THREE.ShaderMaterialParameters['uniforms'], defines = {}) =>
  new THREE.ShaderMaterial({ fragmentShader, uniforms, defines, vertexShader: VERTEX, blending: THREE.NoBlending, depthTest: false, depthWrite: false });

export class Upscale {
  /** the small picture, to be drawn into: finished colors, as they'd go on the page */
  readonly small = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private big = this.small.clone();
  private quad = new FullScreenQuad();
  readonly materials = [step(STRETCH, { tSmall: { value: this.small.texture } }), step(SHARPEN, { tBig: { value: this.big.texture } }, { SHARP: SHARP.toFixed(3) })];

  /** Draw it on the page. */
  draw(renderer: THREE.WebGLRenderer) {
    [this.big, null].forEach((to, i) => {
      this.quad.material = this.materials[i];
      renderer.setRenderTarget(to);
      this.quad.render(renderer);
    });
  }

  /** from `w` by `h` pixels to `W` by `H` */
  setSize(w: number, h: number, W: number, H: number) {
    this.small.setSize(w, h);
    this.big.setSize(W, H);
  }

  dispose() {
    for (const x of [this.small, this.big, this.quad, ...this.materials]) x.dispose();
  }
}
