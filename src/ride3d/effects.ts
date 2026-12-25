/**
 * The lighting effects of ultra graphics: soft shade where things meet, a glow around lights, and no harsh cut-off
 * where colors get brighter than white. The scene is drawn into a buffer that holds colors brighter than white, the shade
 * and the glow are worked out from it at half its size, and then one last step puts it all on the page: each picture of
 * the full size takes time to write and to read back.
 */
import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOShader } from 'three/addons/shaders/GTAOShader.js';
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
 * Colors up to KNEE come out exactly as painted; brighter ones ease toward white, instead of being cut off there and
 * changing hue. three.js's own curves all shift the darker colors too, which spoils the palettes in looks.ts.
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
 * Grass and the rider are small or thin, and always moving. Shade reaching meters from them would pulse on the ground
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

/** The far end of the sky, as facingShader has it (m): as big as a half float goes. */
const SKY_M = 60000;
/** Reads what facingShader wrote: which way a spot faces, what kind of thing it is (tagSmall's alpha), and where it is, going by the middle of its pixel. */
const FACING = `
vec3 facingOf(const in vec4 f) {
  return vec3(f.xy, sign(f.w) * sqrt(max(0.0, 1.0 - dot(f.xy, f.xy))));
}
vec3 placeOf(const in vec2 uv, const in float away) {
  vec2 size = vec2(textureSize(tNormal, 0));
  vec2 at = (floor(uv * size) + 0.5) / size;
  return vec3((at * 2.0 - 1.0) * vec2(cameraProjectionMatrixInverse[0][0], cameraProjectionMatrixInverse[1][1]), -1.0) * away;
}
`;

/**
 * What the shade needs to know of every spot, in one small picture: which way it faces, as the camera sees it, what kind of thing it is, and how far off.
 * Telling which way takes nine looks at the depth of the scene, and three.js would do it again for each neighbor of each spot.
 */
export const facingShader = (glsl: string) =>
  `${glsl.slice(0, glsl.indexOf('void main() {'))}
uniform sampler2D tScene;
void main() {
  float depth = getDepth(vUv);
  if (depth >= 1.0) {
    gl_FragColor = vec4(0.0, 0.0, 1.0, ${SKY_M.toFixed(1)});
    return;
  }
  vec3 normal = computeNormalFromDepth(vUv);
  // the third part of it follows from the others, but for its sign, which goes with the distance
  gl_FragColor = vec4(normal.xy, textureLod(tScene, vUv, 0.0).a, -getViewZ(depth) * (normal.z < 0.0 ? -1.0 : 1.0));
}`;

/** where three.js's shader looks how high something in the way stands, once to each side */
const HORIZON = 'float sampleCosHorizon = dot(viewDir, normalize(viewDelta));';

/** its shader, but for small things, which count for nothing (-1) beyond their reach, and lively ones, which never do; only what would add shade is looked up */
export const shadeShader = (glsl: string) =>
  ['x', 'y']
    .reduce((s, side) => s.replace(HORIZON, `float sampleCosHorizon  = dot(viewDir, normalize(viewDelta));
            if (sampleCosHorizon > cosHorizons.${side}) sampleCosHorizon = mix(-1.0, sampleCosHorizon, counts(sampleSceneUvDepth.xy, sampleSceneViewPos, length(viewDelta)));`), glsl)
    .replace(
      'void main() {',
      `uniform vec3 uRider;
float ownKind;
float counts(const in vec2 uv, const in vec3 at, const in float away) {
  // the rider shades nothing but themselves: on the road it would trail behind them, and they have a shadow (riderShadow.ts)
  if (distance(at, uRider) < ${REACH_M.toFixed(2)} && ownKind > 0.6) return 0.0;
  float a = textureLod(tNormal, uv, 0.0).b;
  if (a < -0.4) return 0.0;
  return a > 0.6 ? 1.0 : 1.0 - smoothstep(${SMALL_M.map((m) => m.toFixed(2)).join(', ')}, away);
}
void main() {
  vec4 here = textureLod(tNormal, vUv, 0.0);
  ownKind = here.b;
  // lively things take none, and it has faded out far off
  if (ownKind < -0.4 || abs(here.w) > ${SHADE_FADE_M[1].toFixed(1)}) {
    gl_FragColor = vec4(1.0);
    return;
  }`,
    )
    .replace('vec3 viewNormal = getViewNormal(vUv);', 'vec3 viewNormal = facingOf(here);')
    // from the small picture, without a matrix: the camera looks straight ahead
    .replace(
      /vec3 getSceneUvAndDepth\(vec3 sampleViewPos\) \{[^}]*\}/,
      `${FACING}
vec3 getSceneUvAndDepth(vec3 at) {
  vec2 uv = at.xy * vec2(cameraProjectionMatrix[0][0], cameraProjectionMatrix[1][1]) / -at.z * 0.5 + 0.5;
  return vec3(uv, abs(textureLod(tNormal, uv, 0.0).w));
}`,
    )
    .replaceAll('getViewPosition(sampleSceneUvDepth.xy, sampleSceneUvDepth.z)', 'placeOf(sampleSceneUvDepth.xy, sampleSceneUvDepth.z)')
    // look in other directions each frame, for the average of them (STEADY)
    .replace('uniform float radius;', 'uniform float radius;\nuniform float uTurn;\nuniform float uOut;')
    // and at other distances, so that a few will do
    .replace('float(j + 1) / float(STEPS)', '(float(j) + (fract(uOut + noiseTexel.x * 7.0 + float(i) * 0.37) < 0.5 ? 0.5 : 1.0)) / float(STEPS)')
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

