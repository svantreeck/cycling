/**
 * The lighting effects of ultra graphics: soft shade where things meet, a glow around lights, and no harsh cut-off
 * where colours get brighter than white. three.js draws the scene into a buffer that holds colours brighter than white, then runs these.
 */
import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { MIDDLE_M, REACH_M } from './riderShadow';
import { extend, pictureOf } from './shaders';

/** what a look (looks.ts) sets for its effects */
export interface EffectsLook {
  /** overall brightness; 1 = as it's painted */
  exposure: number;
  /** strength of the glow round lights, 0…1 */
  glow: number;
  /** strength of the shade where things meet, 0…1 */
  shade: number;
}

/**
 * How far the shade reaches from what casts it (m): enough to give treetops some roundness. The further, the more the shade
 * under trees comes and goes with what's in view.
 */
const SHADE_M = 6;
/** the shade on each spot is an average over about this long (s) */
const STEADY_S = 0.3;
/** the shade fades out between these distances from the camera (m): it's fine detail, and fog lies over it further off */
const SHADE_FADE_M = [70, 200];

/**
 * Colours up to KNEE come out exactly as painted; brighter ones ease towards white, instead of being cut off there and
 * changing hue. three.js's own curves all shift the darker colours too, which spoils the palettes in looks.ts.
 * A little noise, half a shade either way, keeps the glow from showing as bands over dark ground.
 */
const KNEE = 0.8;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float peak = max( color.r, max( color.g, color.b ) );
  float noise = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
  // even steps on the screen are smaller ones in light where it's dark
  color = max( color + noise / 255.0 * 2.2 * pow( max( color, vec3( 0.0005 ) ), vec3( 0.55 ) ), 0.0 );
  if ( peak <= ${KNEE} ) return color;
  float room = 1.0 - ${KNEE};
  float eased = 1.0 - room * room / ( peak - ${KNEE} + room );
  return mix( color * ( eased / peak ), vec3( eased ), 1.0 - 1.0 / ( 0.15 * ( peak - eased ) + 1.0 ) );
}`,
);

/**
 * Grass and the rider are small or thin, and always moving. Shade reaching metres from them would pulse on the ground
 * all round, so they only cast any on what's within the second of these distances, fading out from the first (m).
 */
const SMALL_M = [0.35, 1];

/** Mark a material as one of those. */
export function small<M extends THREE.Material>(mat: M) {
  mat.userData.small = true;
  return mat;
}

/**
 * Mark a material as one for things that hop, rock, wave or turn: people, flags, sails. The shade is an average over time
 * for every spot (STEADY), which speckles and smears on what won't keep still, so they neither take any nor cast any.
 */
export function lively<M extends THREE.Material>(mat: M) {
  mat.userData.lively = true;
  return mat;
}

/** the alpha of something lively: so low that even a pixel that's only partly it, at its edge, is below 0 */
const LIVELY = -7;

const tagged = new WeakSet<THREE.Material>();

/**
 * Have everything marked as small or lively in `o` say so where it's drawn, by leaving the alpha of its pixels at 0 or
 * LIVELY. The shade reads that, and puts it back to 1. Only while `live.on`: without the effects, the page would show through.
 */
export function tagSmall(o: THREE.Object3D, live: { on: boolean }) {
  o.traverse((x) => {
    const mats = (x as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    for (const m of Array.isArray(mats) ? mats : mats ? [mats] : []) {
      const { small, lively } = m.userData;
      if (!(small || lively) || m.transparent || tagged.has(m)) continue;
      tagged.add(m);
      const a = (lively ? LIVELY : 0).toFixed(1);
      extend(m, lively ? 'lively' : 'small', (sh) => (sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>\ngl_FragColor.a = ${a};`)), live);
    }
  });
}

/** where three.js's shader looks how high something in the way stands, once to each side */
const HORIZON = 'float sampleCosHorizon = dot(viewDir, normalize(viewDelta));';

