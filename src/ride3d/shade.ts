/**
 * Soft shade where things meet, worked out from how far off every spot of the scene is once it's drawn, so nothing is drawn
 * twice. At half the size of the scene each way: it's soft anyway, and costs a quarter as much.
 *
 * How the shade and its smoothing are worked out comes from three.js's GTAOPass, which it no longer has: copyright
 * 2010-2026 three.js authors, under the MIT license (https://github.com/mrdoob/three.js/blob/r187/LICENSE).
 */
import * as THREE from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { REACH_M } from './riderShadow';

/**
 * How far the shade reaches from what casts it (m): enough to give treetops some roundness. The further, the more the shade
 * under trees comes and goes with what's in view.
 */
const SHADE_M = 6;
/** what stands this much nearer or farther than a spot isn't taken to be next to it (m) */
const BESIDE_M = SHADE_M * 1.5;
/** the shade on each spot is an average over about this long (s) */
const STEADY_S = 0.3;
/** the shade fades out between these distances from the camera (m): it's fine detail, and fog lies over it further off */
const FADE_M = [70, 200];
/**
 * Grass and the rider are small or thin, and always moving. Shade reaching meters from them would pulse on the ground
 * all round, so they only cast any on what's within the second of these distances, fading out from the first (m).
 */
const SMALL_M = [0.35, 1];
/** The far end of the sky, as FACING has it (m): as big as a half float goes. */
const SKY_M = 60000;

/** Each spot looks this many ways for what stands in its light, and this many times each way. */
const WAYS = 3;
const TIMES = 3;
/** Neighbors look different ways: which of 25, for each of 5 by 5 pixels, a magic square, so that they're even all over. */
const TURNS = [9, 3, 22, 16, 15, 2, 21, 20, 14, 8, 25, 19, 13, 7, 1, 18, 12, 6, 5, 24, 11, 10, 4, 23, 17];

/** That's grainy in a pattern five pixels across: smooth over a little more, with this many neighbors on a spiral. */
const NEAR = 16;
const NEAR_PX = 8;
const SPIRAL = Array.from({ length: NEAR }, (_, i) => {
  const [turn, out] = [(2 * Math.PI * 3 * i) / NEAR, 1 + (i / (NEAR - 1)) * (NEAR_PX - 1)];
  return `vec2(${(Math.cos(turn) * out).toFixed(5)}, ${(Math.sin(turn) * out).toFixed(5)})`;
});

const f = (x: number) => x.toFixed(2);

const VERTEX = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

/** where a spot is, as the camera sees it, by its depth in the scene */
const PLACE = /* glsl */ `
vec3 placeAt( vec2 uv, float depth ) {
  vec4 at = uInverse * vec4( vec3( uv, depth ) * 2.0 - 1.0, 1.0 );
  return at.xyz / at.w;
}`;

/**
 * What the shade needs to know of every spot, in one small picture: which way it faces, as the camera sees it, what kind
 * of thing it is (tagSmall's alpha), and how far off. Telling which way takes nine looks at the depth of the scene.
 */
