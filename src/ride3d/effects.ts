/**
 * The lighting effects of ultra graphics: soft shade where things meet, a glow around lights, and no harsh cut-off
 * where colours get brighter than white. three.js draws the scene into a buffer that holds colours brighter than white, then runs these.
 */
import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/** what a look (looks.ts) sets for its effects */
export interface EffectsLook {
  /** overall brightness; 1 = as it's painted */
  exposure: number;
  /** strength of the glow round lights, 0…1 */
  glow: number;
  /** strength of the shade where things meet, 0…1 */
  shade: number;
}

/** how far the shade reaches from what casts it (m): about the size of a treetop, to give them some roundness */
const SHADE_M = 8;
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

/** Ambient occlusion from the depth of the scene as drawn, so nothing is drawn twice. */
class ShadePass extends GTAOPass {
  /** asks three.js for the scene's depth */
  readonly needsDepthTexture = true;

  constructor(scene: THREE.Scene, camera: THREE.Camera, strength: number) {
    super(scene, camera, 1, 1);
    this.updateGtaoMaterial({ radius: SHADE_M, thickness: SHADE_M * 1.5, distanceExponent: 2, distanceFallOff: 0.2, scale: 1.2, samples: 16 });
    // the raw shade is grainy in a pattern five pixels across: smooth over a little more than that
    this.updatePdMaterial({ samples: 16, rings: 3, radius: 8, radiusExponent: 1, depthPhi: 4, normalPhi: 0.5 });
    this.blendIntensity = strength;
    // lamps and lit windows, brighter than white, take no shade
    this.blendMaterial.uniforms.tScene = { value: null };
    this.blendMaterial.fragmentShader = `
uniform float intensity;
uniform sampler2D tDiffuse;
uniform sampler2D tScene;
varying vec2 vUv;
void main() {
  vec3 c = texture2D( tScene, vUv ).rgb;
  float lit = smoothstep( 0.98, 1.03, max( c.r, max( c.g, c.b ) ) );
  gl_FragColor = vec4( mix( vec3( 1.0 ), texture2D( tDiffuse, vUv ).rgb, intensity * ( 1.0 - lit ) ), 1.0 );
}`;
    this.gtaoMaterial.defines.FRAGMENT_OUTPUT = `vec4(vec3(mix(ao, 1.0, smoothstep(${SHADE_FADE_M.map((m) => m.toFixed(1)).join(', ')}, -viewPos.z))), 1.0)`;
  }

  setDepthTexture(depth: THREE.DepthTexture) {
    this.setGBuffer(depth);
  }

  override render(...args: Parameters<GTAOPass['render']>) {
    this.blendMaterial.uniforms.tScene.value = args[2].texture;
    super.render(...args);
  }

  /** at half size each way: it's soft anyway, and costs a quarter as much */
  override setSize(w: number, h: number) {
    super.setSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
  }

  override dispose() {
    super.dispose();
    // the ones three.js leaves behind
    this.gtaoMaterial.dispose();
    this.blendMaterial.dispose();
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

  /** Back to drawing straight to the screen. */
  stop() {
    this.renderer.setEffects([]);
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.shade.dispose();
    this.bloom.dispose();
  }
}