/** three.js's smoothing, but with all it needs to know about a neighbor from one look at that */
export const smoothShader = (glsl: string) =>
  glsl
    .replace('void denoiseSample(', `${FACING}void denoiseSample(`)
    .replace(
      /float sampleDepth = getDepth\(sampleUv\);\s*vec3 sampleNormal = getViewNormal\(sampleUv\);/,
      `vec4 facing = textureLod(tNormal, sampleUv, 0.0);
if (abs(facing.w) >= ${(SKY_M / 2).toFixed(1)}) return;
vec3 sampleNormal = facingOf(facing);`,
    )
    .replace('getViewPosition(sampleUv, sampleDepth)', 'placeOf(sampleUv, abs(facing.w))')
    .replace(
      /float depth = getDepth\(vUv\.xy\);\s*vec3 viewNormal = getViewNormal\(vUv\);\s*if \(depth == 1\. \|\| dot\(viewNormal, viewNormal\) == 0\.\) \{\s*discard;/,
      `vec4 here = textureLod(tNormal, vUv, 0.0);
vec3 viewNormal = facingOf(here);
// white already: the sky, and what's too far off to have any shade
if (abs(here.w) > ${SHADE_FADE_M[1].toFixed(1)}) {
  gl_FragColor = vec4(1.0);`,
    )
    .replace('getViewPosition(vUv, depth)', 'placeOf(vUv, abs(here.w))');

/** Ambient occlusion from the depth of the scene as drawn, so nothing is drawn twice. */
class ShadePass extends GTAOPass {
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
  /** what facingShader draws */
  private facing = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  readonly facingMaterial: THREE.ShaderMaterial;
  /** how long since the last frame (s), and where the rider is, and was */
  dt = 0;
  riderAt = new THREE.Vector3();
  private riderWas = new THREE.Vector3();

  constructor(scene: THREE.Scene, camera: THREE.Camera) {
    super(scene, camera, 1, 1);
    this.updateGtaoMaterial({ radius: SHADE_M, thickness: SHADE_M * 1.5, distanceExponent: 2, distanceFallOff: 0.2, scale: 1.27, samples: 9 });
    // the raw shade is grainy in a pattern five pixels across: smooth over a little more than that
    this.updatePdMaterial({ samples: 16, rings: 3, radius: 8, radiusExponent: 1, depthPhi: 4, normalPhi: 0.5 });
    // three.js does it as far as the smoothing, and render() below the rest
    this.output = GTAOPass.OUTPUT.Off;
    this.gtaoMaterial.uniforms.uTurn = { value: 0 };
    this.gtaoMaterial.uniforms.uOut = { value: 0 };
    this.gtaoMaterial.uniforms.uRider = this.rider;
    this.gtaoMaterial.uniforms.tScene = { value: null };
    this.gtaoMaterial.fragmentShader = shadeShader(this.gtaoMaterial.fragmentShader);
    this.pdMaterial.fragmentShader = smoothShader(this.pdMaterial.fragmentShader);
    this.facingMaterial = new THREE.ShaderMaterial({
      defines: { ...GTAOShader.defines, NORMAL_VECTOR_TYPE: 0 },
      uniforms: Object.fromEntries(['tDepth', 'tScene', 'cameraNear', 'cameraFar', 'cameraProjectionMatrixInverse'].map((u) => [u, this.gtaoMaterial.uniforms[u]])),
      vertexShader: STEADY.vertexShader,
      fragmentShader: facingShader(GTAOShader.fragmentShader),
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    this.gtaoMaterial.defines.FRAGMENT_OUTPUT = `vec4(vec3(mix(ao, 1.0, smoothstep(${SHADE_FADE_M.map((m) => m.toFixed(1)).join(', ')}, -viewPos.z))), 1.0)`;
  }

  setDepthTexture(depth: THREE.DepthTexture) {
    this.setGBuffer(depth, this.facing.texture);
    // as it is, not packed into a color
    for (const m of [this.gtaoMaterial, this.pdMaterial]) m.defines.NORMAL_VECTOR_TYPE = 2;
  }

  /** Work out the shade on the scene as just drawn: a picture of how much light is left at each spot. */
  shadeOf(renderer: THREE.WebGLRenderer, scene: THREE.WebGLRenderTarget) {
    const { camera, past, was, steadyMaterial, gtaoMaterial } = this;
    const { near, far, projectionMatrix, projectionMatrixInverse, matrixWorld, matrixWorldInverse } = camera as THREE.PerspectiveCamera;
    this.rider.value.copy(this.riderAt).applyMatrix4(matrixWorldInverse);
    for (const m of [gtaoMaterial, steadyMaterial]) m.uniforms.tScene.value = scene.texture;
    // turns that never repeat, and leave no gaps
    gtaoMaterial.uniforms.uTurn.value = (gtaoMaterial.uniforms.uTurn.value + Math.PI * 0.618034) % (Math.PI * 2);
    gtaoMaterial.uniforms.uOut.value = (gtaoMaterial.uniforms.uOut.value + 0.754878) % 1;
    gtaoMaterial.uniforms.cameraNear.value = near;
    gtaoMaterial.uniforms.cameraFar.value = far;
    gtaoMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(projectionMatrixInverse);
    this.draw(renderer, this.facingMaterial, this.facing);
    super.render(renderer, scene, scene, 0, false);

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
    this.draw(renderer, steadyMaterial, past[0]);
    return past[0].texture;
  }

  private draw(renderer: THREE.WebGLRenderer, mat: THREE.Material, to: THREE.WebGLRenderTarget) {
    this.quad.material = mat;
    renderer.setRenderTarget(to);
    this.quad.render(renderer);
  }

  /** at half size each way: it's soft anyway, and costs a quarter as much */
  override setSize(w: number, h: number) {
    const [a, b] = [w, h].map((x) => Math.max(1, Math.round(x / 2)));
    super.setSize(a, b);
    for (const p of [this.facing, ...this.past]) p.setSize(a, b);
  }

  override dispose() {
    super.dispose();
    // the ones three.js leaves behind
    this.gtaoMaterial.dispose();
    this.blendMaterial.dispose();
    this.steadyMaterial.dispose();
    this.facingMaterial.dispose();
    this.quad.dispose();
    for (const p of [this.facing, ...this.past]) p.dispose();
  }
}

/** the ways the glow is spread, one after the other */
const ACROSS = new THREE.Vector2(1, 0);
const DOWN = new THREE.Vector2(0, 1);

/** three.js's glow, but for adding it to the scene. */
class GlowPass extends UnrealBloomPass {
  private quad = new FullScreenQuad();

  constructor(strength: number) {
    super(new THREE.Vector2(1, 1), strength, 0.5, 1);
    // Only the light past white spreads, so what's just over it hardly glows. It goes by the brightest channel, not the
    // luminance: a red light glows as readily as a yellow one.
    this.materialHighPassFilter.fragmentShader = `
uniform sampler2D tDiffuse;
varying vec2 vUv;
void main() {
  vec3 c = texture2D( tDiffuse, vUv ).rgb;
  float peak = max( c.r, max( c.g, c.b ) );
  gl_FragColor = vec4( c * max( peak - 1.0, 0.0 ) / max( peak, 1.0 ), 1.0 );
}`;
    this.compositeMaterial.uniforms.bloomRadius.value = this.radius;
  }

  /** The glow of the lights in the scene as just drawn. */
  glowOf(renderer: THREE.WebGLRenderer, scene: THREE.WebGLRenderTarget) {
    const { renderTargetsHorizontal: across, renderTargetsVertical: down } = this;
    this.materialHighPassFilter.uniforms.tDiffuse.value = scene.texture;
    this.draw(renderer, this.materialHighPassFilter, this.renderTargetBright);
    let from = this.renderTargetBright;
    this.separableBlurMaterials.forEach((blur, i) => {
      const { colorTexture, direction } = blur.uniforms;
      colorTexture.value = from.texture;
      direction.value = ACROSS;
      this.draw(renderer, blur, across[i]);
      colorTexture.value = across[i].texture;
      direction.value = DOWN;
      this.draw(renderer, blur, (from = down[i]));
    });
    this.draw(renderer, this.compositeMaterial, across[0]);
    return across[0].texture;
  }

  private draw(renderer: THREE.WebGLRenderer, mat: THREE.Material, to: THREE.WebGLRenderTarget) {
    this.quad.material = mat;
    renderer.setRenderTarget(to);
    this.quad.render(renderer);
  }

  override dispose() {
    super.dispose();
    // the one three.js leaves behind
    this.materialHighPassFilter.dispose();
    this.quad.dispose();
  }
}

/** Puts the scene on the page, with its shade and glow, or once they've stopped without. */
const LAST = {
  vertexShader: STEADY.vertexShader,
  fragmentShader: /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tShade;
uniform sampler2D tGlow;
uniform float uShade;
varying vec2 vUv;
void main() {
  vec4 seen = texture2D( tScene, vUv );
  vec3 c = seen.rgb;
  #ifdef EFFECTS
    // lamps and lit windows, brighter than white, take no shade, nor do lively things, right up to their edges
    float lit = smoothstep( 0.98, 1.03, max( c.r, max( c.g, c.b ) ) );
    c *= mix( 1.0, texture2D( tShade, vUv ).r, uShade * ( 1.0 - lit ) * ( 1.0 - clamp( - seen.a, 0.0, 1.0 ) ) );
    c += texture2D( tGlow, vUv ).rgb;
  #endif
  gl_FragColor = vec4( c, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
};

/** Can this device draw into a buffer that holds colors brighter than white? */
export const canDrawEffects = (r: THREE.WebGLRenderer) => r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float');

/** Draws the scene to the page by way of a buffer that smooths its edges, so the page itself needn't; with the effects until they're stopped. */
export class Effects {
  private shade?: ShadePass;
  private glow?: GlowPass;
  private scene = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  private quad = new FullScreenQuad();
  private lastMaterial: THREE.ShaderMaterial;
  private size = new THREE.Vector2();

  constructor(
    private renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    look: EffectsLook,
  ) {
    this.shade = new ShadePass(scene, camera);
    this.glow = new GlowPass(look.glow);
    this.scene.depthTexture = new THREE.DepthTexture(1, 1);
    this.shade.setDepthTexture(this.scene.depthTexture);
    this.lastMaterial = new THREE.ShaderMaterial({
      ...LAST,
      defines: { EFFECTS: '' },
      uniforms: { tScene: { value: this.scene.texture }, tShade: { value: null }, tGlow: { value: null }, uShade: { value: look.shade } },
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    });
    renderer.toneMapping = THREE.CustomToneMapping;
    renderer.toneMappingExposure = look.exposure;
  }

  /** are they still running? */
  get on() {
    return !!this.shade;
  }

  /** what the effects are drawn with, to have their shaders ready */
  get passes() {
    const { shade, glow } = this;
    if (!shade || !glow) return [];
    const mats = [shade.facingMaterial, shade.gtaoMaterial, shade.pdMaterial, shade.steadyMaterial, glow.materialHighPassFilter, ...glow.separableBlurMaterials, glow.compositeMaterial];
    return mats.map(pictureOf);
  }

  /** and the last of them, which draws to the page */
  get last() {
    return pictureOf(this.lastMaterial);
  }

  /** Draw a frame, `dt` seconds after the last one. Where's the rider? */
  draw(scene: THREE.Scene, camera: THREE.Camera, dt: number, { x, y, z }: THREE.Vector3) {
    const { renderer, shade, glow, quad, lastMaterial } = this;
    this.fit();
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);
    if (shade && glow) {
      shade.dt = dt;
      shade.riderAt.set(x, y + MIDDLE_M, z);
      lastMaterial.uniforms.tShade.value = shade.shadeOf(renderer, this.scene);
      lastMaterial.uniforms.tGlow.value = glow.glowOf(renderer, this.scene);
    }
    renderer.setRenderTarget(null);
    quad.material = lastMaterial;
    quad.render(renderer);
  }

  /** as big as the page */
  private fit() {
    const { x: w, y: h } = this.renderer.getDrawingBufferSize(this.size);
    if (this.scene.width === w && this.scene.height === h) return;
    for (const p of [this.scene, this.shade, this.glow]) p?.setSize(w, h);
  }

  /** No more shade or glow, nor colors brighter than white. */
  stop() {
    this.shade?.dispose();
    this.glow?.dispose();
    this.shade = this.glow = undefined;
    // it's made again without
    this.scene.dispose();
    this.scene.depthTexture?.dispose();
    this.scene.depthTexture = null;
    this.lastMaterial.defines = {};
    this.lastMaterial.needsUpdate = true;
    this.renderer.toneMapping = THREE.NoToneMapping;
  }

  dispose() {
    this.stop();
    this.lastMaterial.dispose();
    this.quad.dispose();
  }
}