const FACING = /* glsl */ `
uniform sampler2D tScene;
uniform highp sampler2D tDepth;
uniform mat4 uInverse;
uniform vec2 uReach;
varying vec2 vUv;
#include <packing>
${PLACE}
float depthAt( ivec2 p ) { return texelFetch( tDepth, p, 0 ).r; }
void main() {
  float depth = textureLod( tDepth, vUv, 0.0 ).r;
  if ( depth >= 1.0 ) {
    gl_FragColor = vec4( 0.0, 0.0, 1.0, ${f(SKY_M)} );
    return;
  }
  vec2 size = vec2( textureSize( tDepth, 0 ) );
  ivec2 p = ivec2( vUv * size ), x = ivec2( 1, 0 ), y = ivec2( 0, 1 );
  float c = depthAt( p );
  float l = depthAt( p - x ), r = depthAt( p + x ), b = depthAt( p - y ), t = depthAt( p + y );
  // on each axis go by the side that's level with what's beyond it: across the other there's an edge
  bool left = abs( 2.0 * l - depthAt( p - 2 * x ) - c ) < abs( 2.0 * r - depthAt( p + 2 * x ) - c );
  bool below = abs( 2.0 * b - depthAt( p - 2 * y ) - c ) < abs( 2.0 * t - depthAt( p + 2 * y ) - c );
  vec3 here = placeAt( vUv, c );
  vec2 px = vec2( 1.0 / size.x, 0.0 ), py = vec2( 0.0, 1.0 / size.y );
  vec3 dx = left ? here - placeAt( vUv - px, l ) : placeAt( vUv + px, r ) - here;
  vec3 dy = below ? here - placeAt( vUv - py, b ) : placeAt( vUv + py, t ) - here;
  vec3 normal = normalize( cross( dx, dy ) );
  // the third part of it follows from the others, but for its sign, which goes with the distance
  gl_FragColor = vec4( normal.xy, textureLod( tScene, vUv, 0.0 ).a, - perspectiveDepthToViewZ( depth, uReach.x, uReach.y ) * ( normal.z < 0.0 ? - 1.0 : 1.0 ) );
}`;

/** Reads that picture: which way a spot faces, and where it is, going by the middle of its pixel. */
const READ = /* glsl */ `
uniform highp sampler2D tFacing;
vec3 facingOf( vec4 seen ) {
  return vec3( seen.xy, sign( seen.w ) * sqrt( max( 0.0, 1.0 - dot( seen.xy, seen.xy ) ) ) );
}
vec3 placeOf( vec2 uv, float away ) {
  vec2 size = vec2( textureSize( tFacing, 0 ) );
  vec2 at = ( floor( uv * size ) + 0.5 ) / size;
  return vec3( ( at * 2.0 - 1.0 ) * vec2( uInverse[ 0 ][ 0 ], uInverse[ 1 ][ 1 ] ), - 1.0 ) * away;
}`;

