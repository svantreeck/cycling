/**
 * The lighting effects of ultra graphics: soft shade where things meet, a glow around lights, and no harsh cut-off
 * where colors get brighter than white. The scene is drawn into a buffer that holds colors brighter than white, the shade
 * and the glow are worked out from it at half its size, and then one last step puts it all on the page: each picture of
 * the full size takes time to write and to read back.
 */
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { MIDDLE_M } from './riderShadow';
import { Shade } from './shade';
import { extend, pictureOf } from './shaders';
import { Upscale } from './upscale';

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
 * Colors up to KNEE come out exactly as painted; brighter ones ease toward white, instead of being cut off there and
 * changing hue. three.js's own curves all shift the darker colors too, which spoils the palettes in looks.ts.
 * A little noise, half a shade either way, keeps the glow from showing as bands over dark ground.
 */
const KNEE = 0.8;
const EASED = /* glsl */ `vec3 easedIn( vec3 color ) {
  float peak = max( color.r, max( color.g, color.b ) );
  float noise = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
  // even steps on the screen are smaller ones in light where it's dark
  color = max( color + noise / 255.0 * 2.2 * pow( max( color, vec3( 0.0005 ) ), vec3( 0.55 ) ), 0.0 );
  if ( peak <= ${KNEE} ) return color;
  float room = 1.0 - ${KNEE};
  float eased = 1.0 - room * room / ( peak - ${KNEE} + room );
  return mix( color * ( eased / peak ), vec3( eased ), 1.0 - 1.0 / ( 0.15 * ( peak - eased ) + 1.0 ) );
}`;

/** Mark a material as one for grass and other small or thin things that always move: they only shade what they nearly touch (shade.ts). */
export function small<M extends THREE.Material>(mat: M) {
  mat.userData.small = true;
  return mat;
}

/**
 * Mark a material as one for things that hop, rock, wave or turn: people, flags, sails. The shade is an average over time
 * for every spot, which speckles and smears on what won't keep still, so they neither take any nor cast any.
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
  vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
  fragmentShader: /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tShade;
uniform sampler2D tGlow;
uniform float uShade;
uniform float uExposure;
varying vec2 vUv;
${EASED}
void main() {
  vec4 seen = texture2D( tScene, vUv );
  vec3 c = seen.rgb;
  #ifdef EFFECTS
    // lamps and lit windows, brighter than white, take no shade, nor do lively things, right up to their edges
    float lit = smoothstep( 0.98, 1.03, max( c.r, max( c.g, c.b ) ) );
    c *= mix( 1.0, texture2D( tShade, vUv ).r, uShade * ( 1.0 - lit ) * ( 1.0 - clamp( - seen.a, 0.0, 1.0 ) ) );
    c = easedIn( ( c + texture2D( tGlow, vUv ).rgb ) * uExposure );
  #endif
  gl_FragColor = sRGBTransferOETF( vec4( c, 1.0 ) );
}`,
};

/** Can this device draw into a buffer that holds colors brighter than white? */
export const canDrawEffects = (r: THREE.WebGLRenderer) => r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float');

/** Draws the scene to the page by way of a buffer that smooths its edges, so the page itself needn't; with the effects until they're stopped. */
export class Effects {
  private shade?: Shade;
  private glow?: GlowPass;
  private scene = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  private quad = new FullScreenQuad();
  private lastMaterial: THREE.ShaderMaterial;
  private size = new THREE.Vector2();
  private upscale = new Upscale();
  /** the scene is drawn at this share of the page's width and height, and then made bigger */
  share = 1;

  constructor(
    private renderer: THREE.WebGLRenderer,
    look: EffectsLook,
  ) {
    this.shade = new Shade();
    this.glow = new GlowPass(look.glow);
    this.scene.depthTexture = new THREE.DepthTexture(1, 1);
    this.lastMaterial = new THREE.ShaderMaterial({
      ...LAST,
      defines: { EFFECTS: '' },
      uniforms: { tScene: { value: this.scene.texture }, tShade: { value: null }, tGlow: { value: null }, uShade: { value: look.shade }, uExposure: { value: look.exposure } },
      blending: THREE.NoBlending,
      depthTest: false,
      depthWrite: false,
    });
  }

  /** are they still running? */
  get on() {
    return !!this.shade;
  }

  /** what the effects are drawn with, to have their shaders ready */
  get passes() {
    const { shade, glow } = this;
    if (!shade || !glow) return [];
    const mats = [...shade.materials, glow.materialHighPassFilter, ...glow.separableBlurMaterials, glow.compositeMaterial, ...this.upscale.materials];
    return mats.map(pictureOf);
  }

  /** and the last of them, which draws to the page */
  get last() {
    return pictureOf(this.lastMaterial);
  }

  /** Draw a frame, `dt` seconds after the last one. Where's the rider? */
  draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera, dt: number, { x, y, z }: THREE.Vector3) {
    const { renderer, shade, glow, quad, lastMaterial } = this;
    this.fit();
    renderer.setRenderTarget(this.scene);
    renderer.render(scene, camera);
    if (shade && glow) {
      lastMaterial.uniforms.tShade.value = shade.draw(renderer, this.scene, camera, dt, new THREE.Vector3(x, y + MIDDLE_M, z));
      lastMaterial.uniforms.tGlow.value = glow.glowOf(renderer, this.scene);
    }
    const small = this.share < 1;
    renderer.setRenderTarget(small ? this.upscale.small : null);
    quad.material = lastMaterial;
    quad.render(renderer);
    if (small) this.upscale.draw(renderer);
  }

  /** as big as the page */
  private fit() {
    const { x: W, y: H } = this.renderer.getDrawingBufferSize(this.size);
    const [w, h] = [W, H].map((n) => Math.max(1, Math.round(n * this.share)));
    if (this.scene.width === w && this.scene.height === h) return;
    for (const p of [this.scene, this.shade, this.glow]) p?.setSize(w, h);
    if (this.share < 1) this.upscale.setSize(w, h, W, H);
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
  }

  dispose() {
    this.stop();
    this.upscale.dispose();
    this.lastMaterial.dispose();
    this.quad.dispose();
  }
}