/** its shader, but for small things, which count for nothing (-1) beyond their reach, and lively ones, which never do; only what would add shade is looked up */
export const shadeShader = (glsl: string) =>
  ['x', 'y']
    .reduce((s, side) => s.replace(HORIZON, `float sampleCosHorizon  = dot(viewDir, normalize(viewDelta));
            if (sampleCosHorizon > cosHorizons.${side}) sampleCosHorizon = mix(-1.0, sampleCosHorizon, counts(sampleSceneUvDepth.xy, sampleSceneViewPos, length(viewDelta)));`), glsl)
    .replace(
      'void main() {',
      `uniform sampler2D tScene;
uniform vec3 uRider;
float counts(const in vec2 uv, const in vec3 at, const in float away) {
  // the rider shades nothing but themselves: on the road it would trail behind them, and they have a shadow (riderShadow.ts)
  if (distance(at, uRider) < ${REACH_M.toFixed(2)} && textureLod(tScene, vUv, 0.0).a > 0.6) return 0.0;
  float a = textureLod(tScene, uv, 0.0).a;
  if (a < -0.4) return 0.0;
  return a > 0.6 ? 1.0 : 1.0 - smoothstep(${SMALL_M.map((m) => m.toFixed(2)).join(', ')}, away);
}
void main() {
  if (textureLod(tScene, vUv, 0.0).a < -0.4) {
    gl_FragColor = vec4(1.0);
    return;
  }`,
    )
    // look in other directions each frame, for the average of them (STEADY)
    .replace('uniform float radius;', 'uniform float radius;\nuniform float uTurn;')
    .replace('normalize(vec3(randomVec.xy, 0.));', 'normalize(vec3(mat2(cos(uTurn), sin(uTurn), -sin(uTurn), cos(uTurn)) * randomVec.xy, 0.));');

/**
 * Each frame's shade is a rough guess that depends on where things fall on the screen: on its own it shimmers as you ride.
 * So this keeps an average for every spot, found again by where it was on the screen a frame ago. It holds the shade,
 * how far off the spot is and what kind of thing it is (1 the rider, 2 something lively), to tell when something else was there. The rider takes theirs along.
 */
const STEADY = {
  vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
  fragmentShader: /* glsl */ `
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
}`,
};

/** Ambient occlusion from the depth of the scene as drawn, so nothing is drawn twice. */
class ShadePass extends GTAOPass {
  /** asks three.js for the scene's depth */
  readonly needsDepthTexture = true;
  /** the middle of the rider, as the camera sees it */
  private rider = { value: new THREE.Vector3() };
  readonly steadyMaterial = new THREE.ShaderMaterial({
    ...STEADY,
    uniforms: {
      ...Object.fromEntries(['tNow', 'tPast', 'tScene', 'tDepth'].map((t) => [t, { value: null }])),
      ...Object.fromEntries(['uInverse', 'uWas', 'uRiderWas'].map((m) => [m, { value: new THREE.Matrix4() }])),
      uRider: this.rider,
      uReach: { value: new THREE.Vector2() },
      uShare: { value: 1 },
    },
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  /** the average, and that of the frame before */
  private past = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter }));
  /** from the world to the screen, a frame ago */
  private was = new THREE.Matrix4();
  private quad = new FullScreenQuad();
  /** how long since the last frame (s), and where the rider is, and was */
  dt = 0;
  riderAt = new THREE.Vector3();
  private riderWas = new THREE.Vector3();

  constructor(scene: THREE.Scene, camera: THREE.Camera, strength: number) {
    super(scene, camera, 1, 1);
    this.updateGtaoMaterial({ radius: SHADE_M, thickness: SHADE_M * 1.5, distanceExponent: 2, distanceFallOff: 0.2, scale: 1.2, samples: 16 });
    // the raw shade is grainy in a pattern five pixels across: smooth over a little more than that
    this.updatePdMaterial({ samples: 16, rings: 3, radius: 8, radiusExponent: 1, depthPhi: 4, normalPhi: 0.5 });
    // three.js does it as far as the smoothing, and render() below the rest
    this.output = GTAOPass.OUTPUT.Off;
    this.gtaoMaterial.uniforms.uTurn = { value: 0 };
    this.gtaoMaterial.uniforms.uRider = this.rider;
    // lamps and lit windows, brighter than white, take no shade
    this.blendMaterial.uniforms.tScene = { value: null };
    this.blendMaterial.uniforms.intensity.value = strength;
    this.blendMaterial.blending = THREE.NoBlending;
    this.blendMaterial.transparent = false;
    this.blendMaterial.fragmentShader = `
uniform float intensity;
uniform sampler2D tDiffuse;
uniform sampler2D tScene;
varying vec2 vUv;
void main() {
  vec4 seen = texture2D( tScene, vUv );
  vec3 c = seen.rgb;
  float lit = smoothstep( 0.98, 1.03, max( c.r, max( c.g, c.b ) ) );
  // nor do lively things, right up to their edges
  gl_FragColor = vec4( c * mix( 1.0, texture2D( tDiffuse, vUv ).r, intensity * ( 1.0 - lit ) * ( 1.0 - clamp( - seen.a, 0.0, 1.0 ) ) ), 1.0 );
}`;
    this.gtaoMaterial.uniforms.tScene = { value: null };
    this.gtaoMaterial.fragmentShader = shadeShader(this.gtaoMaterial.fragmentShader);
    this.gtaoMaterial.defines.FRAGMENT_OUTPUT = `vec4(vec3(mix(ao, 1.0, smoothstep(${SHADE_FADE_M.map((m) => m.toFixed(1)).join(', ')}, -viewPos.z))), 1.0)`;
  }

  setDepthTexture(depth: THREE.DepthTexture) {
    this.setGBuffer(depth);
  }

  override render(...args: Parameters<GTAOPass['render']>) {
    const [renderer, to, scene] = args;
    const { camera, past, was, steadyMaterial, blendMaterial, gtaoMaterial } = this;
    const { near, far, projectionMatrix, projectionMatrixInverse, matrixWorld, matrixWorldInverse } = camera as THREE.PerspectiveCamera;
    this.rider.value.copy(this.riderAt).applyMatrix4(matrixWorldInverse);
    for (const m of [blendMaterial, gtaoMaterial, steadyMaterial]) m.uniforms.tScene.value = scene.texture;
    // turns that never repeat, and leave no gaps
    gtaoMaterial.uniforms.uTurn.value = (gtaoMaterial.uniforms.uTurn.value + Math.PI * 0.618034) % (Math.PI * 2);
    super.render(...args);

    past.reverse();
    const u = steadyMaterial.uniforms;
    u.tNow.value = this.pdRenderTarget.texture;
    u.tPast.value = past[1].texture;
    u.tDepth.value = gtaoMaterial.uniforms.tDepth.value;
    u.uInverse.value.copy(projectionMatrixInverse);
    // from the screen now to the world, and to the screen a frame ago; for the rider, by way of where they were
    const world = new THREE.Matrix4().multiplyMatrices(matrixWorld, projectionMatrixInverse);
    u.uWas.value.multiplyMatrices(was, world);
    u.uRiderWas.value.makeTranslation(this.riderWas.sub(this.riderAt)).premultiply(was).multiply(world);
    this.riderWas.copy(this.riderAt);
    u.uReach.value.set(near, far);
    u.uShare.value = 1 - Math.exp(-this.dt / STEADY_S);
    was.multiplyMatrices(projectionMatrix, matrixWorldInverse);
    blendMaterial.uniforms.tDiffuse.value = past[0].texture;
    for (const [mat, target] of [[steadyMaterial, past[0]], [blendMaterial, to]] as const) {
      this.quad.material = mat;
      renderer.setRenderTarget(target);
      this.quad.render(renderer);
    }
  }

  /** at half size each way: it's soft anyway, and costs a quarter as much */
  override setSize(w: number, h: number) {
    const [a, b] = [w, h].map((x) => Math.max(1, Math.round(x / 2)));
    super.setSize(a, b);
    for (const p of this.past) p.setSize(a, b);
  }

  override dispose() {
    super.dispose();
    // the ones three.js leaves behind
    this.gtaoMaterial.dispose();
    this.blendMaterial.dispose();
    this.steadyMaterial.dispose();
    this.quad.dispose();
    for (const p of this.past) p.dispose();
  }
}