/** How much light is left at each spot, from how high what's around it stands. */
const SHADE = /* glsl */ `
uniform highp sampler2D tDepth;
uniform mat4 uProjection;
uniform mat4 uInverse;
uniform vec3 uRider;
uniform float uTurn;
uniform float uOut;
varying vec2 vUv;
#include <common>
${PLACE}
${READ}
const float TURNS[ 25 ] = float[ 25 ]( ${TURNS.map((n) => n.toFixed(1)).join(', ')} );
float ownKind;
vec3 here;
vec3 toEye;
/** how much something that far away counts: what's small does nothing beyond its reach, and what's lively never does */
float counts( vec2 uv, vec3 at, float away ) {
  // the rider shades nothing but themselves: on the road it would trail behind them, and they have a shadow (riderShadow.ts)
  if ( distance( at, uRider ) < ${f(REACH_M)} && ownKind > 0.6 ) return 0.0;
  float kind = textureLod( tFacing, uv, 0.0 ).b;
  if ( kind < - 0.4 ) return 0.0;
  return kind > 0.6 ? 1.0 : 1.0 - smoothstep( ${SMALL_M.map(f).join(', ')}, away );
}
/** the horizon as seen so far one way, raised by whatever stands \`off\` from here; the further out, the less */
float horizon( float high, vec3 off, float share ) {
  vec3 at = here + off;
  // without a matrix: the camera looks straight ahead
  vec2 uv = at.xy * vec2( uProjection[ 0 ][ 0 ], uProjection[ 1 ][ 1 ] ) / - at.z * 0.5 + 0.5;
  vec3 found = placeOf( uv, abs( textureLod( tFacing, uv, 0.0 ).w ) );
  vec3 to = found - here;
  if ( abs( to.z ) >= ${f(BESIDE_M)} ) return high;
  float up = dot( toEye, normalize( to ) );
  // only what would add shade is looked up
  if ( up <= high ) return high;
  up = mix( - 1.0, up, counts( uv, found, length( to ) ) );
  return high + max( 0.0, ( up - high ) * share );
}
void main() {
  vec4 seen = textureLod( tFacing, vUv, 0.0 );
  ownKind = seen.b;
  // lively things take none, and it has faded out far off
  if ( ownKind < - 0.4 || abs( seen.w ) > ${f(FADE_M[1])} ) {
    gl_FragColor = vec4( 1.0 );
    return;
  }
  here = placeAt( vUv, textureLod( tDepth, vUv, 0.0 ).r );
  toEye = normalize( - here );
  vec3 facing = facingOf( seen );
  ivec2 p = ivec2( gl_FragCoord.xy ) % 5;
  float own = TURNS[ p.y * 5 + p.x ] / 25.0 * PI2;
  float light = 0.0;
  for ( int i = 0; i < ${WAYS}; i ++ ) {
    float turn = own + uTurn + float( i ) / ${WAYS.toFixed(1)} * PI;
    vec3 way = vec3( cos( turn ), sin( turn ), 0.0 );
    // how the spot faces within the slice of the view that goes this way
    vec3 side = normalize( cross( way, toEye ) );
    vec3 inSlice = normalize( facing - side * dot( facing, side ) );
    vec3 along = cross( inSlice, side );
    vec2 high = vec2( dot( toEye, along ), dot( toEye, - along ) );
    // other distances each time, so that a few will do
    float back = fract( uOut + ( cos( own ) * 0.5 + 0.5 ) * 7.0 + float( i ) * 0.37 ) < 0.5 ? 0.5 : 1.0;
    for ( int j = 0; j < ${TIMES}; j ++ ) {
      float t = ( float( j ) + back ) / ${TIMES.toFixed(1)};
      vec3 off = way * ( ${f(SHADE_M)} * t * t );
      float share = mix( 1.0, 2.0 / float( j + 2 ), 0.2 );
      high.x = horizon( high.x, off, share );
      high.y = horizon( high.y, - off, share );
    }
    vec2 low = sqrt( 1.0 - high * high );
    vec2 lit = 0.5 * vec2( acos( high.y ) - acos( high.x ) + low.x * high.x - low.y * high.y, 2.0 - dot( high, high ) );
    light += dot( lit, vec2( dot( inSlice, cross( side, toEye ) ), dot( inSlice, toEye ) ) );
  }
  light = pow( clamp( light / ${WAYS.toFixed(1)}, 0.0, 1.0 ), 1.27 );
  gl_FragColor = vec4( vec3( mix( light, 1.0, smoothstep( ${FADE_M.map(f).join(', ')}, - here.z ) ) ), 1.0 );
}`;

/** The same, smoothed over neighbors on the same surface. */
const SMOOTH = /* glsl */ `
uniform sampler2D tShade;
uniform highp sampler2D tDepth;
uniform sampler2D tNoise;
uniform mat4 uInverse;
varying vec2 vUv;
#include <common>
${PLACE}
${READ}
const vec2 SPIRAL[ ${NEAR} ] = vec2[ ${NEAR} ]( ${SPIRAL.join(', ')} );
void main() {
  vec4 seen = textureLod( tFacing, vUv, 0.0 );
  // white already: the sky, and what's too far off to have any shade
  if ( abs( seen.w ) > ${f(FADE_M[1])} ) {
    gl_FragColor = vec4( 1.0 );
    return;
  }
  vec2 size = vec2( textureSize( tFacing, 0 ) );
  vec3 facing = facingOf( seen );
  vec3 here = placeAt( vUv, textureLod( tDepth, vUv, 0.0 ).r );
  float own = textureLod( tShade, vUv, 0.0 ).r;
  float turn = texelFetch( tNoise, ivec2( gl_FragCoord.xy ) % 64, 0 ).r * PI2;
  mat2 turned = mat2( sin( turn ), - cos( turn ), sin( turn ), cos( turn ) );
  float sum = own, weight = 1.0;
  for ( int i = 0; i < ${NEAR}; i ++ ) {
    vec2 uv = vUv + turned * SPIRAL[ i ] / size;
    vec4 near = textureLod( tFacing, uv, 0.0 );
    if ( abs( near.w ) >= ${f(SKY_M / 2)} ) continue;
    float shade = textureLod( tShade, uv, 0.0 ).r;
    float level = abs( dot( here - placeOf( uv, abs( near.w ) ), facing ) );
    float w = max( 1.0 - abs( shade - own ) / 10.0, 0.0 ) * max( 1.0 - level / 4.0, 0.0 ) * sqrt( max( dot( facing, facingOf( near ) ), 0.0 ) );
    sum += w * shade;
    weight += w;
  }
  gl_FragColor = vec4( vec3( sum / weight ), 1.0 );
}`;

/**
 * Each frame's shade is a rough guess that depends on where things fall on the screen: on its own it shimmers as you ride.
 * So this keeps an average for every spot, found again by where it was on the screen a frame ago. It holds the shade,
 * how far off the spot is and what kind of thing it is (1 the rider, 2 something lively), to tell when something else was there. The rider takes theirs along.
 */
const STEADY = /* glsl */ `
uniform sampler2D tNow;
uniform sampler2D tPast;
uniform sampler2D tScene;
uniform highp sampler2D tDepth;
uniform mat4 uInverse;
uniform vec3 uRider;
uniform mat4 uWas;
uniform mat4 uRiderWas;
uniform vec2 uReach;
uniform float uShare;
varying vec2 vUv;
#include <packing>
void main() {
  float now = textureLod( tNow, vUv, 0.0 ).r;
  float depth = textureLod( tDepth, vUv, 0.0 ).r;
  float away = - perspectiveDepthToViewZ( depth, uReach.x, uReach.y );
  vec4 clip = vec4( vec3( vUv, depth ) * 2.0 - 1.0, 1.0 );
  vec4 view = uInverse * clip;
  float a = textureLod( tScene, vUv, 0.0 ).a;
  bool rider = distance( view.xyz / view.w, uRider ) < ${REACH_M.toFixed(2)} && a < 0.6;
  float kind = a < -0.4 ? 2.0 : rider ? 1.0 : 0.0;
  vec4 was = ( rider ? uRiderWas : uWas ) * clip;
  float wasAway = was.w * away;
  ivec2 size = textureSize( tPast, 0 );
  vec2 at = ( was.xy / was.w * 0.5 + 0.5 ) * vec2( size ) - 0.5;
  vec2 part = fract( at );
  float sum = 0.0;
  float weight = 0.0;
  for ( int i = 0; i < 4; i ++ ) {
    ivec2 step = ivec2( i % 2, i / 2 );
    ivec2 p = ivec2( floor( at ) ) + step;
    if ( min( p.x, p.y ) < 0 || p.x >= size.x || p.y >= size.y ) continue;
    vec3 past = texelFetch( tPast, p, 0 ).rgb;
    if ( abs( past.g - wasAway ) > 0.08 * wasAway || abs( past.b - kind ) > 0.5 ) continue;
    vec2 near = mix( 1.0 - part, part, vec2( step ) );
    sum += near.x * near.y * past.r;
    weight += near.x * near.y;
  }
  gl_FragColor = vec4( weight > 0.01 ? mix( sum / weight, now, uShare ) : now, away, kind, 1.0 );
}`;

/** a picture to draw into, of the numbers something has to tell of every spot */
const picture = (filter: THREE.MagnificationTextureFilter = THREE.LinearFilter) => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: filter, magFilter: filter });

/** which way each pixel turns the neighbors it's smoothed over */
function noise() {
  const simplex = new SimplexNoise();
  const tex = new THREE.DataTexture(Uint8Array.from({ length: 64 * 64 }, (_, i) => (simplex.noise(i >> 6, i % 64) * 0.5 + 0.5) * 255), 64, 64, THREE.RedFormat);
  tex.needsUpdate = true;
  return tex;
}