/** Can this device draw into a buffer that holds colours brighter than white? */
export const canDrawEffects = (r: THREE.WebGLRenderer) => r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float');

/** The effects, running on `renderer` (made with a HalfFloatType output buffer) until stopped. */
export class Effects {
  private shade: ShadePass;
  private bloom: UnrealBloomPass;

  constructor(
    private renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    look: EffectsLook,
  ) {
    this.shade = new ShadePass(scene, camera, look.shade);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), look.glow, 0.5, 1);
    // Only the light past white spreads, so what's just over it hardly glows. It goes by the brightest channel, not the
    // luminance: a red light glows as readily as a yellow one.
    this.bloom.materialHighPassFilter.fragmentShader = `
uniform sampler2D tDiffuse;
varying vec2 vUv;
void main() {
  vec3 c = texture2D( tDiffuse, vUv ).rgb;
  float peak = max( c.r, max( c.g, c.b ) );
  gl_FragColor = vec4( c * max( peak - 1.0, 0.0 ) / max( peak, 1.0 ), 1.0 );
}`;
    renderer.toneMapping = THREE.CustomToneMapping;
    renderer.toneMappingExposure = look.exposure;
    renderer.setEffects([this.shade, this.bloom]);
  }

  /** what the effects are drawn with, to have their shaders ready */
  get passes() {
    const { shade, bloom } = this;
    const mats = [shade.gtaoMaterial, shade.pdMaterial, shade.steadyMaterial, shade.blendMaterial, bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial];
    return mats.map(pictureOf);
  }

  /** Before each frame: how long since the last one (s), and where's the rider? */
  step(dt: number, { x, y, z }: THREE.Vector3) {
    this.shade.dt = dt;
    this.shade.riderAt.set(x, y + MIDDLE_M, z);
  }

  /** Back to drawing straight to the screen. */
  stop() {
    this.renderer.setEffects([]);
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.shade.dispose();
    this.bloom.dispose();
  }
}