export class Shade {
  private quad = new FullScreenQuad();
  private noise = noise();
  private facing = picture(THREE.NearestFilter);
  private rough = picture();
  private smooth = picture();
  /** the average, and that of the frame before */
  private past = [picture(), picture()];
  /** from the world to the screen, a frame ago */
  private was = new THREE.Matrix4();
  private riderWas = new THREE.Vector3();
  /** what the steps are told, each by its name in the shaders */
  private uniforms = {
    tScene: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    tFacing: { value: this.facing.texture },
    tShade: { value: this.rough.texture },
    tNoise: { value: this.noise },
    tNow: { value: this.smooth.texture },
    tPast: { value: null as THREE.Texture | null },
    uProjection: { value: new THREE.Matrix4() },
    uInverse: { value: new THREE.Matrix4() },
    uWas: { value: new THREE.Matrix4() },
    uRiderWas: { value: new THREE.Matrix4() },
    /** the middle of the rider, as the camera sees it */
    uRider: { value: new THREE.Vector3() },
    /** the nearest and farthest the camera sees */
    uReach: { value: new THREE.Vector2() },
    uTurn: { value: 0 },
    uOut: { value: 0 },
    uShare: { value: 1 },
  };
  /** the steps, in order */
  readonly materials = [FACING, SHADE, SMOOTH, STEADY].map((fragmentShader) => new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader, blending: THREE.NoBlending, depthTest: false, depthWrite: false }));

  /**
   * Work out the shade on the scene as just drawn: a picture of how much light is left at each spot. `dt` is how long since
   * the last frame (s), and `riderAt` the middle of the rider.
   */
  draw(renderer: THREE.WebGLRenderer, scene: THREE.WebGLRenderTarget, { near, far, projectionMatrix, projectionMatrixInverse, matrixWorld, matrixWorldInverse }: THREE.PerspectiveCamera, dt: number, riderAt: THREE.Vector3) {
    const { uniforms: u, past, was, riderWas } = this;
    past.reverse();
    u.tScene.value = scene.texture;
    u.tDepth.value = scene.depthTexture;
    u.tPast.value = past[1].texture;
    u.uProjection.value.copy(projectionMatrix);
    u.uInverse.value.copy(projectionMatrixInverse);
    u.uRider.value.copy(riderAt).applyMatrix4(matrixWorldInverse);
    u.uReach.value.set(near, far);
    // turns that never repeat, and leave no gaps
    u.uTurn.value = (u.uTurn.value + Math.PI * 0.618034) % (Math.PI * 2);
    u.uOut.value = (u.uOut.value + 0.754878) % 1;
    u.uShare.value = 1 - Math.exp(-dt / STEADY_S);
    // from the screen now to the world, and to the screen a frame ago; for the rider, by way of where they were
    const world = new THREE.Matrix4().multiplyMatrices(matrixWorld, projectionMatrixInverse);
    u.uWas.value.multiplyMatrices(was, world);
    u.uRiderWas.value.makeTranslation(riderWas.sub(riderAt)).premultiply(was).multiply(world);
    was.multiplyMatrices(projectionMatrix, matrixWorldInverse);
    riderWas.copy(riderAt);
    [this.facing, this.rough, this.smooth, past[0]].forEach((to, i) => {
      this.quad.material = this.materials[i];
      renderer.setRenderTarget(to);
      this.quad.render(renderer);
    });
    return past[0].texture;
  }

  /** `w` by `h` is the size of the scene */
  setSize(w: number, h: number) {
    for (const p of [this.facing, this.rough, this.smooth, ...this.past]) p.setSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
  }

  dispose() {
    for (const x of [this.quad, this.noise, this.facing, this.rough, this.smooth, ...this.past, ...this.materials]) x.dispose();
  }
}
